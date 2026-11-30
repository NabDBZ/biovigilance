/**
 * Échéances de M4 (règles `M4_*`, `@biovigil/deadlines` par le service de M0 ; INT-03 : M4
 * planifie et marque `met` ses propres échéances). Le jour 0 est l'instant à la minute
 * (`day0At`) ; la date `day0` est la date locale HE.
 *
 * Dérogation (`waived`) : par `POST /api/v1/core/deadlines/{id}/waive` de M0 (motif + signature
 * `approved` sur l'échéance) ; M4 liste les échéances à déroger comme « prochaine action ».
 *
 * @packageDocumentation
 */
import type {
  DeadlineEvidenceKind,
  DeadlineView,
  EntityRef,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';
import { iso, torontoDate, type M4Platform } from './platform.js';

/** Planifie une échéance (idempotent sur règle, entité et jour 0). */
export function scheduleDeadline(
  p: M4Platform,
  tctx: TxRequestContext,
  rule: string,
  entity: EntityRef,
  day0At: string,
  extra: { dueAt?: string; note?: string; ownerRole?: string } = {},
): Promise<DeadlineView> {
  return p.deadlines.schedule(tctx, {
    rule,
    entity,
    day0: torontoDate(day0At),
    day0At: iso(day0At),
    ...(extra.dueAt ? { dueAt: iso(extra.dueAt) } : {}),
    // Preuve du jour 0 exigée par le moteur (`day0_evidence_required`) : la note du domaine, sinon
    // l'entité et l'instant du jour 0 (aucune PII).
    day0Evidence: { note: extra.note ?? `jour 0 : ${entity.type} ${entity.id} à ${iso(day0At)}` },
    ...(extra.ownerRole ? { owner: { role: extra.ownerRole } } : {}),
  });
}

/** Échéances ouvertes d'une entité pour une règle (ou toutes). */
export async function openDeadlines(
  p: M4Platform,
  entity: EntityRef,
  rule?: string,
): Promise<DeadlineView[]> {
  return (await p.deadlines.listForEntity(entity)).filter(
    (d) => d.status === 'open' && (!rule || d.rule === rule),
  );
}

/** Marque `met` les échéances ouvertes d'une règle (preuve horodatée). */
export async function meetDeadlines(
  p: M4Platform,
  tctx: TxRequestContext,
  entity: EntityRef,
  rule: string,
  evidence: { kind: DeadlineEvidenceKind; ref: string; metAt?: string; documentId?: UUID },
): Promise<DeadlineView[]> {
  const out: DeadlineView[] = [];
  for (const d of await openDeadlines(p, entity, rule)) {
    out.push(
      await p.deadlines.markMet(tctx, d.id, {
        kind: evidence.kind,
        ref: evidence.ref,
        ...(evidence.metAt ? { metAt: iso(evidence.metAt) } : {}),
        ...(evidence.documentId ? { documentId: evidence.documentId } : {}),
      }),
    );
  }
  return out;
}
