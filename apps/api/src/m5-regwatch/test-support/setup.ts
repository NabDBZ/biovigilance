/**
 * Banc d'essai de M5 sur les simulacres de `@biovigil/testing` : cœur (audit chaîné, outbox,
 * autorisation, PII, référentiels), simulacres métier (documents, esign + OIDC factice, échéances
 * avec les règles `M5_*`, tâches), dépôt M5 en mémoire et services de M5.
 * **Données synthétiques seulement** (préfixe SYNTH).
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import { M5_DEADLINE_RULES, M5_TASK_TYPES } from '@biovigil/contracts/m5';
import { FakeClock, SEED_IDS, createInMemoryCore, type InMemoryCore } from '@biovigil/testing';
import { createInMemoryBusiness, type InMemoryBusiness } from '@biovigil/testing/business';
import { M5_API_MANIFEST } from '../common/manifest.js';
import type { M5Platform } from '../common/platform.js';
import { createM5Services, type M5Services } from '../services.js';
import { createMemoryM5Store, type M5Store } from '../store/store.js';
import { InMemorySearchRecordService } from './search-records.js';
import { MemoryIngestionDispatcher } from '../sources/source.service.js';

/** Banc d'essai de M5. */
export interface M5TestBed extends M5Services {
  core: InMemoryCore;
  biz: InMemoryBusiness;
  clock: FakeClock;
  platform: M5Platform;
  store: M5Store;
  searchRecords: InMemorySearchRecordService;
  /** File des exécutions du travailleur (doublure). */
  dispatcher: MemoryIngestionDispatcher;
  /** Contexte d'un acteur synthétique ayant ces rôles (un utilisateur par jeu de rôles). */
  as(...roles: string[]): RequestContext;
  /** Second utilisateur distinct ayant ces rôles (double vérification). */
  other(...roles: string[]): RequestContext;
  /** Charge et active le référentiel §5.6 (auteur RA, vérificateur QA). */
  seedReference(): Promise<void>;
  /** Crée un produit synthétique et ses teneurs ; renvoie leurs identifiants. */
  product(input: {
    name: string;
    strengths: string[];
    sterile?: boolean;
  }): Promise<{ productId: UUID; presentationIds: UUID[] }>;
}

/** Crée le banc d'essai (horloge fixée à `now`). */
export function createM5TestBed(now = '2026-12-01T15:00:00Z'): M5TestBed {
  const clock = new FakeClock(new Date(now));
  const core = createInMemoryCore({
    clock,
    manifests: [M5_API_MANIFEST],
    actor: { roles: ['regulatory_affairs'] },
    strictEntityTypes: false,
  });
  const biz = createInMemoryBusiness({ core, rules: M5_DEADLINE_RULES, taskTypes: M5_TASK_TYPES });
  const onRollback = (tx: Parameters<typeof core.transactions.onRollback>[0], fn: () => void) =>
    core.transactions.onRollback(tx, fn);
  const searchRecords = new InMemorySearchRecordService(clock, core.audit, onRollback);
  const platform: M5Platform = {
    clock,
    transactions: core.transactions,
    audit: core.audit,
    events: core.events.forModule('m5'),
    authz: core.authz,
    esign: biz.esign,
    deadlines: biz.deadlines.forModule('m5'),
    tasks: biz.tasks,
    documents: biz.documents,
    storage: core.storage,
    settings: core.settings,
    referentials: core.referentials,
    pii: core.pii,
    searchRecords,
  };
  const store = createMemoryM5Store(onRollback);
  const dispatcher = new MemoryIngestionDispatcher();
  const services = createM5Services({
    platform,
    store,
    dispatcher,
    options: { biomedOrganizationId: SEED_IDS.orgBiomed },
  });
  const users = new Map<string, RequestContext>();
  const make = (key: string, roles: string[]) => {
    let ctx = users.get(key);
    if (!ctx) {
      const id = `019acb00-0000-7000-9000-5${String(users.size + 1).padStart(11, '0')}` as UUID;
      ctx = core.context({ actor: { id, roles } });
      core.authz.registerUser({
        userId: ctx.actor.id,
        displayName: `SYNTH ${key}`,
        email: `synth-m5-${users.size}@exemple.test`,
        status: 'active',
        roles: roles.map((code) => ({ code, validFrom: '2026-01-01T00:00:00.000Z' })),
      });
      users.set(key, ctx);
    }
    return ctx;
  };
  const as = (...roles: string[]) => make([...roles].sort().join(','), roles);
  const other = (...roles: string[]) => make(`other:${[...roles].sort().join(',')}`, roles);
  return {
    ...services,
    core,
    biz,
    clock,
    platform,
    store,
    searchRecords,
    dispatcher,
    as,
    other,
    seedReference: async () => {
      await services.reference.seedV1(as('regulatory_affairs'), as('qa'));
    },
    product: async ({ name, strengths, sterile }) => {
      const ctx = as('regulatory_affairs');
      const { id: productId } = await core.referentials.upsert(ctx, 'product', {
        brandName: `SYNTH ${name}`,
        dosageForm: 'comprimé',
        route: 'orale',
        sterile: sterile ?? false,
        status: 'development',
        substanceIds: [],
      });
      const presentationIds: UUID[] = [];
      for (const strength of strengths) {
        const { id } = await core.referentials.upsert(ctx, 'presentation', {
          productId,
          strength,
          dinStatus: 'pending',
        });
        presentationIds.push(id);
      }
      return { productId, presentationIds };
    },
  };
}
