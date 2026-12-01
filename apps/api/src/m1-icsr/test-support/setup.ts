/**
 * Banc d'essai de M1 sur les simulacres de `@biovigil/testing` (jalon C1) : cœur de plateforme
 * (audit chaîné, outbox, autorisation, PII), simulacres métier (esign + OIDC factice, échéances
 * avec les règles `M1_*` du manifeste, tâches), dépôt et numérotation en mémoire, services de M1.
 * Données synthétiques seulement.
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import { M1_DEADLINE_RULES, M1_MANIFEST, M1_NOTIFICATION_TEMPLATES } from '@biovigil/contracts/m1';
import { FakeClock, createInMemoryCore, type InMemoryCore } from '@biovigil/testing';
import { createInMemoryBusiness, type InMemoryBusiness } from '@biovigil/testing/business';
import { InMemoryM1FlagSource, M1Flags } from '../common/flags.js';
import type { M1Platform } from '../common/platform.js';
import { IcsrPiiCodec } from '../crypto/pii-codec.js';
import { InMemoryNumberAllocator } from '../numbering/numbering.js';
import { InMemoryIcsrRepository, type IcsrRepository } from '../store/repository.js';
import { IntakeService } from '../validity/intake.service.js';
import { CaseService } from '../cases/case.service.js';
import { RsiService } from '../rsi/rsi.service.js';
import { TriageService } from '../triage/triage.service.js';
import { M1DeadlineScheduler } from '../deadlines/m1-deadlines.service.js';

/** Organisation Biomed synthétique. */
export const SYNTH_BIOMED_ORG = '019acb00-0000-7000-9000-0000000b1001' as UUID;
/** Organisation du concédant synthétique (« Concédant-Synth »). */
export const SYNTH_LICENSOR_ORG = '019acb00-0000-7000-9000-0000000b1002' as UUID;
/** Partenaire concédant synthétique. */
export const SYNTH_LICENSOR_PARTNER = '019acb00-0000-7000-9000-0000000b3001' as UUID;

/** Banc d'essai de M1. */
export interface M1TestBed {
  core: InMemoryCore;
  biz: InMemoryBusiness;
  clock: FakeClock;
  platform: M1Platform;
  repo: IcsrRepository;
  numbers: InMemoryNumberAllocator;
  codec: IcsrPiiCodec;
  flagSource: InMemoryM1FlagSource;
  flags: M1Flags;
  intakes: IntakeService;
  cases: CaseService;
  rsi: RsiService;
  triage: TriageService;
  scheduler: M1DeadlineScheduler;
  /** Contexte d'un acteur synthétique ayant ces rôles. */
  as(...roles: string[]): RequestContext;
  /** Compte de service synthétique (permissions techniques attribuées, sans rôle humain). */
  asService(...permissions: string[]): RequestContext;
}

/** Crée le banc d'essai (horloge fixée à `now`). */
export function createM1TestBed(now = '2027-03-04T15:00:00Z'): M1TestBed {
  const clock = new FakeClock(new Date(now));
  const core = createInMemoryCore({
    clock,
    manifests: [M1_MANIFEST],
    actor: { roles: ['pv_head'] },
  });
  const biz = createInMemoryBusiness({
    core,
    rules: M1_DEADLINE_RULES,
    notificationTemplates: M1_NOTIFICATION_TEMPLATES,
  });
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
    notifications: biz.notifications,
  };
  const onRollback = (tx: Parameters<typeof core.transactions.onRollback>[0], fn: () => void) =>
    core.transactions.onRollback(tx, fn);
  const repo = new InMemoryIcsrRepository(onRollback);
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
