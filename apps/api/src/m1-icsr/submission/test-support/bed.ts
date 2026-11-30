/**
 * Banc d'essai de la démo D2 en processus : M1 et M6 sur un même cœur de simulacres
 * (`@biovigil/testing` : audit chaîné, outbox, autorisation, PII, esign + OIDC factice,
 * échéances, tâches), M1 appelant M6 par son service (compte de service `svc_m1_icsr`, INT-02)
 * et les abonnements de M1 sur le bus en mémoire. Données synthétiques seulement.
 *
 * @packageDocumentation
 */
import type { RequestContext, TaskTypeDef, UUID } from '@biovigil/contracts';
import { M1_DEADLINE_RULES, M1_MANIFEST } from '@biovigil/contracts/m1';
import { M6_DEADLINE_RULES, M6_TASK_TYPES } from '@biovigil/contracts/m6';
import { InMemoryHolidayProvider } from '@biovigil/deadlines';
import { loadHcProfileConfig, testOnlyXsdProvider } from '@biovigil/e2b';
import type { As2Transport } from '@biovigil/gateway';
import { FakeClock, createInMemoryCore } from '@biovigil/testing';
import { createInMemoryBusiness } from '@biovigil/testing/business';
import { InMemoryM1FlagSource, M1Flags } from '../../common/flags.js';
import type { M1Platform } from '../../common/platform.js';
import { IcsrPiiCodec } from '../../crypto/pii-codec.js';
import { InMemoryNumberAllocator } from '../../numbering/numbering.js';
import { InMemoryIcsrRepository } from '../../store/repository.js';
import { IntakeService } from '../../validity/intake.service.js';
import { CaseService } from '../../cases/case.service.js';
import { RsiService } from '../../rsi/rsi.service.js';
import { TriageService } from '../../triage/triage.service.js';
import { M1DeadlineScheduler } from '../../deadlines/m1-deadlines.service.js';
import { SYNTH_BIOMED_ORG, type M1TestBed } from '../../test-support/setup.js';
import { M6_MANIFEST } from '../../../m6-submissions/common/manifest.js';
import {
  NO_QUALIFIED_CONNECTORS,
  type M6Platform,
} from '../../../m6-submissions/common/platform.js';
import type { M6ModuleOptions } from '../../../m6-submissions/common/options.js';
import { InMemoryM6Store } from '../../../m6-submissions/store/store.js';
import { createM6Services, type M6Services } from '../../../m6-submissions/services.js';
import {
  InMemoryDocumentVersions,
  type M6TestBed,
} from '../../../m6-submissions/test-support/setup.js';
import { InMemoryIcsrMessageRepository, type IcsrMessageRepository } from '../message-store.js';
import { PrismaIcsrMessageRepository } from '../prisma-message-store.js';
import { PrismaIcsrRepository } from '../../store/prisma-repository.js';
import type { IcsrRepository } from '../../store/repository.js';
import type { PrismaClient } from '@prisma/client';
import type { M6SubmissionClient } from '../ports.js';
import {
  ACK_REJECTED_TASK_TYPE,
  IcsrSubmissionService,
  TRANSMISSION_FAILED_TASK_TYPE,
  type M1SubmissionDeps,
  type M1SubmissionOptions,
} from '../submission.service.js';
import { registerM1SubmissionSubscriptions } from '../subscriptions.js';

/** Types de tâches de M1 utilisés par la soumission et les échéances. */
export const M1_SUBMISSION_TASK_TYPES: readonly TaskTypeDef[] = [
  ACK_REJECTED_TASK_TYPE,
  TRANSMISSION_FAILED_TASK_TYPE,
  'm1.intake_missing_criteria',
  'm1.milestone.triage',
  'm1.milestone.medical_review',
  'm1.milestone.ready_to_submit',
  'm1.deadline.downgrade_waiver',
  ...M1_DEADLINE_RULES.flatMap((r) => (r.taskType ? [r.taskType] : [])),
]
  .filter((c, i, all) => all.indexOf(c) === i)
  .map((code) => ({
    code,
    module: 'm1' as const,
    titleKey: `m1.tasks.${code.slice(3)}`,
    defaultRole: 'pv_head',
    requiresOutcome: false,
  }));

