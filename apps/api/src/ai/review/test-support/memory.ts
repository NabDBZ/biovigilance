/**
 * Doublures des tests de la relecture (IA-01 L7) : dépôt en mémoire (ajout seulement), brouillon
 * en mémoire (gabarit `TPL-M2-ASR-HC`, révision optimiste), acceptation des suggestions comme
 * dans l'éditeur, et banc complet « pipeline L4 + injection L5 + relecture » avec le
 * `FakeProvider` (aucun appel réel). Données 100 % synthétiques (produit fictif « Velquorastat »).
 *
 * @packageDocumentation
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { FakeProvider, OutboundGuard } from '@biovigil/ai';
import {
  BiovigilError,
  type JsonValue,
  type RequestContext,
  type TransferGuard,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import * as ai from '@biovigil/contracts/ai';
import type { BibliographicSource } from '@biovigil/documents/editor/ai-draft';
import { createStructuredLogger } from '@biovigil/security';
import { DRAFTING_CONFIG } from '../../drafting/config/drafting.config.js';
import { DocumentDraftSink, type DocumentSinkDb } from '../../drafting/document-sink.js';
import { AiDraftingService } from '../../drafting/drafting.service.js';
import {
  MemoryAiDraftStore,
  MemorySourceRepository,
  REPORT,
  fakeDraftPlatform,
  memoryReports,
  syntheticSources,
} from '../../drafting/test-support/memory.js';
import type { ReviewDocuments } from '../ports.js';
import { AiReviewService } from '../review.service.js';
import type { TiptapNode } from '../section-content.js';
import type {
  AiReviewStore,
  CitationOpenCreate,
  CitationOpenRow,
  ReviewEventCreate,
  ReviewEventRow,
} from '../store.js';

/** Dépôt de la relecture en mémoire (ajout seulement). */
export class MemoryAiReviewStore implements AiReviewStore {
  rows: ReviewEventRow[] = [];
  openRows: CitationOpenRow[] = [];
  private tick = 0;

  private at() {
    this.tick += 1;
    return new Date(Date.UTC(2026, 11, 4, 16, 0, 0, this.tick));
  }

  async insertEvent(input: ReviewEventCreate, _tx: TxClient) {
    const row: ReviewEventRow = structuredClone({
      ...input,
      id: randomUUID(),
      createdAt: this.at(),
    });
    this.rows.push(row);
    return structuredClone(row);
  }

  async events(reportId: string) {
    return this.rows.filter((r) => r.reportId === reportId).map((r) => structuredClone(r));
  }

  async insertOpen(input: CitationOpenCreate, _tx: TxClient) {
    const row: CitationOpenRow = structuredClone({
      ...input,
      id: randomUUID(),
      createdAt: this.at(),
    });
    this.openRows.push(row);
    return structuredClone(row);
  }

  async opens(reportId: string, userId: string) {
    return this.openRows.filter((r) => r.reportId === reportId && r.userId === userId);
  }
}

/** Gabarit `TPL-M2-ASR-HC` (contenu TipTap) dans une langue. */
export function asrTemplate(language: 'fr' | 'en' = 'fr'): JsonValue {
  return (
    JSON.parse(
      readFileSync(
        new URL(
          `../../../../../../packages/documents/templates/m2/asr/TPL-M2-ASR-HC.${language}.json`,
          import.meta.url,
        ),
        'utf8',
      ),
    ) as { content: JsonValue }
  ).content;
}

/** Version synthétique du brouillon du rapport. */
export const VERSION_ID = '019acb00-0000-7000-9000-0000000a1770' as UUID;
const DOCUMENT_ID = '019acb00-0000-7000-9000-0000000a1771';

/** Brouillon en mémoire : dépôt documentaire (révision optimiste) et lectures de la base. */
export class MemoryDocuments implements ReviewDocuments {
  doc: JsonValue;
  revision = 1;
  writes = 0;
  hasDocument = true;

  constructor(
    template: JsonValue,
    private readonly sources: readonly BibliographicSource[],
  ) {
    this.doc = structuredClone(template);
  }

  async currentVersion(_reportId: string) {
    return this.hasDocument ? VERSION_ID : null;
  }

  async getContent(_ctx: RequestContext, _versionId: UUID) {
    return { tiptapJson: structuredClone(this.doc), revision: this.revision };
  }

