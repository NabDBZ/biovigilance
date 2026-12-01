/**
 * `createInMemoryCore()` (M0 §7.1.13) : services de plateforme de M0 en mémoire, qui respectent
 * les mêmes invariants que les implémentations réelles (chaîne d'audit vérifiable, motif
 * obligatoire, outbox transactionnelle, refus par défaut, WORM, Loi 25).
 *
 * Les simulacres métier (documents, esign, exports, imports, deadlines, tasks, search,
 * notifications) sont livrés par le lot M0-08.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  defineManifest,
  type Actor,
  type BiovigilModuleManifest,
  type RequestContext,
  type TxRequestContext,
} from '@biovigil/contracts';
import { InMemoryAuditService } from '../audit/in-memory-audit.js';
import { PermissionCatalog } from '../authz/catalog.js';
import { InMemoryAuthzService } from '../authz/in-memory-authz.js';
import { InMemoryEventBus } from '../events/in-memory-bus.js';
import { FakePiiCrypto } from '../pii/fake-pii-crypto.js';
import { InMemoryTransferGuard } from '../pii/transfer-guard.js';
import { InMemoryReferentialService } from '../referentials/in-memory-referentials.js';
import type { ReferentialSeed } from '../referentials/synthetic-seed.js';
import { InMemorySettingsService } from '../settings/in-memory-settings.js';
import { InMemoryObjectStore } from '../storage/in-memory-object-store.js';
import { FakeClock } from './clock.js';
import { isActor, makeActor, makeContext, type ActorInput, type ContextInput } from './context.js';
import { InMemoryEntityTypeRegistry } from './entity-types.js';
import { InMemoryTransactions } from './transactions.js';

/** Options de `createInMemoryCore`. */
export interface InMemoryCoreOptions {
  clock?: FakeClock;
  /** Acteur par défaut (rôles `pv_head` si absent ; permissions calculées depuis les rôles). */
  actor?: ActorInput;
  /** Manifestes de modules à enregistrer (permissions, types d'entités, politiques). */
  manifests?: readonly BiovigilModuleManifest[];
  /** Refuser les références vers un type d'entité inconnu (défaut : oui). */
  strictEntityTypes?: boolean;
  /** Livraison des événements : `manual` (défaut, `flush()`) ou `auto`. */
  eventDelivery?: 'manual' | 'auto';
  /** Exiger qu'un abonnement figure au registre 04 §3.3 (défaut : oui). */
  strictSubscriptions?: boolean;
  /** Données de référence (défaut : jeu synthétique). */
  referentialSeed?: ReferentialSeed;
}

/** Services de plateforme en mémoire et outils de test. */
export interface InMemoryCore {
  clock: FakeClock;
  transactions: InMemoryTransactions;
  entityTypes: InMemoryEntityTypeRegistry;
  permissions: PermissionCatalog;
  audit: InMemoryAuditService;
  events: InMemoryEventBus;
  authz: InMemoryAuthzService;
  storage: InMemoryObjectStore;
  pii: FakePiiCrypto;
  transferGuard: InMemoryTransferGuard;
  settings: InMemorySettingsService;
  referentials: InMemoryReferentialService;
  /** Contexte de l'acteur par défaut (sans transaction). */
  ctx: RequestContext;
  /** Construit un acteur (permissions issues des rôles, manifestes compris). */
  actor(input?: ActorInput): Actor;
  /** Construit un contexte. */
  context(input?: ContextInput): RequestContext;
  /** Exécute `fn` dans une transaction simulée (audit et outbox annulés en cas d'erreur). */
  transaction<T>(ctx: RequestContext, fn: (ctx: TxRequestContext) => Promise<T>): Promise<T>;
  /** Enregistre le manifeste d'un module. */
  registerManifest(manifest: BiovigilModuleManifest): void;
  /** Livre les événements en attente (outbox → abonnés). */
  flush(): Promise<void>;
}

