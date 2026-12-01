/**
 * Lecteurs de l'import du portefeuille (lot M5-29c ; §5.4, §5.7) : `README.md` et
 * `NOTES-logique.md` de la trousse de Biomed (**absents du dépôt** ; forme supposée, à confirmer,
 * testée sur des fichiers synthétiques) :
 *
 * - `README.md` : `## Produits` tableau `| produit | teneurs (séparées par « ; ») | forme |
 *   concédant(s) (« ; ») | molécule |` ; `## Concurrents` liste de sociétés.
 * - `NOTES-logique.md` : `## Benchmarks` tableau `| produit | type d'autorisation (`M5AuthSubtype`) |
 *   jours | année | étape (`first_question` ou `decision`) |`.
 *
 * Contrôles : aucun DIN « 00000000 » (DIN à attribuer : vide) ; teneurs non vides ; concédants
 * corrigés par [R1] B-4 au moment de l'import (`corrections`).
 *
 * @packageDocumentation
 */
import { markdownList, markdownTable } from '../legacy-files.js';

/** Produit du portefeuille lu. */
export interface PortfolioProduct {
  name: string;
  strengths: string[];
  dosageForm: string;
  licensors: string[];
  molecule: string;
  importedFrom: string;
}

/** Valeur de référence (benchmark) lue. */
export interface BenchmarkInput {
  label: string;
  subtype: string;
  days: number;
  year: number;
  milestone: string;
  importedFrom: string;
}

/** Lecture du portefeuille. */
export interface PortfolioRead {
  products: PortfolioProduct[];
  competitors: string[];
  benchmarks: BenchmarkInput[];
  anomalies: { section: string; code: string }[];
}

/** Corrections de concédants ([R1] B-4) appliquées à l'import : produit → concédants retenus. */
export type LicensorCorrections = Readonly<Record<string, string[]>>;

/** `README.md` de la trousse. */
export function readTrousseReadme(
  md: string,
  corrections: LicensorCorrections = {},
  file = 'README.md',
): PortfolioRead {
  const out: PortfolioRead = { products: [], competitors: [], benchmarks: [], anomalies: [] };
  for (const [name, strengths, form, licensors, molecule] of markdownTable(md, /Produits/i)) {
    if (!name) continue;
    const list = (strengths ?? '')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!list.length) out.anomalies.push({ section: name, code: 'no_strength' });
    if (/\b0{8}\b/.test(`${strengths ?? ''} ${licensors ?? ''}`)) {
      out.anomalies.push({ section: name, code: 'placeholder_din_rejected' });
    }
    out.products.push({
      name,
      strengths: list.filter((s) => !/^0{8}$/.test(s)),
      dosageForm: form ?? '',
      licensors:
        corrections[name] ??
        (licensors ?? '')
          .split(';')
          .map((s) => s.trim())
          .filter(Boolean),
      molecule: (molecule ?? name).toLowerCase(),
      importedFrom: `${file}#${name}`,
    });
  }
  out.competitors = markdownList(md, /Concurrents/i);
  return out;
}

/** `NOTES-logique.md` de la trousse (benchmarks, §3). */
export function readTrousseNotes(md: string, file = 'NOTES-logique.md'): PortfolioRead {
  const out: PortfolioRead = { products: [], competitors: [], benchmarks: [], anomalies: [] };
  for (const [label, subtype, days, year, milestone] of markdownTable(md, /Benchmarks/i)) {
    const d = Number(days);
    const y = Number(year);
    if (!label || !subtype || !Number.isFinite(d) || !Number.isFinite(y)) {
      out.anomalies.push({ section: 'Benchmarks', code: 'row_unparsed' });
      continue;
    }
    out.benchmarks.push({
      label,
      subtype,
      days: d,
      year: y,
      milestone: milestone ?? '',
      importedFrom: `${file}#benchmarks`,
    });
  }
  return out;
}
