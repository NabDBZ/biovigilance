/**
 * Export de la piste d'audit pour une inspection (REQ-M0-023, REQ-M0-047) : CSV ou JSON Lines,
 * à partir des vues **sans PII**, déposé dans le stockage objet, audité (`export`) et annoncé par
 * `core.export.generated`. Le PDF est livré par M0-22 avec le rendu PDF/A (M0-27) : en attendant,
 * il est refusé (`INVALID_STATE`) plutôt que simulé.
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import {
  AUDIT_EXPORT_FORMATS,
  BiovigilError,
  coreExportGenerated,
  type AuditEventView,
  type AuditExportFormat,
  type AuditService,
  type EventBus,
  type ObjectStore,
  type RequestContext,
  type UUID,
} from '@biovigil/contracts';
import { uuidv7, type TransactionRunner } from '@biovigil/security';

/** Nombre maximal d'événements dans un export synchrone. */
export const MAX_AUDIT_EXPORT_ROWS = 100_000;

const CSV_COLUMNS = [
  'seq',
  'at',
  'actorId',
  'actorKind',
  'action',
  'module',
  'entityType',
  'entityId',
  'changes',
  'reason',
  'approvedBy',
  'hash',
  'prevHash',
] as const;

/** Cellule CSV (RFC 4180), protégée contre l'injection de formules. */
export function csvCell(value: unknown): string {
  let s = value === undefined || value === null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Contenu d'un export. */
export function renderAuditExport(views: AuditEventView[], format: 'csv' | 'jsonl'): string {
  if (format === 'jsonl') return views.map((v) => JSON.stringify(v)).join('\n');
  const lines = views.map((v) =>
    [
      v.seq,
      v.at,
      v.actor.id,
      v.actor.kind,
      v.action,
      v.entity.module,
      v.entity.type,
      v.entity.id,
      JSON.stringify(v.changes),
      v.reason,
      v.approvedBy,
      v.hash,
      v.prevHash,
    ]
      .map(csvCell)
      .join(','),
  );
  return [CSV_COLUMNS.join(','), ...lines].join('\r\n');
}

/** Dépendances de l'export. */
export interface AuditExportDeps {
  storage: ObjectStore;
  transactions: TransactionRunner;
  events?: EventBus;
  /** Écriture de l'audit (`record`). */
  audit: () => Pick<AuditService, 'record'>;
}

/** Exporte des vues déjà filtrées et autorisées. */
export async function exportAuditViews(
  deps: AuditExportDeps,
  ctx: RequestContext,
  views: AuditEventView[],
  format: AuditExportFormat,
): Promise<{ exportId: UUID; fileId: UUID; sha256: string }> {
  if (!(AUDIT_EXPORT_FORMATS as readonly string[]).includes(format)) {
    throw new BiovigilError('VALIDATION', 'errors.audit.export_format');
  }
  if (format === 'pdf') {
    throw new BiovigilError('INVALID_STATE', 'errors.audit.export_pdf_unavailable');
  }
  const content = Buffer.from(renderAuditExport(views, format), 'utf8');
  const sha256 = createHash('sha256').update(content).digest('hex');
  const exportId = uuidv7();
  const stored = await deps.storage.put(ctx, {
    bytes: new Uint8Array(content),
    mime: format === 'csv' ? 'text/csv' : 'application/x-ndjson',
    filename: `audit-export-${exportId}.${format}`,
  });
  await deps.transactions.run(ctx, async (tctx) => {
    await deps.audit().record(tctx, {
      action: 'export',
      entity: { module: 'm0', type: 'audit_export', id: exportId },
      metadata: { format, count: views.length, fileId: stored.fileId, sha256 },
    });
    await deps.events?.publish(tctx, coreExportGenerated, {
      exportId,
      kind: 'audit',
      fileSha256: sha256,
    });
  });
  return { exportId, fileId: stored.fileId, sha256 };
}
