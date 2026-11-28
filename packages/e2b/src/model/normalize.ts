/**
 * Forme canonique pour la comparaison (aller-retour `parse(serialize(x)) ≡ x`) :
 * - clés `undefined` retirées ;
 * - évaluations G.k.9.i triées selon l'ordre des réactions, évaluations vides retirées
 *   (elles ne portent aucune donnée transmissible).
 */
import {
  BatchSchema,
  IcsrSchema,
  type Batch,
  type BatchInput,
  type Icsr,
  type IcsrInput,
} from './icsr.js';

export function pruneUndefined<T>(v: T): T {
  if (Array.isArray(v)) return v.map(pruneUndefined) as T;
  if (v && typeof v === 'object') {
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>)
        .filter(([, x]) => x !== undefined)
        .map(([k, x]) => [k, pruneUndefined(x)]),
    ) as T;
  }
  return v;
}

export function normalizeIcsr(input: IcsrInput | Icsr): Icsr {
  const icsr = IcsrSchema.parse(structuredClone(input));
  const order = (id: string) => {
    const i = icsr.e.findIndex((r) => r.id === id);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  for (const g of icsr.g) {
    g.reactionAssessments = g.reactionAssessments
      .filter((a) => a.causality.length || a.onsetFromStart || a.onsetFromLastDose || a.recurrence)
      .sort((a, b) => order(a.reactionId) - order(b.reactionId));
  }
  return pruneUndefined(icsr);
}

export function normalizeBatch(input: BatchInput | Batch): Batch {
  const b = BatchSchema.parse(structuredClone(input));
  return pruneUndefined({
    ...b,
    messages: b.messages.map((m) => ({ ...m, icsr: normalizeIcsr(m.icsr) })),
  });
}
