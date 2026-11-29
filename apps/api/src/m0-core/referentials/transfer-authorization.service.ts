/**
 * Autorisations de communication de renseignements personnels hors Québec
 * (`DataTransferAuthorization`, Loi 25 art. 17 ; REQ-M0-058 ; lot M0-42) : une autorisation
 * n'existe qu'avec une EFVP **et** une entente écrite (deux documents distincts de la GED),
 * approuvée par la personne qui l'enregistre (`qa` ou responsable de la protection des RP ;
 * `pv_head` ne peut que proposer, ce que la table ne permet pas encore : refus).
 *
 * `TransferGuard` (lot M0-28) lit ces autorisations ; aucune n'est jamais supprimée : une fin
 * anticipée fixe `valid_to`, auditée avec motif.
 *
 * @packageDocumentation
 */
import type { DataTransferAuthorization, PrismaClient } from '@prisma/client';
import {
  dataTransferAuthorizationInputSchema,
  m0Api,
  uuidSchema,
  type AuditService,
  type AuthzService,
  type JsonValue,
  type Page,
  type PageRequest,
  type RequestContext,
  type UUID,
} from '@biovigil/contracts';
import {
  dbDate,
  fail,
  inTransaction,
  isoDate,
  m0Ref,
  nextCursor,
  pageWindow,
  torontoToday,
} from './support.js';

type TransferAuthorizationView = ReturnType<typeof m0Api.dataTransferAuthorizationViewSchema.parse>;

/** Dépendances. */
export interface TransferAuthorizationServiceDeps {
  db: PrismaClient;
  audit: Pick<AuditService, 'record'>;
  authz: Pick<AuthzService, 'assert'>;
  now?: () => Date;
}

function view(r: DataTransferAuthorization): TransferAuthorizationView {
  return {
    id: r.id as UUID,
    organizationId: r.organizationId as UUID,
    destinationCountry: r.destinationCountry,
    ...(r.destinationProvince ? { destinationProvince: r.destinationProvince } : {}),
    purpose: r.purpose,
    efvpDocumentId: r.efvpDocumentId as UUID,
    agreementDocumentId: r.agreementDocumentId as UUID,
    validFrom: isoDate(r.validFrom),
    ...(r.validTo ? { validTo: isoDate(r.validTo) } : {}),
    approvedBy: r.approvedBy as UUID,
    createdAt: r.createdAt.toISOString(),
  };
}

/** Service des autorisations de communication hors Québec. */
export class TransferAuthorizationService {
  private readonly now: () => Date;

  constructor(private readonly deps: TransferAuthorizationServiceDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  async list(
    ctx: RequestContext,
    page: PageRequest = {},
  ): Promise<Page<TransferAuthorizationView>> {
    await this.deps.authz.assert(ctx, 'core.transfer_authorization.manage', {
      attributes: { action: 'read' },
    });
    const { skip, take } = pageWindow(page);
    const [rows, total] = await Promise.all([
      this.deps.db.dataTransferAuthorization.findMany({
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip,
        take,
      }),
      this.deps.db.dataTransferAuthorization.count(),
    ]);
    return { items: rows.map(view), total, ...nextCursor(skip, rows.length, total) };
  }

  /** Enregistre une autorisation (EFVP + entente écrite), approuvée par l'acteur. */
  async create(ctx: RequestContext, input: unknown): Promise<TransferAuthorizationView> {
    const body = dataTransferAuthorizationInputSchema.parse(input);
    const province = body.destinationProvince?.toUpperCase();
    if (body.destinationCountry === 'CA' && !province) {
      fail('VALIDATION', 'errors.transfer.province_required');
    }
    if (body.destinationCountry === 'CA' && province === 'QC') {
      fail('VALIDATION', 'errors.transfer.not_outside_quebec');
    }
    if (body.efvpDocumentId === body.agreementDocumentId) {
      fail('VALIDATION', 'errors.transfer.distinct_documents_required');
    }
    const validFrom = body.validFrom ?? torontoToday(this.now());
    if (body.validTo && body.validTo < validFrom) {
      fail('VALIDATION', 'errors.transfer.valid_to_before_from');
    }
    return inTransaction(this.deps.db, ctx, async (tx, tctx) => {
      await this.deps.authz.assert(ctx, 'core.transfer_authorization.manage', {
        attributes: { action: 'approve' },
      });
      const org = await tx.organization.findFirst({
        where: { id: body.organizationId, deletedAt: null },
      });
      if (!org) fail('VALIDATION', 'errors.transfer.organization_not_found');
      const docs = await tx.document.count({
        where: { id: { in: [body.efvpDocumentId, body.agreementDocumentId] } },
      });
      if (docs !== 2) fail('VALIDATION', 'errors.transfer.document_not_found');
      const row = await tx.dataTransferAuthorization.create({
        data: {
          organizationId: body.organizationId,
          destinationCountry: body.destinationCountry,
          destinationProvince: province ?? null,
          purpose: body.purpose,
          efvpDocumentId: body.efvpDocumentId,
          agreementDocumentId: body.agreementDocumentId,
          validFrom: dbDate(validFrom),
          validTo: body.validTo ? dbDate(body.validTo) : null,
          approvedBy: ctx.actor.id,
        },
      });
      const v = view(row);
      await this.deps.audit.record(tctx, {
        action: 'create',
        entity: m0Ref('data_transfer_authorization', row.id),
        after: v as JsonValue,
        approvedBy: ctx.actor.id,
      });
      return v;
    });
  }

  /** Fin anticipée (motif obligatoire) ; une autorisation n'est jamais supprimée. */
  async end(ctx: RequestContext, id: string, input: unknown): Promise<TransferAuthorizationView> {
    const body = m0Api.referentials.transferAuthorizationEndBodySchema.parse(input);
    if (!uuidSchema.safeParse(id).success) fail('VALIDATION', 'errors.transfer.bad_id');
    return inTransaction(this.deps.db, ctx, async (tx, tctx) => {
      await this.deps.authz.assert(ctx, 'core.transfer_authorization.manage', {
        entity: m0Ref('data_transfer_authorization', id),
        attributes: { action: 'approve' },
      });
      const row = await tx.dataTransferAuthorization.findUnique({ where: { id } });
      if (!row) fail('NOT_FOUND', 'errors.transfer.not_found');
      const before = view(row);
      if (body.validTo < before.validFrom)
        fail('VALIDATION', 'errors.transfer.valid_to_before_from');
      if (before.validTo !== undefined && before.validTo <= body.validTo) {
        fail('INVALID_STATE', 'errors.transfer.already_ended', { validTo: before.validTo });
      }
      const updated = await tx.dataTransferAuthorization.update({
        where: { id },
        data: { validTo: dbDate(body.validTo) },
      });
      const after = view(updated);
      await this.deps.audit.record(tctx, {
        action: 'update',
        entity: m0Ref('data_transfer_authorization', id),
        before: before as JsonValue,
        after: after as JsonValue,
        reason: body.reason,
      });
      return after;
    });
  }
}
