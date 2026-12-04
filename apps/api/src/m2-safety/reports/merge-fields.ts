/**
 * Champs fusionnés et gabarits des rapports de M2 (lot M2-07 ; M2 §10) : `TPL-M2-ASR-CA`,
 * `TPL-M2-ASR-CA-ADDENDUM`, `TPL-M2-ASR-NTR`, `TPL-M2-IRSR-CA`, `TPL-M2-LINELIST` et
 * `TPL-M2-ASR-HC` (RSA au format Santé Canada de Biomed, IA-01 §2), en FR et en EN, versionnés dans
 * le dépôt documentaire (`packages/documents/templates/m2/asr/*.json`, TipTap).
 *
 * Les titres et paragraphes de `TPL-M2-ASR-HC` portent un identifiant de section stable
 * (`attrs.sectionId`, ex. `asr.6.5` ; `ASR_HC_SECTIONS` de `@biovigil/contracts/ai`) que le
 * pipeline IA cible. Les champs `narrative.asr.*` sont les emplacements du texte narratif (IA ou
 * auteur) ; tant qu'ils sont vides, la section porte la mention d'absence à justifier.
 *
 * Les nœuds `mergeField` sont résolus par M2 à la génération à partir du rapport, de son dernier
 * instantané de compilation et de la date de référence ; un champ de bloc (`attrs.block`) devient
 * un tableau. Une section sans donnée reçoit la mention « Aucune donnée pour la période ;
 * justification : … » avec le marqueur {@link JUSTIFY_MARKER} que l'auteur remplace (REQ-M2-007).
 * Aucun champ n'est une PII (M2 §5).
 *
 * Gabarits officiels de Santé Canada absents (P-14) : les gabarits sont des gabarits Biomed
 * versionnés marqués « à remplacer par le formulaire officiel ».
 *
 * @packageDocumentation
 */
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Locale } from '@biovigil/contracts';
import { fail } from '../common/platform.js';
import type { Tabulations } from '../compilation/tabulate.js';
import type {
  HcRequestRecord,
  ReferenceDateRecord,
  ReportRecord,
  SnapshotRecord,
} from '../store/model.js';

/** Codes des gabarits de rapport. */
export const M2_REPORT_TEMPLATES = [
  'TPL-M2-ASR-CA',
  'TPL-M2-ASR-CA-ADDENDUM',
  'TPL-M2-ASR-NTR',
  'TPL-M2-IRSR-CA',
  'TPL-M2-LINELIST',
  'TPL-M2-ASR-HC',
] as const;
/** Code d'un gabarit de rapport. */
export type M2ReportTemplateCode = (typeof M2_REPORT_TEMPLATES)[number];

/** Dossier de chaque gabarit de M2 (`packages/documents/templates/m2/<dossier>`). */
export const M2_TEMPLATE_FOLDERS: Readonly<Record<string, string>> = {
  ...Object.fromEntries(M2_REPORT_TEMPLATES.map((c) => [c, 'asr'])),
  'TPL-M2-SIGCHANGE': 'sigchange',
  'TPL-M2-FOREIGN': 'foreign',
  'TPL-M2-FOREIGN-FU': 'foreign',
  'TPL-M2-MINUTES': 'minutes',
  'TPL-M2-RMP-CSA': 'rmp',
  'TPL-M2-RMP-SUMMARY': 'rmp',
  'TPL-M2-RMP-NTR': 'rmp',
  'TPL-M2-CSO-TRMP': 'cso-trmp',
  'TPL-M2-HPRC': 'hprc',
  'TPL-M2-HPRC-DIST': 'hprc',
  'TPL-M2-INSPECTION-INDEX': 'inspection',
};

/** Marqueur d'une justification à fournir par l'auteur. */
export const JUSTIFY_MARKER = { fr: '[À JUSTIFIER]', en: '[TO BE JUSTIFIED]' } as const;

/** Nœud TipTap. */
export interface TiptapNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: TiptapNode[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
}

/** Gabarit chargé. */
export interface M2Template {
  code: string;
  version: string;
  language: Locale;
  officialFormPending: boolean;
  content: TiptapNode;
}

