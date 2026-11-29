/**
 * Lecteurs de l'import des faits, recherches et questions (lot M5-29b ; §5.4) : `revision.md`
 * (sections A, E-1, annexe des URL) et `R1_exactitude.md` (B-1 à B-5, C, D). Les fichiers ne
 * sont **pas dans le dépôt** ; la forme ci-dessous est une **hypothèse documentée** (à confirmer à
 * la réception), testée sur des fichiers synthétiques :
 *
 * - `revision.md` : `## A` tableau `| code | domaine | valeur retenue | verdict | source |` ;
 *   `## E-1` tableau `| domaine | énoncé | base légale | source |` ; `## Annexe` liste d'URL.
 * - `R1_exactitude.md` : `## B` tableau `| code BDPP | produit | statut | date | verdict |` ;
 *   `## C` tableau `| code | correction |` ; `## D` liste `D-n : question`.
 *
 * Verdicts : « CONFIRMÉ » → `confirmed`, « NON VÉRIFIABLE » → `unverifiable`, « À CONFIRMER » →
 * `to_confirm`, « À CORRIGER » → `to_correct` (éléments de recherche).
 *
 * @packageDocumentation
 */
import { markdownList, markdownTable } from '../legacy-files.js';

/** Fait de référence lu. */
export interface FactInput {
  code: string;
  domain: string;
  statementFr: string;
  legalBasis: string | null;
  sourceUrl: string | null;
  verification: 'confirmed' | 'to_confirm' | 'unverifiable';
  importedFrom: string;
}

/** Résultat d'une recherche héritée. */
export interface LegacySearchItem {
  rank: number;
  externalRef: string;
  title: string;
  facts: Record<string, string>;
  verdict: 'confirmed' | 'to_correct' | 'unverifiable';
}

/** Recherche héritée. */
export interface LegacySearch {
  sourceDetail: 'bdpp_api' | 'web_search';
  queryText: string;
  runAt: string;
  endpointUrl: string | null;
  resultSummary: string;
  items: LegacySearchItem[];
  importedFrom: string;
}

/** Question aux autorités lue. */
export interface QuestionInput {
  code: string;
  question: string;
  importedFrom: string;
}

/** Lecture d'un fichier de faits. */
export interface FactsRead {
  facts: FactInput[];
  searches: LegacySearch[];
  questions: QuestionInput[];
  anomalies: { section: string; code: string }[];
}

const verdict = (v: string): FactInput['verification'] => {
  const u = v.toUpperCase();
  if (u.includes('NON VÉRIFIABLE') || u.includes('NON VERIFIABLE')) return 'unverifiable';
  if (u.includes('CONFIRMÉ') || u.includes('CONFIRME'))
    return u.includes('À ') ? 'to_confirm' : 'confirmed';
  return 'to_confirm';
};
const itemVerdict = (v: string): LegacySearchItem['verdict'] => {
  const u = v.toUpperCase();
  if (u.includes('CORRIGER')) return 'to_correct';
  if (u.includes('NON VÉRIFIABLE')) return 'unverifiable';
  return 'confirmed';
};
const url = (s: string | undefined) => /(https?:\/\/\S+?)[)\s>]*$/.exec(s ?? '')?.[1] ?? null;

/** `revision.md` : faits (A, E-1) et recherches héritées (annexe, `run_at = 2026-11-27`). */
export function readRevision(md: string, file = 'revision.md'): FactsRead {
  const out: FactsRead = { facts: [], searches: [], questions: [], anomalies: [] };
  for (const [code, domain, value, v, src] of markdownTable(md, /^#+\s*A\b/)) {
    if (!code || !value) continue;
    out.facts.push({
      code: code.replace(/[^A-Za-z0-9-]/g, ''),
      domain: domain ?? 'general',
      statementFr: value,
      legalBasis: null,
      sourceUrl: url(src),
      verification: verdict(v ?? ''),
      importedFrom: `${file}#${code}`,
    });
  }
  let n = 0;
  for (const [domain, statement, basis, src] of markdownTable(md, /^#+\s*E-1\b/)) {
    if (!domain || !statement) continue;
    n += 1;
    out.facts.push({
      code: `E1-${String(n).padStart(2, '0')}`,
      domain,
      statementFr: statement,
      legalBasis: basis || null,
      sourceUrl: url(src),
      verification: 'confirmed',
      importedFrom: `${file}#E-1`,
    });
  }
  for (const line of markdownList(md, /^#+\s*Annexe/i)) {
    const u = url(line);
    if (!u) continue;
    out.searches.push({
      sourceDetail: 'web_search',
      queryText:
        line
          .replace(u, '')
          .replace(/[:\s–-]+$/, '')
          .trim() || u,
      runAt: '2026-11-27T12:00:00.000Z',
      endpointUrl: u,
      resultSummary: 'Source consultée par les réviseurs (import de la documentation antérieure)',
      items: [],
      importedFrom: `${file}#annexe`,
    });
  }
  if (!out.facts.length) out.anomalies.push({ section: 'A', code: 'section_empty' });
  return out;
}

/** `R1_exactitude.md` : recherches BDPP (B), corrections (C) et questions (D). */
export function readR1(md: string, file = 'R1_exactitude.md'): FactsRead {
  const out: FactsRead = { facts: [], searches: [], questions: [], anomalies: [] };
  const items: LegacySearchItem[] = [];
  for (const [code, product, status, date, v] of markdownTable(md, /^#+\s*B\b/)) {
    if (!code || !/^\d+$/.test(code)) {
      if (code) out.anomalies.push({ section: 'B', code: 'invalid_drug_code' });
      continue;
    }
    items.push({
      rank: items.length + 1,
      externalRef: code,
      title: product ?? '',
      facts: { ...(status ? { statut: status } : {}), ...(date ? { date } : {}) },
      verdict: itemVerdict(v ?? ''),
    });
  }
  if (items.length) {
    out.searches.push({
      sourceDetail: 'bdpp_api',
      queryText: `Vérification des codes BDPP (${items.length})`,
      runAt: '2026-11-28T12:00:00.000Z',
      endpointUrl: 'https://health-products.canada.ca/api/drug/drugproduct/',
      resultSummary: `${items.length} codes BDPP vérifiés par la revue d'exactitude`,
      items,
      importedFrom: `${file}#B`,
    });
  }
  for (const [code, correction] of markdownTable(md, /^#+\s*C\b/)) {
    if (!code || !correction) continue;
    out.facts.push({
      code: `R1-${code.replace(/[^A-Za-z0-9-]/g, '')}`,
      domain: 'correction',
      statementFr: correction,
      legalBasis: null,
      sourceUrl: null,
      verification: 'to_confirm',
      importedFrom: `${file}#${code}`,
    });
  }
  for (const line of markdownList(md, /^#+\s*D\b/)) {
    const m = /^(D-\d{1,2})\s*[:–-]\s*(.+)$/.exec(line);
    if (!m) {
      out.anomalies.push({ section: 'D', code: 'question_unparsed' });
      continue;
    }
    out.questions.push({
      code: `R1-${m[1]}`,
      question: m[2] as string,
      importedFrom: `${file}#${m[1]}`,
    });
  }
  return out;
}

/** Jalons bloqués par les questions (§5.4 : D-1, D-2 → D10 ; D-3 → D08 ; D-9 → D05). */
export const QUESTION_BLOCKS: Readonly<Record<string, string>> = {
  'R1-D-1': 'D10',
  'R1-D-2': 'D10',
  'R1-D-3': 'D08',
  'R1-D-9': 'D05',
};
