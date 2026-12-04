/**
 * Configuration du pipeline de génération (IA-01 §5.3, lot L4) : **règles de correspondance
 * section → sources**, recherche plein texte complémentaire, agrégats fournis par section,
 * classement des articles par rubrique, plafonds.
 *
 * **Aucune règle dans la logique** : `selection.ts` ne lit que cet objet (validé par
 * `draftingConfigSchema` au démarrage). Pour changer ce que l'assistant lit pour une section,
 * modifier ce fichier et ses tests, jamais le code.
 *
 * Motifs : expressions régulières insensibles à la casse (drapeaux `iu`). Un motif de chemin de
 * section est testé sur **chaque** élément du chemin d'un passage de monographie (ex.
 * `["PART I", "WARNINGS AND PRECAUTIONS", "Special Populations"]`) ; le préfixe numérique du
 * format numéroté (`7.1.1 `) est admis par `NUM`.
 *
 * Écart (QO-IA-10, valeur prudente) : M3 ne classe pas encore les articles par rubrique du RSA
 * (populations particulières, grossesse…). Le classement est fait ici par mots-clés sur le titre et
 * le résumé enregistrés (règles déterministes, FR et EN) ; il sera remplacé par le classement de
 * M3 dès qu'il existera (demande de contrat `2026-12-04-ia-l4-pipeline`).
 *
 * @packageDocumentation
 */
import type { AsrHcAiSectionId } from '@biovigil/contracts/ai';

/** Préfixe numérique facultatif d'un titre de monographie au format numéroté. */
const NUM = String.raw`^(?:\d+(?:\.\d+)*\.?\s+)?`;
const h = (...titles: string[]) => titles.map((t) => `${NUM}(?:${t})\\b`);

/** Règle de sélection d'une section. */
export type SelectionRule =
  /** Passages de la monographie en vigueur (RSI du rapport) dont le chemin de section correspond. */
  | { from: 'monograph'; sectionPath: string[] }
  /** Tous les passages des articles classés dans l'une des rubriques (`*` = tout article retenu). */
  | { from: 'article'; categories: string[] }
  /** Tous les passages des avis publics de Santé Canada publiés pendant la période du rapport. */
  | { from: 'notice'; withinReportPeriod: true };

/** Recherche plein texte complémentaire (configurations `biovigil_fr` / `biovigil_en`). */
export interface FtsDef {
  /** Requête `websearch_to_tsquery` par langue de la source. */
  query: { en: string; fr: string };
  /** Types de source interrogés. */
  sourceTypes: ('monograph' | 'pubmed_abstract' | 'pmc_oa_article' | 'hc_public_notice')[];
  /** Nombre maximal de passages ajoutés par la recherche. */
  limit: number;
}

/** Sélection d'une section. */
export interface SectionSelectionDef {
  /** Règles, dans l'ordre de priorité (avant la recherche plein texte). */
  rules: SelectionRule[];
  fts?: FtsDef;
  /** Préfixes des noms d'agrégats fournis (voir `aggregates.ts`). */
  aggregates: string[];
  /** Nombre maximal de passages envoyés. */
  maxPassages: number;
}

/** Rubrique d'article : motifs cherchés dans le titre et le résumé. */
export interface ArticleCategoryDef {
  patterns: string[];
}

/** Configuration complète. */
export interface DraftingConfig {
  sections: Record<AsrHcAiSectionId, SectionSelectionDef>;
  articleCategories: Record<string, ArticleCategoryDef>;
  /** Taille maximale cumulée du texte des passages d'une section (caractères). */
  maxPackageChars: number;
  /** Plafond de jetons de sortie d'un appel (borné par le reste du plafond par rapport). */
  maxOutputTokens: number;
  /** Un avis public n'est retenu que s'il nomme la substance du rapport (DCI FR ou EN). */
  noticesRequireSubstanceMention: boolean;
  /** Exécutions traitées par passage du travailleur. */
  maxRunsPerProcess: number;
}

const REPORT = 'report.';
const SS = 'special_situations.';