/** Dossier des gabarits de M2 dans le dépôt documentaire (`@biovigil/documents`). */
export function templatesDir(folder = 'asr'): string {
  const require = createRequire(import.meta.url);
  // `…/packages/documents/dist/merge/index.js` → `…/packages/documents/templates/m2/asr`.
  const entry = require.resolve('@biovigil/documents/merge');
  let dir = path.dirname(entry);
  for (let i = 0; i < 5; i++) {
    const candidate = path.join(dir, 'templates', 'm2', folder);
    if (existsSync(candidate)) return candidate;
    dir = path.dirname(dir);
  }
  throw new Error('gabarits M2 introuvables dans @biovigil/documents');
}

const cache = new Map<string, M2Template>();

/** Charge un gabarit (code et langue). */
export function loadTemplate(code: string, language: Locale): M2Template {
  const folder = M2_TEMPLATE_FOLDERS[code];
  if (!folder) fail('VALIDATION', 'template_unknown', { templateCode: code });
  const key = `${code}.${language}`;
  let t = cache.get(key);
  if (!t) {
    t = JSON.parse(
      readFileSync(path.join(templatesDir(folder), `${key}.json`), 'utf8'),
    ) as M2Template;
    cache.set(key, t);
  }
  return structuredClone(t);
}

/** Valeur d'un champ : texte, tableau (champ de bloc) ou absente. */
export type MergeValue = string | { table: string[][] } | null;

/** Données de résolution des champs. */
export interface MergeSources {
  report: ReportRecord;
  snapshot?: SnapshotRecord | undefined;
  referenceDate?: ReferenceDateRecord | undefined;
  hcRequest?: HcRequestRecord | undefined;
  /** DIN lisibles des présentations (référentiel), sinon identifiants. */
  dins?: string[];
  substanceName?: string;
  /** Date de signature de la version finale (note au réviseur). */
  signedAt?: string;
  /** Profil d'entreprise (M6) : en-tête et page de titre de `TPL-M2-ASR-HC`. */
  company?: { name?: string; address?: string; logoRef?: string };
  /** Profil du produit (référentiel) : page de titre et section 1 de `TPL-M2-ASR-HC`. */
  product?: {
    name?: string;
    strengths?: string;
    firstMarketDate?: string;
    authorizationDate?: string;
  };
}

const T = {
  fr: {
    none: 'Aucune donnée pour la période ; justification : ',
    sigChange: {
      pending: 'Conclusion à rendre avant la revue.',
      none: 'Aucun changement important.',
      significant_change: 'Changement important : avis transmis séparément, sans le RSA.',
    },
    yes: 'oui',
    no: 'non',
    signalHeader: ['Numéro', 'Titre', 'Statut'],
    tabHeader: ['SOC', 'PT', 'Grave', 'Attendu', 'Origine', 'Source', 'Intervalle', 'Cumul'],
    ssHeader: ['Situation', 'Intervalle', 'Cumul'],
    llHeader: ['Cas M1', 'Version', 'Jour 0', 'Pays', 'Sexe', 'Âge', 'Grave', 'Issue', 'PT'],
    unavailable: 'non disponible',
    patientYears: 'patients-années',
    intro: 'Rapport préparé par Biomed à partir des données gelées à la DLP.',
  },
  en: {
    none: 'No data for the period; rationale: ',
    sigChange: {
      pending: 'Conclusion to be given before review.',
      none: 'No significant change.',
      significant_change: 'Significant change: notice submitted separately, without the ASR.',
    },
    yes: 'yes',
    no: 'no',
    signalHeader: ['Number', 'Title', 'Status'],
    tabHeader: ['SOC', 'PT', 'Serious', 'Expected', 'Origin', 'Source', 'Interval', 'Cumulative'],
    ssHeader: ['Situation', 'Interval', 'Cumulative'],
    llHeader: ['M1 case', 'Version', 'Day 0', 'Country', 'Sex', 'Age', 'Serious', 'Outcome', 'PT'],
    unavailable: 'not available',
    patientYears: 'patient-years',
    intro: 'Report prepared by Biomed from data locked at the DLP.',
  },
} as const;

interface SignalLine {
  number: string;
  title: string;
  category: string;
  status: string;
}

interface ExposureLine {
  region: string;
  method: string;
  patientYears: string | null;
  unitsSold: string | null;
  patients: number | null;
  prescriptions: number | null;
  available: boolean;
  assumptions: string;
}

