/**
 * Travaux quotidiens des revues et de la qualité de M7 (lot M7-20) : attributions de formation
 * échues (`training.assignment.overdue`), CAPA à échéance prochaine (`quality.capa.due_soon`).
 * Les rappels et escalades des échéances `M7_*` (revues de piste d'audit, accès, restaurations,
 * revues périodiques) sont envoyés par le moteur d'échéances de M0.
 *
 * @packageDocumentation
 */
import { DAY_MS, type M7JobDef } from '../jobs.js';

/** Processeur fourni par l'API (`TrainingService`, `CapaService` de M7). */
export interface M7ReviewsProcessor {
  markOverdueTraining(): Promise<string[]>;
  announceCapaDueSoon(): Promise<string[]>;
}

/** Travail quotidien des revues. */
export function m7ReviewsJob(p: M7ReviewsProcessor): M7JobDef {
  return {
    name: 'm7.reviews.daily',
    everyMs: DAY_MS,
    async run() {
      const overdue = await p.markOverdueTraining();
      const dueSoon = await p.announceCapaDueSoon();
      return { trainingOverdue: overdue.length, capaDueSoon: dueSoon.length };
    },
  };
}
