/**
 * Ports du pipeline de génération (IA-01 lot L4) : lecture du rapport et de l'instantané (M2),
 * sources candidates et passages (tables IA de L3, enrichies des dates de publication M5 et du
 * rattachement des articles M3), recherche plein texte, et **sortie vers le document**
 * (`DraftSink`, implémentée par le lot L5).
 *
 * @packageDocumentation
 */
import type { JsonValue, Locale, RequestContext } from '@biovigil/contracts';
import type {
  AiInputItem,
  AiSectionOutput,
  AiSourceType,
  AsrHcAiSectionId,
} from '@biovigil/contracts/ai';

// ───────────────────────────── Rapport (M2) ─────────────────────────────

/** Rapport, réduit aux champs lus. */
export interface DraftReport {
  id: string;
  number: string;
  format: string;
  status: string;
  language: Locale;
  substanceId: string;
  /** `AAAA-MM-JJ` */
  periodStart: string;
  /** `AAAA-MM-JJ` (DLP) */
  periodEnd: string;
  /** Version de la monographie en vigueur (RSI) ; `null` si non renseignée. */
  rsiDocumentVersionId: string | null;
}

/** Instantané de compilation, réduit aux champs agrégés (jamais le line listing ni les cas). */
export interface DraftSnapshot {
  id: string;
  sha256: string;
  intervalCaseCount: number;
  cumulativeCaseCount: number;
  tabulations: JsonValue;
  specialSituations: JsonValue;
  literatureSummary: JsonValue;
  signalsSummary: JsonValue;
  meddraVersion: string;
}

/** Lecture du rapport et de son instantané. */
export interface AiReportReader {
  getReport(id: string): Promise<DraftReport | null>;
  /** Dernier instantané non supprimé du rapport. */
  latestSnapshot(reportId: string): Promise<DraftSnapshot | null>;
  getSnapshot(id: string): Promise<DraftSnapshot | null>;
  /** DCI de la substance (FR, EN), pour filtrer les avis publics. */
  substanceNames(substanceId: string): Promise<string[]>;
}

// ───────────────────────────── Sources ─────────────────────────────

/** Source candidate d'un rapport. */
export interface CandidateDoc {
  id: string;
  type: AiSourceType;
  title: string;
  language: string;
  /** Date de publication (`AAAA-MM-JJ`) pour un avis ; `null` si inconnue. */
  publishedOn: string | null;
}

/** Passage d'une source candidate. */
export interface CandidatePassage {
  id: string;
  documentId: string;
  ordinal: number;
  sectionPath: string[];
  pageStart: number;
  pageEnd: number;
  text: string;
  sha256: string;
}

/** Sources et passages enregistrés (lot L3). */
export interface AiDraftSourceRepository {
  /**
   * Sources candidates d'un rapport : monographie de sa RSI, résumés et articles retenus par M3
   * pour la substance et la période, avis publics de Santé Canada (avec leur date).
   */
  candidates(report: DraftReport): Promise<CandidateDoc[]>;
  /** Passages des sources, par source puis ordinal. */
  passages(documentIds: readonly string[]): Promise<CandidatePassage[]>;
  /**
   * Recherche plein texte (configurations `biovigil_fr` / `biovigil_en` selon la langue de la
   * source) restreinte aux sources données ; identifiants de passage, du plus pertinent au moins.
   */
  search(
    documentIds: readonly string[],
    query: { en: string; fr: string },
    limit: number,
  ): Promise<string[]>;
}

// ───────────────────────────── Sortie vers le document (lot L5) ─────────────────────────────

/** Élément cité, tel que le document doit le référencer (marque `citation`). */
export interface DraftSinkPassage {
  label: string;
  passageId: string;
  sourceDocumentId: string;
  sha256: string;
  sectionPath: string[];
  pageStart: number;
  pageEnd: number;
}

/** Agrégat cité. */
export interface DraftSinkAggregate {
  label: string;
  name: string;
  value: string | number;
  snapshotSha256: string;
}

/** Entrée du `DraftSink`. */
export interface DraftSinkInput {
  runId: string;
  reportId: string;
  sectionId: AsrHcAiSectionId;
  language: Locale;
  /** Sortie **validée** par le vérificateur (phrases rejetées retirées). */
  output: AiSectionOutput;
  /** Éléments du paquet, par étiquette `P<n>` citée dans `output`. */
  passages: DraftSinkPassage[];
  aggregates: DraftSinkAggregate[];
  /**
   * Éléments du paquet tels que contrôlés par la garde sortante (`P1…Pn`, texte compris) :
   * paramètre `passages` de `applyAiDraft` (L5). Jamais persistés par le pipeline.
   */
  items: AiInputItem[];
  /** Demandeur de l'exécution : initiateur des écritures faites par le compte de service. */
  requestedBy: string;
  /** Vrai pour une régénération : les suggestions IA non traitées de la section sont remplacées. */
  regeneration: boolean;
}

/**
 * Sortie vers le document TipTap du rapport : le lot **L5** injecte chaque phrase en suggestion
 * d'insertion (« Assistant IA ») avec une marque `citation`. Le pipeline n'appelle le port que pour
 * une section `generated`, après la validation et l'enregistrement de la section.
 */
export interface DraftSink {
  apply(ctx: RequestContext, input: DraftSinkInput): Promise<DraftSinkResult>;
}

/** Résultat d'une injection (compteurs et identifiants seulement, audités par le pipeline). */
export interface DraftSinkResult {
  applied: boolean;
  documentVersionId?: string;
  revision?: number;
  insertedSuggestions?: number;
  removedSuggestions?: number;
  citations?: number;
  bibliographyEntries?: number;
}

/** Implémentation neutre (tests unitaires, API sans dépôt documentaire) : n'écrit rien. */
export class NoopDraftSink implements DraftSink {
  apply(_ctx: RequestContext, _input: DraftSinkInput): Promise<DraftSinkResult> {
    return Promise.resolve({ applied: false });
  }
}
