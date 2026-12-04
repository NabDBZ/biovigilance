/**
 * Sélection des passages d'une section (IA-01 §5.3 étape 1) : **règles d'abord** (configuration
 * `DRAFTING_CONFIG.sections`), recherche plein texte ensuite, en complément. Déterministe : même
 * configuration, mêmes sources, même résultat (ordre des règles, puis des sources, puis des
 * passages).
 *
 * Un passage où le détecteur de PII de `@biovigil/ai` trouve un renseignement personnel n'est
 * **pas** retenu (il serait refusé par la garde sortante) ; il est compté dans `excludedForPii`.
 *
 * @packageDocumentation
 */
import { detectPiiKinds } from '@biovigil/ai';
import type { AsrHcAiSectionId } from '@biovigil/contracts/ai';
import type {
  ArticleCategoryDef,
  DraftingConfig,
  SectionSelectionDef,
  SelectionRule,
} from './config/drafting.config.js';
import type {
  AiDraftSourceRepository,
  CandidateDoc,
  CandidatePassage,
  DraftReport,
} from './ports.js';

/** Contexte de sélection d'un rapport (calculé une fois par exécution). */
export interface SelectionPool {
  report: DraftReport;
  substanceNames: string[];
  docs: CandidateDoc[];
  passagesByDoc: Map<string, CandidatePassage[]>;
  /** Rubriques de chaque article (classement par mots-clés de la configuration). */
  categoriesByDoc: Map<string, Set<string>>;
}

/** Résultat de la sélection d'une section. */
export interface SectionSelection {
  passages: CandidatePassage[];
  /** Passages retenus par les règles / par la recherche plein texte. */
  fromRules: number;
  fromSearch: number;
  /** Passages écartés car ils contiennent une PII présumée. */
  excludedForPii: number;
  /** Passages écartés par les plafonds (nombre, taille). */
  truncated: number;
}

const ARTICLE_TYPES = new Set(['pubmed_abstract', 'pmc_oa_article']);
const re = (p: string) => new RegExp(p, 'iu');

/** Rubriques d'un article d'après son titre et ses passages. */
export function classifyArticle(
  title: string,
  passages: readonly CandidatePassage[],
  categories: Readonly<Record<string, ArticleCategoryDef>>,
): Set<string> {
  const text = [title, ...passages.map((p) => p.text)].join('\n');
  const out = new Set<string>();
  for (const [name, def] of Object.entries(categories)) {
    if (def.patterns.some((p) => re(p).test(text))) out.add(name);
  }
  return out;
}

/** Construit le contexte de sélection d'un rapport. */
export async function buildPool(
  repo: AiDraftSourceRepository,
  report: DraftReport,
  substanceNames: string[],
  config: DraftingConfig,
  exclude: ReadonlySet<string>,
): Promise<SelectionPool> {
  const docs = (await repo.candidates(report)).filter((d) => !exclude.has(d.id));
  const passages = await repo.passages(docs.map((d) => d.id));
  const passagesByDoc = new Map<string, CandidatePassage[]>();
  for (const p of passages) {
    const list = passagesByDoc.get(p.documentId) ?? [];
    list.push(p);
    passagesByDoc.set(p.documentId, list);
  }
  for (const list of passagesByDoc.values()) list.sort((a, b) => a.ordinal - b.ordinal);
  const categoriesByDoc = new Map<string, Set<string>>();
  for (const d of docs) {
    if (!ARTICLE_TYPES.has(d.type)) continue;
    categoriesByDoc.set(
      d.id,
      classifyArticle(d.title, passagesByDoc.get(d.id) ?? [], config.articleCategories),
    );
  }
  return { report, substanceNames, docs, passagesByDoc, categoriesByDoc };
}

function mentionsSubstance(pool: SelectionPool, doc: CandidateDoc): boolean {
  const names = pool.substanceNames.map((n) => n.trim().toLowerCase()).filter(Boolean);
  if (names.length === 0) return false;
  const text = [doc.title, ...(pool.passagesByDoc.get(doc.id) ?? []).map((p) => p.text)]
    .join('\n')
    .toLowerCase();
  return names.some((n) => text.includes(n));
}