/** Résout tous les champs connus de M2 pour un rapport. */
export function resolveMergeValues(src: MergeSources, lang: Locale): Record<string, MergeValue> {
  const t = T[lang];
  const r = src.report;
  const s = src.snapshot;
  const tab = s?.tabulations as unknown as
    | (Tabulations & {
        exposure?: { datasets: ExposureLine[]; unavailableJustification: string | null };
      })
    | undefined;
  const signals = (s?.signalsSummary as unknown as SignalLine[] | undefined) ?? [];
  const sig = (cat: string): MergeValue => {
    const list = signals.filter((x) => x.category === cat);
    return list.length
      ? list.map((x) => `${x.number} — ${x.title} (${x.status})`).join(' ; ')
      : null;
  };
  const exposures = tab?.exposure?.datasets ?? [];
  const exposureText = exposures.length
    ? exposures
        .map((e) =>
          e.available
            ? `${e.region} : ${e.patientYears ?? e.patients ?? e.prescriptions ?? e.unitsSold} ${
                e.method === 'patient_years_from_ddd' ? t.patientYears : e.method
              }`
            : `${e.region} : ${t.unavailable}`,
        )
        .join(' ; ')
    : tab?.exposure?.unavailableJustification
      ? `${t.unavailable} — ${tab.exposure.unavailableJustification}`
      : null;
  const lit = s?.literatureSummary as
    | {
        available: boolean;
        reason?: string;
        findings?: { citation: string }[];
        coverageOk?: boolean;
      }
    | undefined;
  const litText = !lit
    ? null
    : lit.available
      ? (lit.findings ?? []).map((f) => f.citation).join(' ; ') || null
      : `${t.unavailable} (${lit.reason ?? ''})`;
  const fa = s?.foreignActionsSummary as
    | { foreignActions: { number: string }[]; significantChangeNotices: { number: string }[] }
    | undefined;
  const faList = fa
    ? [...fa.foreignActions, ...fa.significantChangeNotices].map((x) => x.number)
    : [];
  const rmps = (s?.rmpSummary as { number: string; concerns: { term: string }[] }[] | null) ?? [];
  const concerns = rmps.flatMap((p) => p.concerns.map((c) => `${p.number} : ${c.term}`));
  const canadian = tab?.totals.interval.canadian;
  const caExposure = exposures.filter((e) => e.region === 'CA');
  return {
    'substance.inn': src.substanceName ?? r.substanceId,
    'presentations.dins': (src.dins ?? r.presentationIds).join(', '),
    'report.number': r.number,
    'report.period': `${r.periodStart} → ${r.periodEnd}`,
    'report.period_start': r.periodStart,
    'report.dlp': r.periodEnd,
    'report.introduction': t.intro,
    'report.sig_change_conclusion': t.sigChange[r.sigChangeConclusion],
    'report.signed_at': src.signedAt ?? null,
    'report.foreign_reviews_status': r.foreignReviewAttachmentIds.length
      ? String(r.foreignReviewAttachmentIds.length)
      : null,
    'refdate.ibd': src.referenceDate?.ibd ?? null,
    'meddra.version': s?.meddraVersion ?? null,
    'snapshot.sha256': s?.sha256 ?? null,
    'snapshot.as_of': (s?.m1Query as { asOf?: string } | undefined)?.asOf ?? null,
    'snapshot.interval_case_count': s ? String(s.intervalCaseCount) : null,
    'snapshot.cumulative_case_count': s ? String(s.cumulativeCaseCount) : null,
    'snapshot.tabulations': tab?.rows.length
      ? {
          table: [
            [...t.tabHeader],
            ...tab.rows.map((x) => [
              String(x.socCode),
              String(x.ptCode),
              x.serious ? t.yes : t.no,
              x.expectedness,
              x.origin,
              x.sourceType,
              String(x.interval),
              String(x.cumulative),
            ]),
          ],
        }
      : null,
    'snapshot.special_situations':
      s && Object.keys(s.specialSituations as object).length
        ? {
            table: [
              [...t.ssHeader],
              ...Object.entries(
                s.specialSituations as Record<string, { interval: number; cumulative: number }>,
              ).map(([k, v]) => [k, String(v.interval), String(v.cumulative)]),
            ],
          }
        : null,
    'snapshot.line_listing': tab?.lineListing.length
      ? {
          table: [
            [...t.llHeader],
            ...tab.lineListing.map((c) => [
              c.caseId,
              String(c.versionNo),
              c.day0,
              c.country ?? '',
              c.sex,
              c.ageGroup ?? '',
              c.serious ? t.yes : t.no,
              c.outcome,
              c.ptCodes.join(' '),
            ]),
          ],
        }
      : null,
    'exposure.summary': exposureText,
    'exposure.method': exposures.length ? exposures.map((e) => e.assumptions).join(' ; ') : null,
    'literature.summary': litText,
    'signals.new': sig('new'),
    'signals.ongoing': sig('ongoing'),
    'signals.closed': sig('closed'),
    'foreign_actions.summary': faList.length ? faList.join(' ; ') : null,
    'rmp.concerns': concerns.length ? concerns.join(' ; ') : null,
    'canada.case_count': canadian === undefined ? null : String(canadian),
    'canada.exposure': caExposure.length
      ? caExposure
          .map((e) => (e.available ? (e.patientYears ?? e.unitsSold) : t.unavailable))
          .join(' ; ')
      : null,
    'canada.marketing_status': null,
    'canada.requested_analyses': src.hcRequest?.scope ?? null,
    'canada.divergent_actions': null,
    'hc_request.reference': src.hcRequest
      ? `${src.hcRequest.number} (${src.hcRequest.legalBasis})`
      : null,
    'hc_request.search_strategy': src.hcRequest?.scope ?? null,
    // TPL-M2-ASR-HC (IA-01 §2) : en-tête et page de titre.
    'company.name': src.company?.name ?? null,
    'company.address': src.company?.address ?? null,
    'company.logo': src.company?.logoRef ?? null,
    'product.name': src.product?.name ?? src.substanceName ?? r.substanceId,
    'product.strengths': src.product?.strengths ?? null,
    'product.first_market_date': src.product?.firstMarketDate ?? null,
    'product.authorization_date': src.product?.authorizationDate ?? null,
  };
}

