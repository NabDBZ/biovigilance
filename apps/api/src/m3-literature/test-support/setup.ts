/**
 * Banc d'essai de M3 sur les simulacres de `@biovigil/testing` : cœur de plateforme (audit
 * chaîné, outbox, autorisation, stockage, PII), simulacres métier (esign + OIDC factice,
 * échéances, tâches), trace des recherches, M1 simulé, PubMed simulé (fichiers fixes
 * synthétiques ; aucun appel réseau), dépôt en mémoire et services de M3.
 *
 * @packageDocumentation
 */
import type { RequestContext, TxClient, UUID } from '@biovigil/contracts';
import { M3_DEADLINE_RULES, M3_PERMISSION_CODES, M3_TASK_TYPES } from '@biovigil/contracts/m3';
import { InMemoryHolidayProvider } from '@biovigil/deadlines';
import { FakeClock, createInMemoryCore, type InMemoryCore } from '@biovigil/testing';
import { createInMemoryBusiness, type InMemoryBusiness } from '@biovigil/testing/business';
import { M3_APP_MANIFEST } from '../common/manifest.js';
import { newId, type M3Platform } from '../common/platform.js';
import { FakePubmedConnector } from '../connectors/pubmed/fake.js';
import { FakeWatermarker } from '../copies/watermark.js';
import { createM3Services, type M3Services } from '../services.js';
import { registerM3Subscriptions } from '../events/subscriptions.js';
import type { SourceRow } from '../store/model.js';
import { InMemoryM3Store } from '../store/store.js';
import { FakeM1, InMemoryDocumentPort, InMemorySearchRecords } from './fakes.js';

/** Substances synthétiques. */
export const SYNTH_SUBSTANCES = {
  oxycodone: '019ad3a0-0000-7000-8000-000000000001' as UUID,
  methylphenidate: '019ad3a0-0000-7000-8000-000000000002' as UUID,
  methadone: '019ad3a0-0000-7000-8000-000000000003' as UUID,
  tapentadol: '019ad3a0-0000-7000-8000-000000000004' as UUID,
  lisdexamfetamine: '019ad3a0-0000-7000-8000-000000000005' as UUID,
} as const;

/** Sources amorcées (mêmes identifiants que `packages/db/seed/m3`). */
export const SYNTH_SOURCES = {
  pubmed: '019ad300-0000-7000-8000-000000000001' as UUID,
  embase: '019ad300-0000-7000-8000-000000000002' as UUID,
  localJournal: '019ad300-0000-7000-8000-000000000010' as UUID,
} as const;

const SEED_SOURCES: Omit<SourceRow, 'updatedAt'>[] = [
  {
    id: SYNTH_SOURCES.pubmed,
    code: 'pubmed',
    name: 'PubMed',
    accessMode: 'api',
    issn: null,
    importFormats: ['pubmed_xml'],
    reviewEveryDays: null,
    licenceId: null,
    indexedInPubmed: null,
    active: true,
  },
  {
    id: SYNTH_SOURCES.embase,
    code: 'embase',
    name: 'Embase',
    accessMode: 'manual_import',
    issn: null,
    importFormats: ['ris', 'csv', 'embase_xml'],
    reviewEveryDays: null,
    licenceId: null,
    indexedInPubmed: null,
    active: true,
  },
  {
    id: SYNTH_SOURCES.localJournal,
    code: 'local_journal',
    name: 'Québec Pharmacie',
    accessMode: 'manual_review',
    issn: null,
    importFormats: [],
    reviewEveryDays: 30,
    licenceId: null,
    indexedInPubmed: null,
    active: true,
  },
];

/** Banc d'essai de M3. */
export interface M3TestBed extends M3Services {
  core: InMemoryCore;
  biz: InMemoryBusiness;
  clock: FakeClock;
  platform: M3Platform;
  store: InMemoryM3Store;
  searchRecords: InMemorySearchRecords;
  m1: FakeM1;
  pubmed: FakePubmedConnector;
  documents: InMemoryDocumentPort;
  /** Contexte d'un utilisateur synthétique ayant ces rôles (identifiant stable par nom). */
  as(roles: string | string[], name?: string): RequestContext;
  /** Contexte système (travailleur, abonnements). */
  system(): RequestContext;
}

/** Crée le banc d'essai (horloge fixée à `now`). */
export async function createM3TestBed(now = '2027-01-15T12:00:00Z'): Promise<M3TestBed> {
  const clock = new FakeClock(new Date(now));
  const core = createInMemoryCore({
    clock,
    manifests: [M3_APP_MANIFEST],
    actor: { roles: ['pv_head'] },
  });
  const biz = createInMemoryBusiness({
    core,
    rules: M3_DEADLINE_RULES,
    taskTypes: M3_TASK_TYPES,
    holidays: new InMemoryHolidayProvider([]),
  });
  const onRollback = (tx: TxClient, fn: () => void) =>
    core.transactions.onRollback(tx as never, fn);
  const searchRecords = new InMemorySearchRecords(clock, onRollback);
  const m1 = new FakeM1(clock);
  const pubmed = new FakePubmedConnector();
  const documents = new InMemoryDocumentPort(clock, core.storage);
  const platform: M3Platform = {
    clock,
    transactions: core.transactions,
    audit: core.audit,
    events: core.events.forModule('m3'),
    authz: core.authz,
    esign: biz.esign,
    tasks: biz.tasks,
    deadlines: biz.deadlines.forModule('m3'),
    searchRecords,
    storage: core.storage,
    pii: core.pii,
    settings: core.settings,
    m1,
    pubmed,
    documents,
    watermarker: new FakeWatermarker(),
    userName: async (id) => `Utilisateur ${id.slice(-4)}`,
  };
  const store = new InMemoryM3Store(onRollback);
  const system = () =>
    core.context({ actor: { kind: 'system', roles: [], permissions: M3_PERMISSION_CODES } });
  const services = createM3Services({ platform, store, systemContext: system });
  registerM3Subscriptions(core.events.forModule('m3'), services, platform);
  // Sources amorcées (même jeu que la base).
  await core.transactions.run(core.ctx, async (tctx) => {
    for (const s of SEED_SOURCES) {
      await store.insert(tctx, 'sources', { ...s, updatedAt: now as never });
    }
  });
  const ids = new Map<string, UUID>();
  return {
    ...services,
    core,
    biz,
    clock,
    platform,
    store,
    searchRecords,
    m1,
    pubmed,
    documents,
    as: (roles, name) => {
      const list = Array.isArray(roles) ? roles : [roles];
      const key = name ?? list.join('+');
      if (!ids.has(key)) ids.set(key, newId(clock));
      return core.context({ actor: { roles: list, id: ids.get(key) as UUID } });
    },
    system,
  };
}