/** Configuration par défaut. */
export const DRAFTING_CONFIG: DraftingConfig = {
  sections: {
    'asr.1': {
      rules: [
        {
          from: 'monograph',
          sectionPath: h(
            'INDICATIONS(?: AND CLINICAL USE)?',
            'INDICATIONS(?: ET UTILISATION CLINIQUE)?',
            'ACTION AND CLINICAL PHARMACOLOGY',
            "MODE D['’]ACTION ET PHARMACOLOGIE CLINIQUE",
            'CLINICAL PHARMACOLOGY',
            'PHARMACOLOGIE CLINIQUE',
            'Mechanism of Action',
            "Mode d['’]action",
            'SUMMARY PRODUCT INFORMATION',
            'RENSEIGNEMENTS SOMMAIRES SUR LE PRODUIT',
          ),
        },
      ],
      aggregates: [REPORT],
      maxPassages: 12,
    },
    'asr.2': {
      rules: [{ from: 'notice', withinReportPeriod: true }],
      aggregates: [REPORT],
      maxPassages: 20,
    },
    'asr.3': {
      // Modifications de la monographie : le comparatif des versions RSI (M1, `documents/diff`)
      // n'est pas encore une source ; seules les modifications récentes déclarées sont lues.
      rules: [
        {
          from: 'monograph',
          sectionPath: h(
            'RECENT MAJOR LABEL CHANGES',
            'MODIFICATIONS IMPORTANTES APPORTÉES RÉCEMMENT À LA MONOGRAPHIE',
          ),
        },
      ],
      aggregates: [REPORT],
      maxPassages: 8,
    },
    'asr.6.1': {
      rules: [{ from: 'article', categories: ['lack_of_efficacy'] }],
      fts: {
        query: {
          en: '"lack of efficacy" OR ineffective OR "treatment failure"',
          fr: '"manque d\'efficacité" OR inefficace OR "échec thérapeutique"',
        },
        sourceTypes: ['pubmed_abstract', 'pmc_oa_article'],
        limit: 5,
      },
      aggregates: [REPORT, `${SS}lack_of_efficacy.`],
      maxPassages: 20,
    },
    'asr.6.2': {
      rules: [
        { from: 'article', categories: ['interactions'] },
        {
          from: 'monograph',
          sectionPath: h('DRUG INTERACTIONS', 'INTERACTIONS MÉDICAMENTEUSES'),
        },
      ],
      fts: {
        query: { en: 'interaction OR coadministration', fr: 'interaction OR coadministration' },
        sourceTypes: ['pubmed_abstract', 'pmc_oa_article'],
        limit: 5,
      },
      aggregates: [REPORT],
      maxPassages: 20,
    },
    'asr.6.3': {
      rules: [
        { from: 'article', categories: ['overdose'] },
        { from: 'monograph', sectionPath: h('OVERDOSAGE', 'SURDOSAGE') },
      ],
      fts: {
        query: {
          en: 'overdose OR overdosage OR poisoning',
          fr: 'surdose OR surdosage OR intoxication',
        },
        sourceTypes: ['pubmed_abstract', 'pmc_oa_article'],
        limit: 5,
      },
      aggregates: [REPORT, `${SS}overdose.`],
      maxPassages: 20,
    },
    'asr.6.4': {
      rules: [{ from: 'article', categories: ['abuse_misuse'] }],
      fts: {
        query: {
          en: 'abuse OR misuse OR "off-label" OR "medication error"',
          fr: 'abus OR mésusage OR "hors indication" OR "erreur de médication"',
        },
        sourceTypes: ['pubmed_abstract', 'pmc_oa_article'],
        limit: 5,
      },
      aggregates: [
        REPORT,
        `${SS}abuse.`,
        `${SS}misuse.`,
        `${SS}off_label.`,
        `${SS}medication_error.`,
        `${SS}dependence.`,
        `${SS}withdrawal.`,
        `${SS}diversion.`,
      ],
      maxPassages: 20,
    },
    'asr.6.5': {
      rules: [
        { from: 'article', categories: ['special_populations'] },
        {
          from: 'monograph',
          sectionPath: h(
            'Special Populations(?: and Conditions)?',
            'Populations particulières',
            'Pediatrics',
            'Geriatrics',
            'Enfants',
            'Personnes âgées',
          ),
        },
      ],
      fts: {
        query: {
          en: 'pediatric OR paediatric OR elderly OR geriatric OR "renal impairment" OR "hepatic impairment"',
          fr: 'pédiatrique OR "personnes âgées" OR gériatrique OR "insuffisance rénale" OR "insuffisance hépatique"',
        },
        sourceTypes: ['pubmed_abstract', 'pmc_oa_article'],
        limit: 5,
      },
      aggregates: [REPORT],
      maxPassages: 20,
    },
    'asr.6.6': {
      rules: [
        { from: 'article', categories: ['pregnancy_lactation'] },
        {
          from: 'monograph',
          sectionPath: h(
            'Pregnant Women',
            'Nursing Women',
            'Breast-feeding',
            'Femmes enceintes',
            'Allaitement',
          ),
        },
      ],
      fts: {
        query: {
          en: 'pregnancy OR pregnant OR lactation OR breastfeeding',
          fr: 'grossesse OR enceinte OR allaitement OR lactation',
        },
        sourceTypes: ['pubmed_abstract', 'pmc_oa_article'],
        limit: 5,
      },
      aggregates: [
        REPORT,
        `${SS}pregnancy_exposure.`,
        `${SS}breastfeeding_exposure.`,
        `${SS}paternal_exposure.`,
      ],
      maxPassages: 20,
    },
    'asr.6.7': {
      rules: [{ from: 'article', categories: ['long_term_use'] }],
      fts: {
        query: {
          en: '"long-term" OR "long term" OR chronic',
          fr: '"long terme" OR "au long cours" OR chronique',
        },
        sourceTypes: ['pubmed_abstract', 'pmc_oa_article'],
        limit: 5,
      },
      aggregates: [REPORT],
      maxPassages: 20,
    },
    'asr.7': {
      rules: [
        {
          from: 'monograph',
          sectionPath: h(
            'Post-Market Adverse Drug Reactions',
            'Effets indésirables observés après la mise en marché',
          ),
        },
      ],
      aggregates: [REPORT, 'cases.', 'totals.'],
      maxPassages: 6,
    },
    'asr.8': {
      rules: [
        { from: 'article', categories: ['*'] },
        {
          from: 'monograph',
          sectionPath: h(
            'WARNINGS AND PRECAUTIONS',
            'MISES EN GARDE ET PRÉCAUTIONS',
            'ADVERSE REACTIONS',
            'EFFETS INDÉSIRABLES',
          ),
        },
      ],
      aggregates: [REPORT, 'cases.', 'totals.', 'signals.', SS, 'literature.'],
      maxPassages: 30,
    },
    'asr.9': {
      rules: [
        {
          from: 'monograph',
          sectionPath: h(
            'INDICATIONS(?: AND CLINICAL USE)?',
            'INDICATIONS(?: ET UTILISATION CLINIQUE)?',
          ),
        },
      ],
      aggregates: [REPORT, 'cases.', 'totals.', 'signals.'],
      maxPassages: 6,
    },
  },
  articleCategories: {
    lack_of_efficacy: {
      patterns: [
        String.raw`lack of (?:efficacy|effect)`,
        String.raw`\bineffective`,
        String.raw`treatment failure`,
        String.raw`manque d['’]efficacité`,
        String.raw`\binefficac`,
        String.raw`échec (?:thérapeutique|du traitement)`,
      ],
    },
    interactions: {
      patterns: [
        String.raw`\binteract`,
        String.raw`co-?administ`,
        String.raw`\bCYP\d`,
        String.raw`\binhibit(?:or|eur)s?\b`,
      ],
    },
    overdose: {
      patterns: [
        String.raw`\boverdos`,
        String.raw`\bsurdos`,
        String.raw`\bpoisoning`,
        String.raw`\bintoxication`,
      ],
    },
    abuse_misuse: {
      patterns: [
        String.raw`\babuse\b`,
        String.raw`\bmisuse\b`,
        String.raw`off-label`,
        String.raw`medication error`,
        String.raw`\babus\b`,
        String.raw`mésusage`,
        String.raw`hors (?:indication|AMM)`,
        String.raw`erreur(?:s)? de médication`,
      ],
    },
    special_populations: {
      patterns: [
        String.raw`\bp(?:a)?ediatric`,
        String.raw`\bchildren\b`,
        String.raw`\belderly\b`,
        String.raw`\bgeriatric`,
        String.raw`(?:renal|hepatic) impairment`,
        String.raw`pédiatri`,
        String.raw`\benfants?\b`,
        String.raw`personnes? âgées?`,
        String.raw`gériatri`,
        String.raw`insuffisance (?:rénale|hépatique)`,
      ],
    },
    pregnancy_lactation: {
      patterns: [
        String.raw`\bpregnan`,
        String.raw`\blactation`,
        String.raw`breast-?feeding`,
        String.raw`\bgrossesse`,
        String.raw`\benceinte`,
        String.raw`\ballaitement`,
      ],
    },
    long_term_use: {
      patterns: [
        String.raw`long[- ]term`,
        String.raw`\bchronic (?:use|treatment|therapy)`,
        String.raw`long terme`,
        String.raw`au long cours`,
      ],
    },
  },
  maxPackageChars: 60_000,
  maxOutputTokens: 4_000,
  noticesRequireSubstanceMention: true,
  maxRunsPerProcess: 1,
};