/** Profil Santé Canada du bac à sable : identifiants synthétiques (aucun identifiant BGRPC réel). */
export function sandboxHcProfile(format: 'R2' | 'R3' = 'R3') {
  return loadHcProfileConfig({
    HC_CV_FORMAT: format,
    HC_CV_SENDER_ID: 'BIOMED-SYNTH',
    HC_CV_RECEIVER_ID: 'HC-CVP-SIM',
  });
}

/** Banc D2 : banc M1 + services de M6 + orchestration de soumission. */
export interface D2TestBed extends M1TestBed {
  m6: M6Services;
  m6Platform: M6Platform;
  m6Store: InMemoryM6Store;
  documents: InMemoryDocumentVersions;
  messages: IcsrMessageRepository;
  /** Client PostgreSQL (dépôts réels), s'il est fourni. */
  prisma?: PrismaClient;
  submission: IcsrSubmissionService;
  /** Dépendances de la soumission (partagées avec l'application HTTP du bac à sable). */
  submissionDeps: M1SubmissionDeps;
  /** Compte de service de M1 (`svc_m1_icsr`). */
  m1Service(): RequestContext;
  system(): RequestContext;
  /** Livre les événements en attente (outbox → abonnés), jusqu'à épuisement. */
  deliver(): Promise<void>;
}

/** Vue « banc M6 » du banc D2 (application HTTP de M6 des tests). */
export function asM6Bed(t: D2TestBed) {
  return {
    ...t.m6,
    core: t.core,
    biz: t.biz,
    clock: t.clock,
    platform: t.m6Platform,
    store: t.m6Store,
    documents: t.documents,
    system: t.system,
  } as unknown as M6TestBed;
}