/** Crée les services de plateforme en mémoire. */
export function createInMemoryCore(options: InMemoryCoreOptions = {}): InMemoryCore {
  const clock = options.clock ?? new FakeClock();
  const transactions = new InMemoryTransactions();
  const entityTypes = new InMemoryEntityTypeRegistry(undefined, options.strictEntityTypes ?? true);
  const permissions = new PermissionCatalog();
  const authz = new InMemoryAuthzService(permissions, clock);

  // Dépendances croisées (audit ↔ chiffrement) résolues tardivement par des fonctions.
  const pii: FakePiiCrypto = new FakePiiCrypto({
    audit: (): InMemoryAuditService => audit,
    authz: () => authz,
    transactions,
  });
  const audit: InMemoryAuditService = new InMemoryAuditService({
    clock,
    transactions,
    entityTypes,
    pii,
    authz: () => authz,
    displayName: (id) => authz.user(id)?.displayName ?? `acteur ${id.slice(0, 8)}`,
  });
  const events = new InMemoryEventBus({
    clock,
    transactions,
    delivery: options.eventDelivery ?? 'manual',
    strictSubscriptions: options.strictSubscriptions ?? true,
  });
  const storage = new InMemoryObjectStore({ clock, transactions, audit: () => audit, pii });
  const settings = new InMemorySettingsService({
    clock,
    transactions,
    audit: () => audit,
    authz: () => authz,
    events: () => events,
  });
  const referentials = new InMemoryReferentialService({
    clock,
    transactions,
    audit: () => audit,
    authz: () => authz,
    events: () => events,
    ...(options.referentialSeed ? { seed: options.referentialSeed } : {}),
  });
  const transferGuard = new InMemoryTransferGuard({
    clock,
    transactions,
    audit: () => audit,
    authz: () => authz,
    referentials: () => referentials,
  });

  const registered = new Set<string>();
  const registerManifest = (manifest: BiovigilModuleManifest) => {
    defineManifest(manifest);
    if (registered.has(manifest.module)) {
      throw new BiovigilError('CONFLICT', 'errors.manifest.duplicate', { module: manifest.module });
    }
    for (const e of manifest.events) {
      if (e.owner !== manifest.module) {
        throw new BiovigilError('VALIDATION', 'errors.manifest.event_owner', {
          event: e.name,
          module: manifest.module,
        });
      }
    }
    for (const t of manifest.entityTypes) {
      if (t.module !== manifest.module) {
        throw new BiovigilError('VALIDATION', 'errors.manifest.entity_module', {
          entityType: t.type,
          module: manifest.module,
        });
      }
    }
    permissions.register(manifest.module, manifest.permissions);
    for (const t of manifest.entityTypes) entityTypes.register(t);
    for (const p of manifest.policies ?? []) authz.registerPolicy(p);
    // INT-15 : valeur prudente des flags du module tant qu'aucune valeur n'est approuvée.
    settings.registerFeatureFlags(manifest.featureFlags);
    registered.add(manifest.module);
  };
  for (const m of options.manifests ?? []) registerManifest(m);

  const actor = (input: ActorInput = {}) => makeActor({ ...options.actor, ...input }, permissions);
  const defaultActor = actor();
  authz.registerUser({
    userId: defaultActor.id,
    displayName: 'Utilisateur synthétique',
    email: 'utilisateur@exemple.test',
    status: 'active',
    roles: defaultActor.roles.map((code) => ({ code, validFrom: '2026-01-01T00:00:00.000Z' })),
  });

  return {
    clock,
    transactions,
    entityTypes,
    permissions,
    audit,
    events,
    authz,
    storage,
    pii,
    transferGuard,
    settings,
    referentials,
    ctx: makeContext({ actor: defaultActor }, permissions),
    actor,
    context: (input: ContextInput = {}) =>
      makeContext(
        {
          ...input,
          actor: input.actor && isActor(input.actor) ? input.actor : actor(input.actor ?? {}),
        },
        permissions,
      ),
    transaction: (ctx, fn) => transactions.run(ctx, fn),
    registerManifest,
    flush: async () => {
      await events.drain();
    },
  };
}