function tableNode(rows: string[][]): TiptapNode {
  return {
    type: 'table',
    content: rows.map((row, i) => ({
      type: 'tableRow',
      content: row.map((cell) => ({
        type: i === 0 ? 'tableHeader' : 'tableCell',
        content: [{ type: 'paragraph', content: cell ? [{ type: 'text', text: cell }] : [] }],
      })),
    })),
  };
}

/** Remplit un gabarit : champs résolus, tableaux, mentions d'absence à justifier. */
export function fillTemplate(
  template: M2Template,
  values: Record<string, MergeValue>,
): { content: TiptapNode; unresolved: string[] } {
  const lang = template.language;
  const absent = `${T[lang].none}${JUSTIFY_MARKER[lang]}`;
  const unresolved = new Set<string>();
  const visit = (node: TiptapNode): TiptapNode[] => {
    if (node.type === 'mergeField') {
      const key = String(node.attrs?.['key'] ?? '');
      const v = values[key] ?? null;
      const fallback = node.attrs?.['fallback'];
      if (v === null) {
        unresolved.add(key);
        // Repli déclaré par le gabarit (ex. signature en attente, logo absent) : aucune mention
        // d'absence à justifier.
        if (typeof fallback === 'string') return fallback ? [{ type: 'text', text: fallback }] : [];
        return [{ type: 'text', text: absent }];
      }
      return [{ type: 'text', text: typeof v === 'string' ? v : '' }];
    }
    // Paragraphe qui ne porte qu'un champ de bloc : remplacé par un tableau.
    const only = node.content?.length === 1 ? node.content[0] : undefined;
    if (node.type === 'paragraph' && only?.type === 'mergeField' && only.attrs?.['block']) {
      const v = values[String(only.attrs['key'])] ?? null;
      if (v && typeof v !== 'string') return [tableNode(v.table)];
      unresolved.add(String(only.attrs['key']));
      return [{ type: 'paragraph', content: [{ type: 'text', text: absent }] }];
    }
    if (!node.content) return [node];
    return [{ ...node, content: node.content.flatMap(visit) }];
  };
  const [content] = visit(template.content);
  return { content: content ?? { type: 'doc', content: [] }, unresolved: [...unresolved].sort() };
}

/** Vrai si un contenu porte encore une justification à fournir. */
export function hasPendingJustification(content: unknown): boolean {
  const s = JSON.stringify(content ?? null);
  return s.includes(JUSTIFY_MARKER.fr) || s.includes(JUSTIFY_MARKER.en);
}
