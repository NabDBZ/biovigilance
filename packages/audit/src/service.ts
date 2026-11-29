/**
 * `PostgresAuditService` : implémentation complète de `AuditService` (M0 §7.1.4) sur PostgreSQL,
 * plus les opérations de plateforme de M0-19 (journal des connexions, vérification publiée,
 * ancrage WORM).
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  MAX_PAGE_LIMIT,
  auditQuerySchema,
  type AuditEventRef,
  type AuditEventView,
  type AuditExportFormat,
  type AuditQuery,
  type AuditRecordInput,
  type AuditService,
  type AuthzService,
  type ChainVerificationResult,
  type EntityRef,
  type EventBus,
  type ObjectStore,
  type Page,
  type PageRequest,
  type RequestContext,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import {
  prismaTransactionRunner,
  type PiiJsonSealer,
  type TransactionalClient,
  type TransactionRunner,
} from '@biovigil/security';
import { AuditAnchorer, type AuditAnchorRecord } from './anchor/anchorer.js';
import { exportAuditViews, MAX_AUDIT_EXPORT_ROWS } from './query/export.js';
import {
  AuditReader,
  type AuthEventQuery,
  type AuthEventView,
  type DisplayNameResolver,
} from './query/reader.js';
import type { EntityTypeResolver } from './record/entity-types.js';
import { AuditRecorder } from './record/recorder.js';
import { AuditChainVerifier } from './verify/verifier.js';

/** Dépendances du service d'audit. */
export interface PostgresAuditServiceDeps {
  /** Client Prisma (lectures et transactions propres au service). */
  db: TransactionalClient;
  authz: AuthzService;
  entityTypes: EntityTypeResolver;
  /** Chiffrement des PII en enveloppe (`EnvelopePiiJsonSealer`). */
  sealer: PiiJsonSealer;
  /** Stockage objet : exports et ancrages WORM (adaptateur réel : M0-18). */
  storage?: ObjectStore;
  /** Bus d'événements (outbox, M0-20) : résultats de vérification, exports. */
  events?: EventBus;
  displayName?: DisplayNameResolver;
  /** Contexte système (travailleur) pour relire les documents WORM pendant la vérification. */
  systemContext?: () => RequestContext;
  transactions?: TransactionRunner;
  /** Horloge (tests de l'ancrage). */
  now?: () => Date;
}

/** Résultat d'un cycle d'ancrage. */
export interface AnchorCycleResult {
  anchor: AuditAnchorRecord | null;
  verification: ChainVerificationResult;
}

/** Piste d'audit PostgreSQL. */
export class PostgresAuditService implements AuditService {
  readonly recorder: AuditRecorder;
  readonly reader: AuditReader;
  readonly verifier: AuditChainVerifier;
  readonly anchorer?: AuditAnchorer;
  private readonly transactions: TransactionRunner;

  constructor(private readonly deps: PostgresAuditServiceDeps) {
    this.transactions = deps.transactions ?? prismaTransactionRunner(deps.db);
    this.recorder = new AuditRecorder({ entityTypes: deps.entityTypes, sealer: deps.sealer });
    this.reader = new AuditReader({
      db: deps.db,
      authz: deps.authz,
      entityTypes: deps.entityTypes,
      ...(deps.displayName ? { displayName: deps.displayName } : {}),
    });
    if (deps.storage) {
      this.anchorer = new AuditAnchorer({
        db: deps.db,
        storage: deps.storage,
        ...(deps.now ? { now: deps.now } : {}),
      });
    }
    const anchorer = this.anchorer;
    const systemContext = deps.systemContext;
    this.verifier = new AuditChainVerifier({
      db: deps.db,
      ...(anchorer && systemContext
        ? {
            anchors: {
              list: (range) => anchorer.list(range),
              readDocument: (key) => anchorer.readDocument(systemContext(), key),
            },
          }
        : {}),
    });
  }

  record(ctx: RequestContext & { tx: TxClient }, input: AuditRecordInput): Promise<AuditEventRef> {
    return this.recorder.record(ctx, input);
  }

