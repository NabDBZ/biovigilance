/**
 * Indicateurs de l'accueil (écran E2, lot M0-49), calculés côté client à partir des échéances
 * renvoyées par l'API (`GET /deadlines`). Aucune échéance n'est recalculée ici : seules les dates
 * et états fournis par le moteur (`@biovigil/deadlines`, côté serveur) sont comptés.
 *
 * Valeurs prudentes : une échéance ouverte dépassée compte comme « en retard » même si le
 * travailleur ne l'a pas encore marquée `missed` ; une échéance respectée avec retard
 * (`lateByMinutes > 0`) ne compte pas comme respectée dans le taux.
 */
import type { ModuleCode } from '@biovigil/contracts';
import type { DeadlineView } from '../tasks/_lib/work-api';

const DAY_MS = 86_400_000;

/** Module propriétaire d'une règle d'après le préfixe de son code (`CORE_` → `m0`, `M1_` → `m1`). */
export function moduleOfRule(rule: string): ModuleCode | undefined {
  if (rule.startsWith('CORE_')) return 'm0';
  const m = /^M([1-8])_/.exec(rule);
  return m ? (`m${m[1]}` as ModuleCode) : undefined;
}

/** Vrai si l'échéance est en retard à l'instant `now`. */
export function isLate(d: Pick<DeadlineView, 'status' | 'dueAt'>, now: Date): boolean {
  return d.status === 'missed' || (d.status === 'open' && Date.parse(d.dueAt) < now.getTime());
}

/** Échéances en retard par module (modules sans retard omis), triées par module. */
export function overdueByModule(
  deadlines: readonly DeadlineView[],
  now: Date,
): { module: ModuleCode; count: number }[] {
  const counts = new Map<ModuleCode, number>();
  for (const d of deadlines) {
    if (!isLate(d, now)) continue;
    const owner = moduleOfRule(d.rule);
    if (owner) counts.set(owner, (counts.get(owner) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([module, count]) => ({ module, count }))
    .sort((a, b) => a.module.localeCompare(b.module));
}

/**
 * Taux de respect sur `days` jours : échéances arrivées à terme dans la fenêtre (`dueAt` entre
 * `now - days` et `now`), respectées à temps ÷ (respectées + manquées + ouvertes dépassées).
 * `null` si aucune échéance n'est arrivée à terme dans la fenêtre.
 */
export function complianceRate(
  deadlines: readonly DeadlineView[],
  now: Date,
  days: number,
): { rate: number; onTime: number; total: number } | null {
  const from = now.getTime() - days * DAY_MS;
  let onTime = 0;
  let total = 0;
  for (const d of deadlines) {
    const due = Date.parse(d.dueAt);
    if (due < from || due > now.getTime()) continue;
    if (d.status === 'waived' || d.status === 'superseded') continue;
    total++;
    if (d.status === 'met' && !d.lateByMinutes) onTime++;
  }
  return total === 0 ? null : { rate: onTime / total, onTime, total };
}

/** Échéances ouvertes arrivant à terme dans `days` jours (retards compris), par échéance. */
export function dueWithin(
  deadlines: readonly DeadlineView[],
  now: Date,
  days: number,
): DeadlineView[] {
  const until = now.getTime() + days * DAY_MS;
  return deadlines
    .filter((d) => d.status === 'open' && Date.parse(d.dueAt) <= until)
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}

/**
 * Signatures en attente depuis plus de `days` jours : échéances `CORE_SIGNATURE_STEP` ouvertes
 * dont le jour 0 (création de l'étape) est antérieur de plus de `days` jours civils à aujourd'hui.
 */
export function pendingSignaturesOlderThan(
  deadlines: readonly DeadlineView[],
  now: Date,
  days: number,
): number {
  const today = Date.parse(
    `${new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Toronto',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now)}T00:00:00Z`,
  );
  return deadlines.filter(
    (d) =>
      d.rule === 'CORE_SIGNATURE_STEP' &&
      d.status === 'open' &&
      (today - Date.parse(`${d.day0}T00:00:00Z`)) / DAY_MS > days,
  ).length;
}

/** Jours entiers écoulés entre `iso` et `now` (0 si dans le futur ou illisible). */
export function daysSince(iso: string, now: Date): number {
  const ms = now.getTime() - Date.parse(iso);
  return Number.isFinite(ms) && ms > 0 ? Math.floor(ms / DAY_MS) : 0;
}
