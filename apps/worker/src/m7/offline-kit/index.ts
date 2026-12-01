/**
 * Export quotidien de la trousse hors ligne de continuité (lot M7-26, §3.6 N2) : le travailleur
 * appelle le processeur de l'API (`ContinuityService.offlineKit`), qui date, hache et audite
 * l'export ; le rendu PDF/A chiffré est produit par M0.
 *
 * @packageDocumentation
 */
import { DAY_MS, type M7JobDef } from '../jobs.js';

/** Processeur fourni par l'API. */
export interface M7OfflineKitProcessor {
  exportKit(): Promise<{ version: string; worklist: { openDeadlines: number } }>;
}

/** Travail quotidien de la trousse hors ligne. */
export function m7OfflineKitJob(p: M7OfflineKitProcessor): M7JobDef {
  return {
    name: 'm7.offline_kit.daily',
    everyMs: DAY_MS,
    async run() {
      const kit = await p.exportKit();
      return { exported: 1, openDeadlines: kit.worklist.openDeadlines };
    },
  };
}
