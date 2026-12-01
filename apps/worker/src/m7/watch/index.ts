/**
 * Veille des lignes directrices (lot M7-30, spec §11, tâche `M7_GUIDANCE_WATCH`) : chaque mois,
 * le travailleur lit les pages officielles (GUI-0050, GUI-0102, GUI-0063, Loi 25 et son
 * règlement), normalise le texte (balises, espaces, dates de modification retirées), le hache et
 * le compare à l'empreinte précédente. Un changement déclenche une alerte (`onChange`, ex. tâche
 * pour l'AQ et changement M7) ; un échec de lecture déclenche une tâche de vérification manuelle
 * (`onFailure`). L'état (dernière empreinte par source) est fourni par l'appelant.
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import { DAY_MS, type M7JobDef } from '../jobs.js';

/** Source surveillée. */
export interface M7GuidanceSource {
  code: string;
  url: string;
}

/** Pages officielles surveillées (§16 de la spec M7, consultées le 2026-11-28). */
export const M7_GUIDANCE_SOURCES: readonly M7GuidanceSource[] = [
  {
    code: 'GUI-0050',
    url: 'https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/annexe-11-lignes-directrices-systemes-informatises-gui-0050.html',
  },
  {
    code: 'GUI-0102',
    url: 'https://www.canada.ca/en/health-canada/services/drugs-health-products/compliance-enforcement/good-manufacturing-practices/guidance-documents/pharmacovigilance-guidelines-0102/pharmacovigilance-system.html',
  },
  {
    code: 'GUI-0063',
    url: 'https://www.canada.ca/en/health-canada/services/drugs-health-products/compliance-enforcement/good-manufacturing-practices/guidance-documents/risk-classification-pharmacovigilance-observations-0063/risk-rating.html',
  },
  { code: 'P-39.1', url: 'https://www.legisquebec.gouv.qc.ca/fr/document/lc/P-39.1' },
  {
    code: 'A-2.1-r3.1',
    url: 'https://www.legisquebec.gouv.qc.ca/fr/document/rc/A-2.1,%20r.%203.1',
  },
];

/** Dépendances de la veille. */
export interface M7GuidanceWatchDeps {
  fetchText(url: string): Promise<string>;
  lastHash(code: string): Promise<string | undefined>;
  saveHash(code: string, hash: string): Promise<void>;
  onChange(source: M7GuidanceSource, previous: string, current: string): Promise<void>;
  onFailure(source: M7GuidanceSource, error: unknown): Promise<void>;
  sources?: readonly M7GuidanceSource[];
}

/** Texte normalisé d'une page (retire balises, scripts, espaces et dates de modification). */
export function normalizePage(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/(Date de modification|Date modified)\s*:?\s*\d{4}-\d{2}-\d{2}/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Empreinte SHA-256 du texte normalisé. */
export const pageHash = (html: string): string =>
  createHash('sha256').update(normalizePage(html)).digest('hex');

/** Une passe de veille ; renvoie le bilan (vérifiées, changées, en échec). */
export async function runGuidanceWatch(deps: M7GuidanceWatchDeps): Promise<Record<string, number>> {
  let checked = 0;
  let changed = 0;
  let failed = 0;
  for (const src of deps.sources ?? M7_GUIDANCE_SOURCES) {
    try {
      const hash = pageHash(await deps.fetchText(src.url));
      const prev = await deps.lastHash(src.code);
      if (prev && prev !== hash) {
        changed += 1;
        await deps.onChange(src, prev, hash);
      }
      await deps.saveHash(src.code, hash);
      checked += 1;
    } catch (e) {
      failed += 1;
      await deps.onFailure(src, e);
    }
  }
  return { checked, changed, failed };
}

/** Travail mensuel de veille (30 jours). */
export function m7GuidanceWatchJob(deps: M7GuidanceWatchDeps): M7JobDef {
  return {
    name: 'm7.guidance_watch.monthly',
    everyMs: 30 * DAY_MS,
    run: () => runGuidanceWatch(deps),
  };
}
