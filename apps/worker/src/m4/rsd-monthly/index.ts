/**
 * Rapport mensuel RSD (lot M4-15 ; M4 §3.1 F) : le dernier jour du mois, la tâche demande à M4 de
 * programmer l'inventaire physique de chaque installation (`M4_RSD_MONTH_END_COUNT`) ; le 3 du mois
 * suivant (clôture des imports), elle demande la génération du brouillon du mois précédent.
 *
 * @packageDocumentation
 */
import type { M4JobDef } from '../jobs.js';
import { torontoDay } from '../shortage-forecast/index.js';

/** Port vers M4. */
export interface M4RsdMonthlyPort {
  facilities(): Promise<string[]>;
  scheduleMonthEndCount(facilityLicenceId: string, lastDayOfMonth: string): Promise<void>;
  generateDraft(facilityLicenceId: string, period: string): Promise<void>;
}

/** Dernier jour du mois d'une date `AAAA-MM-JJ`. */
export function lastDayOfMonth(day: string): string {
  const [y, m] = day.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** Période précédente `AAAA-MM`. */
export function previousPeriod(day: string): string {
  const [y, m] = day.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
}

/** Tâche quotidienne (07 h 00 HE) : agit le dernier jour du mois et le 3. */
export function rsdMonthlyJob(port: M4RsdMonthlyPort): M4JobDef {
  return {
    name: 'rsd-monthly',
    cron: '0 7 * * *',
    processor: {
      async run(now) {
        const today = torontoDay(now);
        let counts = 0;
        let drafts = 0;
        for (const f of await port.facilities()) {
          if (today === lastDayOfMonth(today)) {
            await port.scheduleMonthEndCount(f, today);
            counts += 1;
          }
          if (today.endsWith('-03')) {
            await port.generateDraft(f, previousPeriod(today));
            drafts += 1;
          }
        }
        return { counts, drafts };
      },
    },
  };
}
