/**
 * Prévision quotidienne des pénuries (lot M4-12 ; M4 §3.1 D-1, §11.3) : chaque jour à 06 h 30 HE
 * (après les imports quotidiens de 06 h 00), la tâche demande à M4 de recalculer la couverture de
 * chaque DIN suivi et d'enregistrer les signaux dans l'horizon de 26 semaines.
 *
 * @packageDocumentation
 */
import type { M4JobDef } from '../jobs.js';

/** Port vers M4 : liste des DIN suivis et calcul (rend vrai si un signal est créé). */
export interface M4ShortageForecastPort {
  presentations(): Promise<string[]>;
  run(productPresentationId: string, today: string): Promise<boolean>;
}

/** Date locale HE (`AAAA-MM-JJ`). */
export function torontoDay(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Tâche quotidienne. */
export function shortageForecastJob(port: M4ShortageForecastPort): M4JobDef {
  return {
    name: 'shortage-forecast',
    cron: '30 6 * * *',
    processor: {
      async run(now) {
        const today = torontoDay(now);
        let signals = 0;
        const ids = await port.presentations();
        for (const id of ids) if (await port.run(id, today)) signals += 1;
        return { presentations: ids.length, signals };
      },
    },
  };
}
