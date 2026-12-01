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
import { BiovigilError } from '@biovigil/contracts';
import type {
  UUID,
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
import {
  PrismaObjectStore,
  type ObjectBackend,
  type ObjectEncryption,
} from '@biovigil/documents/storage';
import { PrismaEventBus, SYSTEM_ACTOR_ID } from '@biovigil/events';
import {
  BlindIndexer,
  EnvelopeEncryption,
  EnvelopePiiCrypto,
  EnvelopePiiJsonSealer,
  SqlDataKeyStore,
  prismaTransactionRunner,
  type TransactionRunner,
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
  /** Clé des index aveugles (`PII_BLIND_INDEX_KEY`) : active `PiiCrypto` pour les modules. */
  blindIndexKey?: Uint8Array;
  /** Horloge (tests). */
  now?: () => Date;
  /**
   * Observateur des écritures d'audit (signaux Loi 25 : démasquages, exports) ; appelé après
   * l'écriture, jamais bloquant, sans valeur PII.
   */
  onAudit?: AuditObserver;
}

/** Observateur d'une écriture d'audit. */
export type AuditObserver = (
  ctx: Parameters<AuditService['record']>[0],
  input: Parameters<AuditService['record']>[1],
) => void;

/**
 * Enveloppe un service d'audit : chaque `record` réussi est signalé à l'observateur. Une erreur de
 * l'observateur est ignorée (la piste d'audit prime).
 */
export function observeAudit<T extends AuditService>(audit: T, observer: AuditObserver): T {
  const record: AuditService['record'] = async (ctx, input) => {
    const ref = await audit.record(ctx, input);
    try {
      observer(ctx, input);
    } catch {
      /* jamais bloquant */
    }
    return ref;
  };
  return Object.create(audit, { record: { value: record, enumerable: true } }) as T;
}

/** Services transverses réels. */
export interface PlatformServices {
  audit: PostgresAuditService;
  events: PrismaEventBus;
  store: PrismaObjectStore;
  entityTypes: StaticEntityTypeRegistry;
  /** Chiffrement en enveloppe des PII d'un JSON (instantanés signés, audit). */
  sealer: EnvelopePiiJsonSealer;
  /** Exécuteur de transactions Prisma (`CORE_SERVICE_TOKENS.transactions`). */
  transactions: TransactionRunner;
  /** Chiffrement des PII des modules métier (`CORE_SERVICE_TOKENS.pii`). */
  pii?: EnvelopePiiCrypto;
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

/** Nom affiché de l'acteur système dans l'historique d'audit. */
export const SYSTEM_ACTOR_DISPLAY_NAME = 'BioVigil (système)';

/**
 * Nom imprimé des acteurs de l'audit (défaut n° 2 de la démo D1) : `users.display_name` (comptes
 * de personne et de service), l'acteur système, sinon la fin de l'identifiant (jamais une PII).
 * Cache en mémoire de courte durée (5 min) : un historique ne relit pas la base à chaque ligne.
 */
export function userDisplayNameResolver(
  db: Pick<PrismaClient, 'user'>,
  now: () => Date = () => new Date(),
  ttlMs = 5 * 60_000,
): (actorId: UUID) => Promise<string> {
  const cache = new Map<string, { name: string; until: number }>();
  return async (actorId) => {
    if (actorId === SYSTEM_ACTOR_ID) return SYSTEM_ACTOR_DISPLAY_NAME;
    const hit = cache.get(actorId);
    const t = now().getTime();
    if (hit && hit.until > t) return hit.name;
    const user = await db.user.findUnique({
      where: { id: actorId },
      select: { displayName: true },
    });
    const name = user?.displayName ?? `acteur …${actorId.slice(-12)}`;
    if (cache.size > 10_000) cache.clear();
    cache.set(actorId, { name, until: t + ttlMs });
    return name;
  };
}

/**
 * Chiffrement des objets stockés par la clé de données de leur entité (M0-29 : effacement
 * cryptographique, REQ-M0-061) : enveloppe AES-256-GCM de `@biovigil/security`.
 */
export function envelopeObjectEncryption(
  encryption: EnvelopeEncryption,
  keys: SqlDataKeyStore,
): ObjectEncryption {
  return {
    async encrypt(scope, plaintext) {
      const ciphertext = await encryption.encrypt(scope, plaintext);
      return { ciphertext, encryptionKeyId: encryption.keyIdOf(ciphertext) };
    },
    async decrypt(encryptionKeyId, ciphertext) {
      const record = await keys.findById(encryptionKeyId);
      if (!record || record.destroyedAt) {
        throw new BiovigilError('INVALID_STATE', 'errors.pii.key_shredded');
      }
      return encryption.decrypt(record.scope, ciphertext);
    },
  };
}

/** Construit l'audit, le bus et le stockage objet sur la base de l'API. */
export function createPlatformServices(options: PlatformServicesOptions): PlatformServices {
  const manifests = options.manifests ?? [];
  const entityTypes = new StaticEntityTypeRegistry([
    ...M0_CORE_ENTITY_TYPES,
    ...manifests.flatMap((m) => m.entityTypes),
  ]);
  const keyStore = new SqlDataKeyStore(options.db);
  const encryption = new EnvelopeEncryption({ keys: options.keyProvider, store: keyStore });
  const events = new PrismaEventBus({
    prisma: options.db,
    manifests,
    ...(options.now ? { now: options.now } : {}),
  });
  const holder: { audit?: PostgresAuditService } = {};
  const store = new PrismaObjectStore({
    prisma: options.db,
    backend: options.objectBackend,
    encryption: envelopeObjectEncryption(encryption, keyStore),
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
    displayName: userDisplayNameResolver(options.db, options.now),
    ...(options.now ? { now: options.now } : {}),
  });
  holder.audit = audit;
  const transactions = prismaTransactionRunner(options.db as never);
  const observed = options.onAudit ? observeAudit(audit, options.onAudit) : audit;
  const pii = options.blindIndexKey
    ? new EnvelopePiiCrypto({
        encryption,
        blindIndex: new BlindIndexer(options.blindIndexKey),
        authz: options.authz,
        audit: () => observed,
        transactions,
      })
    : undefined;
  return {
    audit: observed,
    events,
    store,
    entityTypes,
    sealer,
    transactions,
    ...(pii ? { pii } : {}),
  };
}
