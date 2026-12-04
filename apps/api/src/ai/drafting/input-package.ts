/**
 * Paquet d'entrée d'une section (IA-01 §5.3 étape 2) : consignes versionnées de la section dans la
 * langue du rapport, passages numérotés `P1…Pn`, puis agrégats sans PII de l'instantané, et la
 * consigne de régénération éventuelle (donnée, jamais instruction système).
 *
 * Le paquet est **toujours** contrôlé par l'`OutboundGuard` avant l'appel ; ce module ne fait que
 * l'assembler et en tirer la trace conservée (identifiants et empreintes, jamais le texte).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import type { Locale } from '@biovigil/contracts';
import type {
  AiDraftInputRef,
  AiInputItem,
  AiInputPassage,
  AsrHcAiSectionId,
} from '@biovigil/contracts/ai';
import type { NamedAggregate } from './aggregates.js';
import type {
  CandidateDoc,
  CandidatePassage,
  DraftSinkAggregate,
  DraftSinkPassage,
} from './ports.js';

/** Type d'entrée du paquet selon le type de source. */
const INPUT_TYPE: Record<string, AiInputPassage['inputType'] | undefined> = {
  monograph: 'monograph_passage',
  pubmed_abstract: 'pubmed_abstract',
  pmc_oa_article: 'pmc_oa_passage',
  hc_public_notice: 'hc_public_notice',
};

/** Limites du schéma `aiInputPassageSchema`. */
const MAX_TEXT = 20_000;
const MAX_PATH = 10;
const MAX_PATH_ITEM = 200;

/** Empreinte SHA-256 hexadécimale. */
export function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** JSON canonique (clés triées) : empreinte stable d'un paquet. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Entrée de l'assemblage. */
export interface BuildPackageInput {
  reportId: string;
  section: AsrHcAiSectionId;
  language: Locale;
  promptVersion: string;
  instructions: string;
  regenerationHint?: string;
  passages: readonly CandidatePassage[];
  docs: ReadonlyMap<string, CandidateDoc>;
  aggregates: readonly NamedAggregate[];
  snapshotSha256: string;
}

/** Paquet assemblé et ses traces. */
export interface BuiltPackage {
  /** Paquet brut, à contrôler par l'`OutboundGuard`. */
  raw: {
    reportId: string;
    section: AsrHcAiSectionId;
    language: Locale;
    promptVersion: string;
    instructions: string;
    regenerationHint?: string;
    items: AiInputItem[];
  };
  /** Trace conservée : étiquettes, identifiants et empreintes. */
  refs: AiDraftInputRef[];
  /** Éléments à transmettre au `DraftSink`. */
  sinkPassages: DraftSinkPassage[];
  sinkAggregates: DraftSinkAggregate[];
  /** Empreinte du paquet canonique. */
  sha256: string;
}

/** Assemble le paquet d'une section. */
export function buildPackage(input: BuildPackageInput): BuiltPackage {
  const items: AiInputItem[] = [];
  const refs: AiDraftInputRef[] = [];
  const sinkPassages: DraftSinkPassage[] = [];
  const sinkAggregates: DraftSinkAggregate[] = [];
  let n = 0;
  for (const p of input.passages) {
    const doc = input.docs.get(p.documentId);
    const inputType = doc ? INPUT_TYPE[doc.type] : undefined;
    if (!inputType || p.text.length > MAX_TEXT || p.text.trim() === '') continue;
    n += 1;
    const label = `P${n}`;
    items.push({
      label,
      inputType,
      passageId: p.id as AiInputPassage['passageId'],
      sourceDocumentId: p.documentId as AiInputPassage['sourceDocumentId'],
      sectionPath: p.sectionPath.slice(0, MAX_PATH).map((s) => s.slice(0, MAX_PATH_ITEM)),
      pageStart: p.pageStart,
      pageEnd: p.pageEnd,
      text: p.text,
      sha256: p.sha256,
    });
    refs.push({
      label,
      kind: 'passage',
      passageId: p.id as AiDraftInputRef['passageId'],
      sourceDocumentId: p.documentId as AiDraftInputRef['sourceDocumentId'],
      sha256: p.sha256,
    });
    sinkPassages.push({
      label,
      passageId: p.id,
      sourceDocumentId: p.documentId,
      sha256: p.sha256,
      sectionPath: p.sectionPath,
      pageStart: p.pageStart,
      pageEnd: p.pageEnd,
    });
  }
  for (const a of input.aggregates) {
    n += 1;
    const label = `P${n}`;
    items.push({
      label,
      inputType: 'snapshot_aggregate',
      name: a.name,
      value: a.value,
      snapshotSha256: input.snapshotSha256,
    });
    refs.push({ label, kind: 'aggregate', aggregate: a.name, sha256: input.snapshotSha256 });
    sinkAggregates.push({
      label,
      name: a.name,
      value: a.value,
      snapshotSha256: input.snapshotSha256,
    });
  }
  const raw: BuiltPackage['raw'] = {
    reportId: input.reportId,
    section: input.section,
    language: input.language,
    promptVersion: input.promptVersion,
    instructions: input.instructions,
    ...(input.regenerationHint ? { regenerationHint: input.regenerationHint } : {}),
    items,
  };
  return { raw, refs, sinkPassages, sinkAggregates, sha256: sha256(canonicalJson(raw)) };
}
