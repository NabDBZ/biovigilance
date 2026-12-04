/**
 * Implémentation réelle du port {@link DraftSink} (IA-01 §5.3 point 5) : la sortie validée d'une
 * section est injectée dans le brouillon TipTap du rapport par le lot L5
 * (`@biovigil/documents/editor/ai-draft`) :
 *
 * 1. version de travail du document du rapport (`m2_periodic_report.document_id` → version
 *    courante ; une version figée est refusée par le dépôt, `LOCKED`) ;
 * 2. `applyAiDraft` : une suggestion d'insertion « Assistant IA » par phrase, marques `citation` ;
 *    une régénération remplace les suggestions IA non résolues de la section ;
 * 3. `applyBibliography` : renumérotation des appels d'articles et annexe 7 (Vancouver) ;
 * 4. enregistrement par `DocumentRepository.updateContent` (révision optimiste, vérification des
 *    citations, audit `draft_checkpoint` du document dans sa transaction, réindexation).
 *
 * Le pipeline audite le résultat (`ai_draft.injected` ou `ai_draft.sink_failed`).
 *
 * @packageDocumentation
 */
import { BiovigilError, type JsonValue, type RequestContext, type UUID } from '@biovigil/contracts';
import type { AiSourceType } from '@biovigil/contracts/ai';
import {
  aiAssistantAuthor,
  applyAiDraft,
  applyBibliography,
  listCitations,
  type BibliographicSource,
} from '@biovigil/documents/editor/ai-draft';
import type { DraftSink, DraftSinkInput, DraftSinkResult } from './ports.js';

/** Dépôt documentaire (sous-ensemble de `DocumentRepository`). */
export interface DraftDocumentStore {
  getContent(
    ctx: RequestContext,
    versionId: UUID,
  ): Promise<{ tiptapJson: JsonValue; revision: number }>;
  updateContent(
    ctx: RequestContext,
    versionId: UUID,
    input: { tiptapJson: JsonValue; revision: number },
  ): Promise<{ revision: number }>;
}

/** Lectures Prisma nécessaires (projections explicites). */
export interface DocumentSinkDb {
  m2PeriodicReport: {
    findFirst(args: {
      where: { id: string; deletedAt: null };
      select: { documentId: true };
    }): Promise<{ documentId: string | null } | null>;
  };
  document: {
    findUnique(args: {
      where: { id: string };
      select: { currentVersionId: true };
    }): Promise<{ currentVersionId: string | null } | null>;
  };
  aiSourceDocument: {
    findMany(args: {
      where: { id: { in: string[] } };
      select: { id: true; type: true; title: true; pmid: true; doi: true };
    }): Promise<
      { id: string; type: string; title: string; pmid: string | null; doi: string | null }[]
    >;
  };
}

type TiptapJson = Parameters<typeof applyAiDraft>[0];

/** `DraftSink` qui écrit dans le brouillon du rapport. */
export class DocumentDraftSink implements DraftSink {
  constructor(
    private readonly deps: {
      db: DocumentSinkDb;
      documents: DraftDocumentStore;
      now?: () => Date;
    },
  ) {}

  async apply(ctx: RequestContext, input: DraftSinkInput): Promise<DraftSinkResult> {
    const versionId = await this.workingVersion(input.reportId);
    const { tiptapJson, revision } = await this.deps.documents.getContent(ctx, versionId);
    const injected = applyAiDraft(
      tiptapJson as TiptapJson,
      input.sectionId,
      input.output,
      input.items,
      aiAssistantAuthor(input.language),
      { language: input.language, ...(this.deps.now ? { now: this.deps.now } : {}) },
    );
    const bibliography = applyBibliography(
      injected.doc,
      await this.sources(injected.doc),
      input.language,
    );
    const saved = await this.deps.documents.updateContent(ctx, versionId, {
      tiptapJson: bibliography.doc as JsonValue,
      revision,
    });
    return {
      applied: true,
      documentVersionId: versionId,
      revision: saved.revision,
      insertedSuggestions: injected.insertedSuggestionIds.length,
      removedSuggestions: injected.removedSuggestionIds.length,
      citations: injected.citationCount,
      bibliographyEntries: bibliography.entries.length,
    };
  }

  /** Version courante du document du rapport. */
  private async workingVersion(reportId: string): Promise<UUID> {
    const report = await this.deps.db.m2PeriodicReport.findFirst({
      where: { id: reportId, deletedAt: null },
      select: { documentId: true },
    });
    const doc = report?.documentId
      ? await this.deps.db.document.findUnique({
          where: { id: report.documentId },
          select: { currentVersionId: true },
        })
      : null;
    if (!doc?.currentVersionId) {
      throw new BiovigilError('INVALID_STATE', 'm2.errors.ai_document_missing', { reportId });
    }
    return doc.currentVersionId as UUID;
  }

  /** Métadonnées des sources d'articles citées dans tout le document (annexe 7). */
  private async sources(doc: TiptapJson): Promise<BibliographicSource[]> {
    const ids = [
      ...new Set(
        listCitations(doc).flatMap((c) =>
          c.attrs.sourceDocumentId ? [c.attrs.sourceDocumentId] : [],
        ),
      ),
    ];
    if (ids.length === 0) return [];
    const rows = await this.deps.db.aiSourceDocument.findMany({
      where: { id: { in: ids } },
      select: { id: true, type: true, title: true, pmid: true, doi: true },
    });
    return rows.map((r) => ({
      id: r.id,
      type: r.type as AiSourceType,
      title: r.title,
      ...(r.pmid ? { pmid: r.pmid } : {}),
      ...(r.doi ? { doi: r.doi } : {}),
    }));
  }
}