/** Passages retenus par une règle, dans l'ordre des sources puis des passages. */
export function applyRule(
  rule: SelectionRule,
  pool: SelectionPool,
  config: Pick<DraftingConfig, 'noticesRequireSubstanceMention'>,
): CandidatePassage[] {
  const out: CandidatePassage[] = [];
  for (const doc of pool.docs) {
    const passages = pool.passagesByDoc.get(doc.id) ?? [];
    switch (rule.from) {
      case 'monograph': {
        if (doc.type !== 'monograph') break;
        const patterns = rule.sectionPath.map(re);
        out.push(
          ...passages.filter((p) => p.sectionPath.some((s) => patterns.some((r) => r.test(s)))),
        );
        break;
      }
      case 'article': {
        if (!ARTICLE_TYPES.has(doc.type)) break;
        const cats = pool.categoriesByDoc.get(doc.id) ?? new Set<string>();
        if (rule.categories.includes('*') || rule.categories.some((c) => cats.has(c))) {
          out.push(...passages);
        }
        break;
      }
      case 'notice': {
        if (doc.type !== 'hc_public_notice') break;
        const { periodStart, periodEnd } = pool.report;
        // Date inconnue : période non vérifiable, avis non retenu (valeur prudente).
        if (!doc.publishedOn || doc.publishedOn < periodStart || doc.publishedOn > periodEnd) break;
        if (config.noticesRequireSubstanceMention && !mentionsSubstance(pool, doc)) break;
        out.push(...passages);
        break;
      }
    }
  }
  return out;
}

const hasPii = (p: CandidatePassage) =>
  detectPiiKinds(p.text).length > 0 || p.sectionPath.some((s) => detectPiiKinds(s).length > 0);

/** Sélectionne les passages d'une section. */
export async function selectPassages(
  section: AsrHcAiSectionId,
  pool: SelectionPool,
  repo: Pick<AiDraftSourceRepository, 'search'>,
  config: DraftingConfig,
): Promise<SectionSelection> {
  const def: SectionSelectionDef = config.sections[section];
  const seen = new Set<string>();
  const chosen: CandidatePassage[] = [];
  let excludedForPii = 0;
  const take = (p: CandidatePassage): boolean => {
    if (seen.has(p.id)) return false;
    seen.add(p.id);
    if (hasPii(p)) {
      excludedForPii += 1;
      return false;
    }
    chosen.push(p);
    return true;
  };
  let fromRules = 0;
  for (const rule of def.rules) {
    for (const p of applyRule(rule, pool, config)) if (take(p)) fromRules += 1;
  }
  let fromSearch = 0;
  if (def.fts && def.fts.limit > 0) {
    const types = new Set<string>(def.fts.sourceTypes);
    const docIds = pool.docs.filter((d) => types.has(d.type)).map((d) => d.id);
    if (docIds.length > 0) {
      const byId = new Map([...pool.passagesByDoc.values()].flat().map((p) => [p.id, p] as const));
      let added = 0;
      for (const id of await repo.search(docIds, def.fts.query, def.fts.limit + seen.size)) {
        if (added >= def.fts.limit) break;
        const p = byId.get(id);
        if (p && take(p)) {
          added += 1;
          fromSearch += 1;
        }
      }
    }
  }
  // Plafonds : nombre de passages, puis taille cumulée (les règles passent en premier).
  const kept: CandidatePassage[] = [];
  let chars = 0;
  for (const p of chosen) {
    if (kept.length >= def.maxPassages || chars + p.text.length > config.maxPackageChars) continue;
    kept.push(p);
    chars += p.text.length;
  }
  return {
    passages: kept,
    fromRules,
    fromSearch,
    excludedForPii,
    truncated: chosen.length - kept.length,
  };
}