  async updateContent(
    _ctx: RequestContext,
    _versionId: UUID,
    input: { tiptapJson: JsonValue; revision: number },
  ) {
    if (input.revision !== this.revision) {
      throw new BiovigilError('CONFLICT', 'core.documents.errors.revisionConflict');
    }
    // Passage par `jsonb` : l'ordre des clés change (la comparaison doit être canonique).
    this.doc = reorderKeys(structuredClone(input.tiptapJson));
    this.revision += 1;
    this.writes += 1;
    return { revision: this.revision };
  }

  async bibliographicSources(ids: readonly string[]) {
    return this.sources.filter((s) => ids.includes(s.id));
  }

  /** Lectures Prisma du `DocumentDraftSink` (L5). */
  sinkDb(status: () => string): DocumentSinkDb {
    return {
      m2PeriodicReport: {
        findFirst: async () => ({ documentId: DOCUMENT_ID, status: status() }),
      },
      document: { findUnique: async () => ({ currentVersionId: VERSION_ID }) },
      aiSourceDocument: {
        findMany: async (args: { where: { id: { in: string[] } } }) =>
          this.sources
            .filter((s) => args.where.id.in.includes(s.id))
            .map((s) => ({
              id: s.id,
              type: s.type,
              title: s.title,
              pmid: s.pmid ?? null,
              doi: s.doi ?? null,
            })),
      },
    } as unknown as DocumentSinkDb;
  }
}

/** Ordre des clés inversé (simule la relecture d'un `jsonb`). */
function reorderKeys(v: JsonValue): JsonValue {
  if (Array.isArray(v)) return v.map(reorderKeys);
  if (v && typeof v === 'object') {
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .reverse()
        .map((k) => [k, reorderKeys((v as Record<string, JsonValue>)[k] as JsonValue)]),
    );
  }
  return v;
}

/** Applique une transformation au document entier, ou au corps d'une seule section. */
function scoped(
  doc: JsonValue,
  sectionId: string | undefined,
  visit: (n: TiptapNode) => TiptapNode | null,
): JsonValue {
  const root = doc as TiptapNode;
  if (!sectionId) return visit(root) as unknown as JsonValue;
  const blocks = root.content ?? [];
  const start = blocks.findIndex((b) => b.attrs?.['sectionId'] === sectionId);
  let end = start + 1;
  while (end < blocks.length && !blocks[end]?.attrs?.['sectionId']) end += 1;
  const body = blocks
    .slice(start + 1, end)
    .map(visit)
    .filter((c): c is TiptapNode => c !== null);
  return {
    ...root,
    content: [...blocks.slice(0, start + 1), ...body, ...blocks.slice(end)],
  } as unknown as JsonValue;
}

/**
 * Accepte les suggestions (comme l'éditeur) du document ou d'une section : insertions gardées,
 * suppressions retirées.
 */
export function acceptAllSuggestions(doc: JsonValue, sectionId?: string): JsonValue {
  const visit = (node: TiptapNode): TiptapNode | null => {
    const marks = node.marks ?? [];
    if (marks.some((m) => m.type === 'deletion')) return null;
    const kept = marks.filter((m) => m.type !== 'insertion');
    const out: TiptapNode = { ...node };
    if (node.marks) {
      if (kept.length > 0) out.marks = kept;
      else delete out.marks;
    }
    if (node.content) {
      out.content = node.content.map(visit).filter((c): c is TiptapNode => c !== null);
    }
    return out;
  };
  return scoped(doc, sectionId, visit);
}

/**
 * Refuse les suggestions du document ou d'une section : insertions retirées (blocs vidés compris),
 * suppressions annulées.
 */
export function rejectAllSuggestions(doc: JsonValue, sectionId?: string): JsonValue {
  const visit = (node: TiptapNode): TiptapNode | null => {
    const marks = node.marks ?? [];
    if (marks.some((m) => m.type === 'insertion')) return null;
    const out: TiptapNode = { ...node };
    if (node.marks) {
      const kept = marks.filter((m) => m.type !== 'deletion');
      if (kept.length > 0) out.marks = kept;
      else delete out.marks;
    }
    if (node.content) {
      const content = node.content.map(visit).filter((c): c is TiptapNode => c !== null);
      if (node.content.length > 0 && content.length === 0 && node.type !== 'doc') return null;
      out.content = content;
    }
    return out;
  };
  return scoped(doc, sectionId, visit);
}

