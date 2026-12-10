/**
 * Banc d'essai de M2 sur les simulacres de `@biovigil/testing` : cœur de plateforme (audit
 * chaîné, outbox, autorisation), simulacres métier (esign + OIDC factice, échéances, tâches,
 * documents), dépôt en mémoire et services de M2. Données synthétiques seulement.
 *
 * @packageDocumentation
 */
import type { EsignProof, RequestContext, SignatureChallenge, UUID } from '@biovigil/contracts';
import { M2_DEADLINE_RULES, M2_MANIFEST, M2_TASK_TYPES } from '@biovigil/contracts/m2';
import { InMemoryHolidayProvider } from '@biovigil/deadlines';
import { FakeClock, createInMemoryCore, type InMemoryCore } from '@biovigil/testing';
import { createInMemoryBusiness, type InMemoryBusiness } from '@biovigil/testing/business';
import { HttpM1AggregateClient } from '../adapters/m1/m1-client.js';
import { M1AggregateFake } from '../adapters/m1/m1-fake.js';
import { HttpM3LiteratureClient, M3PeriodSummaryFake } from '../adapters/m3/m3-client.js';
import { M6SubmissionsFake } from '../adapters/m6/m6-client.js';
import type { M2Platform } from '../common/platform.js';
import {
  createM2Services,
  registerM2Subscriptions,
  type M2Services,
  type M2ServicesDeps,
} from '../services.js';
import { InMemoryM2Store } from '../store/store.js';
import { InMemorySearchRecords } from './search-records.js';

/** Substances et présentations synthétiques (UUID v7 fixes, aucun lien avec un produit réel). */
export const SYNTH = {
  methylphenidate: '019ac200-0000-7000-8000-000000000001' as UUID,
  tapentadol: '019ac200-0000-7000-8000-000000000002' as UUID,
  oxycodone: '019ac200-0000-7000-8000-000000000003' as UUID,
  din99999901: '019ac200-0000-7000-8000-000000000101' as UUID,
  din99999902: '019ac200-0000-7000-8000-000000000102' as UUID,
  evidence: '019ac200-0000-7000-8000-000000000201' as UUID,
  /** Version (et son document) du rapport d'évaluation d'un signal (`TPL-M2-SIG-ASSESS`). */
  assessmentVersion: '019ac200-0000-7000-8000-000000000211' as UUID,
  assessmentDocument: '019ac200-0000-7000-8000-000000000212' as UUID,
} as const;

/** Banc d'essai de M2. */
export interface M2TestBed extends M2Services {
  core: InMemoryCore;
  biz: InMemoryBusiness;
  clock: FakeClock;
  platform: M2Platform;
  store: InMemoryM2Store;
  /** Simulacre de l'API agrégée de M1 (DC-M2-03). */
  m1Fake: M1AggregateFake;
  /** Simulacre de la synthèse de période de M3. */
  m3Fake: M3PeriodSummaryFake;
  /** Simulacre de `POST /api/v1/m6/submissions`. */
  m6Fake: M6SubmissionsFake;
  /** Trace des recherches en mémoire. */
  searchRecords: InMemorySearchRecords;
  /** Contexte d'un utilisateur synthétique ayant ces rôles (même identité pour mêmes rôles). */
  as(...roles: string[]): RequestContext;
  /** Contexte système (travailleur). */
  system(): RequestContext;
  /** Preuve e-sign d'un défi (jeton OIDC factice frais avec MFA). */
  proof(ctx: RequestContext, challenge: SignatureChallenge): EsignProof;
}

/** Options du banc. */
export type M2TestBedOptions = Omit<M2ServicesDeps, 'platform' | 'store'>;

/** Crée le banc d'essai (horloge fixée à `now`). */
export function createM2TestBed(
  now = '2027-07-02T18:00:00Z',
  deps: Partial<M2TestBedOptions> = {},
): M2TestBed {
  const clock = new FakeClock(new Date(now));
  const core = createInMemoryCore({
    clock,
    manifests: [M2_MANIFEST],
    actor: { roles: ['pv_head'] },
  });
  const biz = createInMemoryBusiness({
    core,
    rules: M2_DEADLINE_RULES,
    taskTypes: M2_TASK_TYPES,
    holidays: new InMemoryHolidayProvider([]),
  });
  const searchRecords = new InMemorySearchRecords();
  const platform: M2Platform = {
    clock,
    transactions: core.transactions,
    audit: core.audit,
    events: core.events.forModule('m2'),
    authz: core.authz,
    esign: biz.esign,
    deadlines: biz.deadlines.forModule('m2'),
    tasks: biz.tasks,
    storage: core.storage,
    documents: biz.documents,
    settings: core.settings,
    searchRecords,
  };
  const store = new InMemoryM2Store((tx, fn) => core.transactions.onRollback(tx, fn));
  const m1Fake = new M1AggregateFake();
  const m3Fake = new M3PeriodSummaryFake();
  const m6Fake = new M6SubmissionsFake();
  const services = createM2Services({
    m1: new HttpM1AggregateClient({ baseUrl: 'http://m1.test', fetch: m1Fake.fetch, pageSize: 5 }),
    m3: new HttpM3LiteratureClient({ baseUrl: 'http://m3.test', fetch: m3Fake.fetch }),
    m6: m6Fake,
    foreignWatch: { sleep: async () => undefined },
    ingredients: {
      list: async () => [
        { substanceId: SYNTH.oxycodone, names: ['oxycodone', 'oxycodone'] },
        { substanceId: SYNTH.tapentadol, names: ['tapentadol', 'tapentadol'] },
      ],
    },
    // Document M0 des versions connues du banc (rapport d'évaluation synthétique).
    documentVersions: {
      documentOf: async (_ctx, versionId) =>
        versionId === SYNTH.assessmentVersion ? SYNTH.assessmentDocument : undefined,
    },
    ...deps,
    platform,
    store,
  } as M2ServicesDeps);
  registerM2Subscriptions(platform, services, store);
  const actors = new Map<string, RequestContext>();
  return {
    ...services,
    core,
    biz,
    clock,
    platform,
    store,
    m1Fake,
    m3Fake,
    m6Fake,
    searchRecords,
    as: (...roles) => {
      const key = roles.join('+');
      let ctx = actors.get(key);
      if (!ctx) {
        // Identité synthétique distincte par combinaison de rôles (séparation des tâches).
        const n = (actors.size + 1).toString(16).padStart(12, '0');
        const id = `019ac100-0000-7000-8000-${n}` as UUID;
        actors.set(key, (ctx = core.context({ actor: { id, roles } })));
      }
      return ctx;
    },
    system: () => core.context({ actor: { kind: 'system', roles: [], permissions: [] } }),
    proof: (ctx, challenge) => ({
      challengeId: challenge.challengeId,
      idToken: biz.oidc.issueIdToken({
        sub: ctx.actor.id,
        nonce: biz.esign.nonceOf(challenge.challengeId) ?? '',
      }),
    }),
  };
}
