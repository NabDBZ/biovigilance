/**
 * Échéances `M3_*` par le service d'échéances de M0 (`@biovigil/deadlines`, seul moteur de
 * calcul ; CLAUDE.md §2). M3 planifie et marque `met` ses propres échéances (INT-03).
 *
 * @packageDocumentation
 */
import type {
  DeadlineEvidenceKind,
  DeadlineView,
  EntityRef,
  IsoDate,
  IsoInstant,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';
import type { M3Platform } from './platform.js';

/** Planifie une échéance M3 (idempotent sur règle, entité, jour 0). */
export function scheduleM3(
  p: M3Platform,
  tctx: TxRequestContext,
  rule: string,
  entity: EntityRef,
  day0: IsoDate,
  opts: {
    day0At?: IsoInstant;
    note?: string;
    ownerRole?: string;
    ownerUserId?: UUID;
    /** Variante déclarée de la règle (`DeadlineRuleDef.variants`). */
    variant?: string;
  } = {},
): Promise<DeadlineView> {
  return p.deadlines.schedule(tctx, {
    rule,
    entity,
    day0,
    ...(opts.day0At ? { day0At: opts.day0At } : {}),
    // Preuve du jour 0 exigée par le moteur de M0 : la note par défaut nomme l'entité source.
    day0Evidence: { note: opts.note ?? `${rule} : jour 0 ${day0} (${entity.type} ${entity.id})` },
    ...(opts.variant ? { variant: opts.variant } : {}),
    ...(opts.ownerRole || opts.ownerUserId
      ? {
          owner: {
            ...(opts.ownerRole ? { role: opts.ownerRole } : {}),
            ...(opts.ownerUserId ? { userId: opts.ownerUserId } : {}),
          },
        }
      : {}),
  });
}

/** Échéances ouvertes d'une règle sur une entité. */
export async function openDeadlines(
  p: M3Platform,
  entity: EntityRef,
  rule: string,
): Promise<DeadlineView[]> {
  const all = await p.deadlines.listForEntity(entity);
  return all.filter((d) => d.rule === rule && d.status === 'open');
}

/** Marque `met` toutes les échéances ouvertes d'une règle sur une entité. */
export async function meetM3(
  p: M3Platform,
  tctx: TxRequestContext,
  entity: EntityRef,
  rule: string,
  evidence: { kind?: DeadlineEvidenceKind; ref: string; metAt?: IsoInstant },
): Promise<number> {
  const open = await openDeadlines(p, entity, rule);
  for (const d of open) {
    await p.deadlines.markMet(tctx, d.id, {
      kind: evidence.kind ?? 'entity_state',
      ref: evidence.ref,
      ...(evidence.metAt ? { metAt: evidence.metAt } : {}),
    });
  }
  return open.length;
}