/** Crée le banc D2 (horloge fixée à `now`). */
export function createD2TestBed(
  now = '2027-03-04T15:00:00Z',
  opts: {
    m6Options?: M6ModuleOptions;
    transport?: As2Transport;
    submission?: M1SubmissionOptions;
    /** Remise automatique au simulateur (bac à sable). */
    sandboxSend?: boolean;
    /** Dépôts PostgreSQL de M1 (base migrée) au lieu des dépôts en mémoire. */
    prisma?: PrismaClient;
  } = {},
): D2TestBed {
  const clock = new FakeClock(new Date(now));
  const core = createInMemoryCore({
    clock,
    manifests: [M1_MANIFEST, M6_MANIFEST],
    actor: { roles: ['pv_head'] },
  });
  const holidays = new InMemoryHolidayProvider([]);
  const biz = createInMemoryBusiness({
    core,
    rules: [...M1_DEADLINE_RULES, ...M6_DEADLINE_RULES],
    taskTypes: [...M6_TASK_TYPES, ...M1_SUBMISSION_TASK_TYPES],
    holidays,
  });
  const onRollback = (tx: Parameters<typeof core.transactions.onRollback>[0], fn: () => void) =>
    core.transactions.onRollback(tx, fn);
  const platform: M1Platform = {
    clock,
    transactions: core.transactions,
    audit: core.audit,
    events: core.events.forModule('m1'),
    authz: core.authz,
    pii: core.pii,
    esign: biz.esign,
    deadlines: biz.deadlines.forModule('m1'),
    tasks: biz.tasks,
  };
  const repo: IcsrRepository = opts.prisma
    ? new PrismaIcsrRepository(opts.prisma)
    : new InMemoryIcsrRepository(onRollback);
  const numbers = new InMemoryNumberAllocator((tctx, fn) => onRollback(tctx.tx, fn));
  const codec = new IcsrPiiCodec(core.pii);
  const flagSource = new InMemoryM1FlagSource();
  const flags = new M1Flags(flagSource);
  const intakes = new IntakeService(platform, repo, numbers, codec, flags, {
    biomedOrganizationId: SYNTH_BIOMED_ORG,
  });
  const cases = new CaseService(platform, repo, numbers, codec, intakes);
  const rsi = new RsiService(platform, repo, flags);
  const scheduler = new M1DeadlineScheduler(platform, repo);
  const triage = new TriageService(platform, repo, cases, rsi, flags, scheduler);

  // M6 sur le même cœur.
  const documents = new InMemoryDocumentVersions(core);
  const m6Platform: M6Platform = {
    clock,
    transactions: core.transactions,
    audit: core.audit,
    events: core.events.forModule('m6'),
    authz: core.authz,
    esign: biz.esign,
    tasks: biz.tasks,
    storage: core.storage,
    settings: core.settings,
    holidays,
    documents,
    // Lecture de l'échéance amont par M6 avec ses propres privilèges (port `M6DeadlineLookup`).
    deadlines: {
      get: (_ctx, id) =>
        biz.deadlines
          .get(
            core.context({
              actor: { kind: 'system', roles: [], permissions: ['core.deadline.read'] },
            }),
            id,
          )
          .catch(() => undefined),
    },
    qualifications: NO_QUALIFIED_CONNECTORS,
  };
  const m6Store = new InMemoryM6Store(onRollback);
  const system = () => core.context({ actor: { kind: 'system', roles: [], permissions: [] } });
  const m6 = createM6Services({
    platform: m6Platform,
    store: m6Store,
    ...(opts.m6Options ? { options: opts.m6Options } : {}),
    ...(opts.transport ? { transport: opts.transport } : {}),
    systemContext: system,
  });
  const m1Service = () =>
    core.context({
      actor: {
        kind: 'service',
        roles: ['svc_m1_icsr'],
        permissions: [
          'm6.submission.request',
          'm6.submission.read',
          'm6.package.prepare',
          'm6.transmission.send',
        ],
      },
    });

  // Client de M6 en processus (même contrat que `POST /api/v1/m6/submissions`).
  const client: M6SubmissionClient = {
    create: (body) => m6.submissions.request(m1Service(), body),
    ...(opts.sandboxSend
      ? {
          sendSandbox: async (submissionId: UUID) => {
            await m6.cvp.send(m1Service(), submissionId, { sandbox: true });
          },
        }
      : {}),
  };
  const messages: IcsrMessageRepository = opts.prisma
    ? new PrismaIcsrMessageRepository(opts.prisma)
    : new InMemoryIcsrMessageRepository(onRollback);
  const submissionDeps: M1SubmissionDeps = {
    messages,
    m6: client,
    documents: {
      deposit: async (_ctx, input) => {
        const documentVersionId = await documents.add({
          bytes: input.bytes,
          filename: input.filename,
          mime: 'application/xml',
        });
        const v = await documents.getVersion(core.context(), documentVersionId);
        const r = v?.renditions[0];
        if (!r) throw new Error('rendition manquante');
        return { attachmentId: r.fileId, documentVersionId, sha256: r.sha256 };
      },
    },
    ackFiles: {
      // Contenu déchiffré par M6 (`GET /acks/{id}/content`, compte de service de M1).
      read: async (ctx, ref) => {
        if (ref.ackId) {
          const out = await m6.acks.content(m1Service(), ref.ackId);
          return new TextDecoder().decode(out.bytes);
        }
        const f = await core.storage.get(ctx, ref.fileId);
        return new Response(f.stream).text();
      },
    },
    options: {
      hcProfile: sandboxHcProfile(),
      xsd: testOnlyXsdProvider(),
      ...opts.submission,
    },
  };
  const submission = new IcsrSubmissionService(platform, cases, scheduler, submissionDeps);
  registerM1SubmissionSubscriptions(platform.events, submission, system);

  const users = new Map<string, RequestContext>();
  return {
    core,
    biz,
    clock,
    platform,
    repo,
    numbers,
    codec,
    flagSource,
    flags,
    intakes,
    cases,
    rsi,
    triage,
    scheduler,
    m6,
    m6Platform,
    m6Store,
    documents,
    messages,
    submission,
    submissionDeps,
    ...(opts.prisma ? { prisma: opts.prisma } : {}),
    m1Service,
    system,
    async deliver() {
      for (let i = 0; i < 10; i++) {
        const r = (await core.events.drain()) as { delivered?: number };
        if (!r.delivered) return;
      }
    },
    asService: (...permissions: string[]) => {
      const ctx = core.context({ actor: { roles: [] } });
      for (const perm of permissions) (ctx.actor.permissions as Set<string>).add(perm);
      return ctx;
    },
    as: (...roles: string[]) => {
      const key = roles.sort().join(',');
      let ctx = users.get(key);
      if (!ctx) {
        ctx = core.context({
          actor: {
            roles,
            id: `0190a000-0000-7000-8000-${(0xb000 + users.size).toString(16).padStart(12, '0')}` as UUID,
          },
        });
        core.authz.registerUser({
          userId: ctx.actor.id,
          displayName: `SYNTH ${key}`,
          email: `synth-${users.size}@exemple.test`,
          status: 'active',
          roles: roles.map((code) => ({ code, validFrom: '2026-01-01T00:00:00.000Z' })),
        });
        users.set(key, ctx);
      }
      return ctx;
    },
  };
}