  query(ctx: RequestContext, filter: AuditQuery, page: PageRequest): Promise<Page<AuditEventView>> {
    return this.reader.query(ctx, filter, page);
  }

  history(ctx: RequestContext, entity: EntityRef): Promise<AuditEventView[]> {
    return this.reader.history(ctx, entity);
  }

  /** Journal des connexions (`GET /auth-events`). */
  authEvents(
    ctx: RequestContext,
    filter: AuthEventQuery,
    page: PageRequest,
  ): Promise<Page<AuthEventView>> {
    return this.reader.authEvents(ctx, filter, page);
  }

  verifyChain(range?: { fromSeq?: bigint; toSeq?: bigint }): Promise<ChainVerificationResult> {
    return this.verifier.verify(range);
  }

  /**
   * Vérification à la demande ou planifiée, avec publication du résultat
   * (`POST /audit-chain/verify`, tâche quotidienne) et consignation `verify_chain` (M0 §12.1). `ctx` doit porter `core.audit.verify_chain`,
   * sauf pour un acteur système (travailleur).
   */
  async verifyAndReport(
    ctx: RequestContext,
    range: { fromSeq?: bigint; toSeq?: bigint } = {},
  ): Promise<ChainVerificationResult> {
    if (ctx.actor.kind !== 'system') await this.deps.authz.assert(ctx, 'core.audit.verify_chain');
    if (!this.deps.events) throw new BiovigilError('INVALID_STATE', 'errors.audit.events_missing');
    return this.verifier.verifyAndReport(
      ctx,
      { events: this.deps.events, transactions: this.transactions, audit: this.recorder },
      range,
    );
  }

  /**
   * Cycle d'ancrage horaire : vérifie la chaîne depuis le dernier ancrage, puis ancre la tête.
   * Une chaîne rompue n'est **pas** ancrée (on ne scelle pas une altération) ; l'échec est publié
   * si un bus est fourni.
   */
  async anchorHead(ctx: RequestContext): Promise<AnchorCycleResult> {
    if (!this.anchorer) throw new BiovigilError('INVALID_STATE', 'errors.audit.storage_missing');
    const last = await this.anchorer.latest();
    const range = last ? { fromSeq: last.upToSeq } : {};
    // Cycle horaire : résultat publié, sans événement `verify_chain` (il déplacerait la tête à
    // chaque cycle ; la vérification quotidienne et à la demande sont, elles, consignées).
    const verification = this.deps.events
      ? await this.verifier.verifyAndReport(
          ctx,
          { events: this.deps.events, transactions: this.transactions },
          range,
        )
      : await this.verifier.verify(range);
    if (!verification.ok) return { anchor: null, verification };
    return { anchor: await this.anchorer.anchor(ctx), verification };
  }

  async exportForInspection(
    ctx: RequestContext,
    filter: AuditQuery,
    format: AuditExportFormat,
  ): Promise<{ exportId: UUID }> {
    await this.deps.authz.assert(ctx, 'core.audit.export');
    if (!this.deps.storage)
      throw new BiovigilError('INVALID_STATE', 'errors.audit.storage_missing');
    const parsed = auditQuerySchema.safeParse(filter ?? {});
    if (!parsed.success) throw new BiovigilError('VALIDATION', 'errors.audit.bad_filter');
    const views: AuditEventView[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.reader.list(parsed.data as AuditQuery, {
        limit: MAX_PAGE_LIMIT,
        ...(cursor ? { cursor } : {}),
      });
      views.push(...page.items);
      if (views.length > MAX_AUDIT_EXPORT_ROWS) {
        throw new BiovigilError('VALIDATION', 'errors.audit.export_too_large', {
          max: MAX_AUDIT_EXPORT_ROWS,
        });
      }
      cursor = page.nextCursor;
    } while (cursor);
    const { exportId } = await exportAuditViews(
      {
        storage: this.deps.storage,
        transactions: this.transactions,
        audit: () => this,
        ...(this.deps.events ? { events: this.deps.events } : {}),
      },
      ctx,
      views,
      format,
    );
    return { exportId };
  }
}
