/**
 * Exécution de la suite de contrat `business` sur les simulacres en mémoire (critère de fin du
 * lot M0-08, jalon C1).
 */
import type { JsonValue, RequestContext, TxClient, UUID } from '@biovigil/contracts';
import { createInMemoryCore, type InMemoryCore } from '../../src/core/create-core.js';
import { SEED_IDS } from '../../src/referentials/synthetic-seed.js';
import {
  createInMemoryBusiness,
  m0Ref,
  nonceFromReauthUrl,
  type InMemoryBusiness,
} from '../../src/business.js';
import {
  CONTRACT_DEADLINE_RULES,
  describeBusinessContract,
  type DocumentsEsignSetup,
} from './index.js';

/** Transaction « externe » (non gérée par le cœur en mémoire). */
const EXTERNAL_TX = Object.freeze({ externalTransaction: true }) as unknown as TxClient;

/** Utilisateurs synthétiques. */
export const USERS = {
  author: '0190a000-0000-7000-8000-00000000a011',
  reviewer: '0190a000-0000-7000-8000-00000000a012',
  approver: '0190a000-0000-7000-8000-00000000a013',
  service: '0190a000-0000-7000-8000-00000000a014',
  alice: '0190a000-0000-7000-8000-00000000a015',
  bob: '0190a000-0000-7000-8000-00000000a016',
} as const satisfies Record<string, string>;

/** Gabarit de notification synthétique de la suite. */
export const CONTRACT_TEMPLATE = {
  code: 'core.deadline.reminder',
  module: 'm0',
  channels: ['in_app', 'email'],
  params: { ref: 'ref', dueAt: 'date' },
  subjectKey: 'notifications.deadline.reminder.subject',
  bodyKey: 'notifications.deadline.reminder.body',
} as const;

/** Simulacres métier sur un cœur neuf. */
export function business(start?: string): { core: InMemoryCore; biz: InMemoryBusiness } {
  const core = createInMemoryCore();
  if (start) core.clock.set(start);
  const biz = createInMemoryBusiness({
    core,
    rules: CONTRACT_DEADLINE_RULES,
    notificationTemplates: [
      {
        ...CONTRACT_TEMPLATE,
        channels: [...CONTRACT_TEMPLATE.channels],
        params: { ...CONTRACT_TEMPLATE.params },
      },
    ],
  });
  return { core, biz };
}

function user(core: InMemoryCore, id: string, roles: string[]): RequestContext {
  return core.context({ actor: { id: id as UUID, roles } });
}

function docSetup(): DocumentsEsignSetup {
  const { core, biz } = business('2027-03-01T15:00:00Z');
  return {
    documents: biz.documents,
    esign: biz.esign,
    author: user(core, USERS.author, ['regulatory_affairs']),
    reviewer: user(core, USERS.reviewer, ['pv_head']),
    approver: user(core, USERS.approver, ['qa']),
    service: core.context({ actor: { kind: 'service', id: USERS.service as UUID, roles: [] } }),
    idTokenFor: (c, challenge, opts = {}) =>
      biz.oidc.issueIdToken({
        sub: opts.subject ?? c.actor.id,
        nonce: opts.nonce ?? nonceFromReauthUrl(challenge.reauthUrl),
        authAgeSeconds: opts.authAgeSeconds ?? 0,
        amr: opts.mfa === false ? ['pwd'] : ['pwd', 'mfa'],
        name: 'Signataire Synthétique',
      }),
    advanceClock: (ms) => {
      core.clock.advance(ms);
    },
  };
}

describeBusinessContract('Simulacres en mémoire', {
  documentsEsign: docSetup,
  exports: () => {
    const { core, biz } = business();
    const ctx = user(core, USERS.author, ['regulatory_affairs']);
    return {
      exports: biz.exports,
      ctx,
      unauthorizedOrganizationId: SEED_IDS.orgPartnerIndia,
      quebecOrganizationId: SEED_IDS.orgBiomed,
      noExportCtx: user(core, USERS.bob, ['executive_reader']),
      versionId: async (opts = {}) => {
        const d = await biz.documents.create(ctx, {
          type: 'report',
          title: 'Rapport synthétique',
          module: 'm0',
          language: 'fr',
          classificationCode: 'TEST',
          confidentiality: opts.containsPii ? 'restricted_pii' : 'internal',
          source: { kind: 'blank' },
        });
        return d.currentVersion.id;
      },
    };
  },
  imports: () => {
    const { core, biz } = business();
    const ctx = user(core, USERS.author, ['regulatory_affairs']);
    let n = 0;
    return {
      imports: biz.imports,
      documents: biz.documents,
      ctx,
      fileIds: async (k) => {
        const out: UUID[] = [];
        for (let i = 0; i < k; i += 1) {
          n += 1;
          const f = await core.storage.put(ctx, {
            bytes: new TextEncoder().encode(`%PDF-1.4 archive synthétique ${n}`),
            mime: 'application/pdf',
            filename: `archive-${n}.pdf`,
          });
          out.push(f.fileId);
        }
        return out;
      },
    };
  },
  deadlines: () => {
    const { core, biz } = business();
    const service = core.context({
      actor: {
        kind: 'service',
        id: USERS.service as UUID,
        roles: [],
        permissions: ['core.deadline.read'],
      },
    });
    const waiver = user(core, USERS.approver, ['qa']);
    return {
      forModule: (m) => biz.deadlines.forModule(m),
      // Transaction de l'appelant gérée hors du cœur : chaque appel ouvre et valide la sienne.
      ctx: { ...service, tx: EXTERNAL_TX },
      waiver: { ...waiver, tx: EXTERNAL_TX },
      approveWaiver: async (ctx, deadline) => {
        const c = await biz.esign.createChallenge(ctx, {
          target: {
            kind: 'entity_snapshot',
            entity: m0Ref('deadline', deadline.id),
            snapshot: { ...deadline } as unknown as JsonValue,
          },
          meaning: 'approved',
        });
        const sig = await biz.esign.sign(ctx, {
          challengeId: c.challengeId,
          idToken: biz.oidc.issueIdToken({
            sub: ctx.actor.id,
            nonce: nonceFromReauthUrl(c.reauthUrl),
          }),
        });
        return sig.id;
      },
      setNow: (iso) => core.clock.set(iso),
      runScheduler: () => biz.deadlines.tick(),
    };
  },
  tasks: () => {
    const { core, biz } = business();
    return {
      tasks: biz.tasks,
      manager: user(core, USERS.approver, ['pv_head']),
      alice: user(core, USERS.alice, ['pv_specialist']),
      bob: user(core, USERS.bob, ['pv_specialist']),
      advanceClock: (ms) => {
        core.clock.advance(ms);
      },
      now: () => core.clock.now(),
    };
  },
  search: () => {
    const { core, biz } = business();
    return {
      search: biz.search,
      reader: user(core, USERS.alice, ['pv_head']),
      restricted: core.context({
        actor: { id: USERS.bob as UUID, roles: [], permissions: ['core.search.use'] },
      }),
    };
  },
  notifications: () => {
    const { core, biz } = business();
    return {
      notifications: biz.notifications,
      templateCode: CONTRACT_TEMPLATE.code,
      sender: core.context({ actor: { kind: 'service', id: USERS.service as UUID, roles: [] } }),
      recipient: user(core, USERS.alice, ['pv_specialist']),
    };
  },
});
