/**
 * Services transverses réels de l'API (intégration M0-17/19, M0-18, M0-20) : piste d'audit
 * PostgreSQL chaînée (`PostgresAuditService`), bus d'événements à outbox (`PrismaEventBus`) et
 * stockage objet WORM (`PrismaObjectStore`, pilote local en développement).
 *
 * L'audit réel active les écritures qui en dépendent (attributions de rôles, provisionnement au
 * premier login, dépôt documentaire) : sans `AuditService`, ces endpoints ne sont pas montés
 * (`CLAUDE.md` §2, aucune écriture sans audit).
 *
 * @packageDocumentation
 */
import type {
  AuditService,
  AuthzService,
  BiovigilModuleManifest,
  EntityTypeDef,
} from '@biovigil/contracts';
import {
  PostgresAuditService,
  StaticEntityTypeRegistry,
  auditSystemContext,
} from '@biovigil/audit';
import { PrismaObjectStore, type ObjectBackend } from '@biovigil/documents/storage';
import { PrismaEventBus } from '@biovigil/events';
import {
  EnvelopeEncryption,
  EnvelopePiiJsonSealer,
  SqlDataKeyStore,
  type KeyProvider,
} from '@biovigil/security';
import type { PrismaClient } from '@prisma/client';
import { M0_ENTITY_TYPES } from './m0-manifest.js';

export {
  M0_DEADLINE_RULES,
  M0_ENTITY_TYPES,
  M0_MANIFEST,
  uniqueEntityTypes,
} from './m0-manifest.js';

/** Types d'entités de M0 connus de la piste d'audit (manifeste de M0, `m0-manifest.ts`). */
export const M0_CORE_ENTITY_TYPES: readonly EntityTypeDef[] = M0_ENTITY_TYPES;

/** Options de {@link createPlatformServices}. */
export interface PlatformServicesOptions {
  db: PrismaClient;
  /** Autorisation sur la base (lecture de l'audit filtrée par ACL). */
  authz: AuthzService;
  /** Manifestes des modules enregistrés (types d'entités, émetteurs d'événements). */
  manifests?: readonly BiovigilModuleManifest[];
  /** Fournisseur de KEK (local en développement, coffre de clés en production). */
  keyProvider: KeyProvider;
  /** Adaptateur du stockage objet (`createObjectBackend`). */
  objectBackend: ObjectBackend;
  /** Horloge (tests). */
  now?: () => Date;
}

/** Services transverses réels. */
export interface PlatformServices {
  audit: PostgresAuditService;
  events: PrismaEventBus;
  store: PrismaObjectStore;
  entityTypes: StaticEntityTypeRegistry;
  /** Chiffrement en enveloppe des PII d'un JSON (instantanés signés, audit). */
  sealer: EnvelopePiiJsonSealer;
}

/** Délègue à un `AuditService` construit plus tard (dépendance circulaire stockage ↔ audit). */
function lateAudit(get: () => AuditService): AuditService {
  return {
    record: (ctx, input) => get().record(ctx, input),
    query: (ctx, filter, page) => get().query(ctx, filter, page),
    history: (ctx, entity) => get().history(ctx, entity),
    verifyChain: (range) => get().verifyChain(range),
    exportForInspection: (ctx, filter, format) => get().exportForInspection(ctx, filter, format),
  };
}

/** Construit l'audit, le bus et le stockage objet sur la base de l'API. */
export function createPlatformServices(options: PlatformServicesOptions): PlatformServices {
  const manifests = options.manifests ?? [];
  const entityTypes = new StaticEntityTypeRegistry([
    ...M0_CORE_ENTITY_TYPES,
    ...manifests.flatMap((m) => m.entityTypes),
  ]);
  const encryption = new EnvelopeEncryption({
    keys: options.keyProvider,
    store: new SqlDataKeyStore(options.db),
  });
  const events = new PrismaEventBus({
    prisma: options.db,
    manifests,
    ...(options.now ? { now: options.now } : {}),
  });
  const holder: { audit?: PostgresAuditService } = {};
  const store = new PrismaObjectStore({
    prisma: options.db,
    backend: options.objectBackend,
    audit: lateAudit(() => holder.audit as PostgresAuditService),
    ...(options.now ? { now: options.now } : {}),
  });
  const sealer = new EnvelopePiiJsonSealer(encryption);
  const audit = new PostgresAuditService({
    db: options.db,
    authz: options.authz,
    entityTypes,
    sealer,
    storage: store,
    events,
    systemContext: () => auditSystemContext('api'),
    ...(options.now ? { now: options.now } : {}),
  });
  holder.audit = audit;
  return { audit, events, store, entityTypes, sealer };
}