/** Contexte d'un utilisateur synthétique (identité propre, permissions données). */
export function person(
  n: number,
  permissions: string[],
  roles = ['pv_specialist'],
): RequestContext {
  return {
    actor: {
      kind: 'user',
      id: `019acb00-0000-7000-9000-${(0xa1780 + n).toString(16).padStart(12, '0')}` as UUID,
      roles,
      permissions: new Set(permissions),
    },
    locale: 'fr',
    correlationId: `test-ia-l7-${n}`,
  };
}

/** Rédacteur et relecteur (`m2.ai_draft.request|review|read`). */
export const REVIEWER = person(1, [
  ai.AI_DRAFT_REQUEST_PERMISSION,
  ai.AI_DRAFT_READ_PERMISSION,
  ai.AI_REVIEW_PERMISSION,
]);
/** Personne qui fait la QA (`m2.ai_draft.qa|review|read`). */
export const QA_PERSON = person(
  2,
  [ai.AI_QA_PERMISSION, ai.AI_REVIEW_PERMISSION, ai.AI_DRAFT_READ_PERMISSION],
  ['medical_reviewer'],
);
/** Relecteur qui a aussi la permission de QA (séparation des tâches). */
export const REVIEWER_WITH_QA = person(3, [
  ai.AI_DRAFT_READ_PERMISSION,
  ai.AI_REVIEW_PERMISSION,
  ai.AI_QA_PERMISSION,
]);

const noTransfer: TransferGuard = {
  assertAllowed: async () => {
    throw new BiovigilError('TRANSFER_NOT_AUTHORIZED', 'errors.transfer');
  },
} as unknown as TransferGuard;

/** Compte de service du travailleur (file `m2.ai_draft`). */
export const SERVICE_CTX: RequestContext = {
  ...person(9, []),
  actor: {
    kind: 'service',
    id: '019acb00-0000-7000-9000-0000000a1400' as UUID,
    roles: ['svc_m2_safety'],
    permissions: new Set([ai.AI_DRAFT_REQUEST_PERMISSION, 'core.task.create']),
  },
};

/**
 * Banc complet : pipeline L4 (FakeProvider) → injection L5 dans le brouillon en mémoire →
 * relecture L7, sur les mêmes dépôts.
 */
export function reviewBench(o: { language?: 'fr' | 'en'; enabled?: boolean } = {}) {
  const language = o.language ?? 'fr';
  const report = memoryReports({ ...REPORT, language });
  const drafts = new MemoryAiDraftStore();
  const { docs, all } = syntheticSources();
  const sources = new MemorySourceRepository(docs, all);
  const fake = fakeDraftPlatform({ ...(o.enabled === undefined ? {} : { enabled: o.enabled }) });
  const documents = new MemoryDocuments(
    asrTemplate(language),
    docs.map((d) => ({ id: d.id, type: d.type, title: d.title })),
  );
  const sink = new DocumentDraftSink({
    db: documents.sinkDb(() => report.report.status),
    documents,
  });
  const provider = new FakeProvider({ maxSentences: 2 });
  const drafting = new AiDraftingService({
    platform: fake.platform,
    store: drafts,
    reports: report,
    sources,
    guard: new OutboundGuard({
      transferGuard: noTransfer,
      logger: createStructuredLogger({ sink: () => undefined }),
    }),
    provider: () => provider,
    sink,
    config: DRAFTING_CONFIG,
    serviceContext: () => SERVICE_CTX,
  });
  const store = new MemoryAiReviewStore();
  const review = new AiReviewService({
    platform: fake.platform,
    store,
    drafts,
    reports: report,
    sources,
    documents,
  });
  return { ...fake, report, drafts, sources, documents, drafting, review, store, provider };
}

/** Prépare un brouillon complet des sections données (demande puis exécution en file). */
export async function draft(
  b: ReturnType<typeof reviewBench>,
  sections: ai.AsrHcAiSectionId[] = ['asr.1', 'asr.6.5'],
) {
  await b.drafting.request(REVIEWER, b.report.report.id, { sections });
  return b.drafting.process(SERVICE_CTX);
}
