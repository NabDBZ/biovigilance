/**
 * Ports de la relecture (IA-01 §7, lot L7) : brouillon du rapport (dépôt documentaire de M0) et
 * métadonnées bibliographiques des sources citées (annexe 7).
 *
 * @packageDocumentation
 */
import type { JsonValue, RequestContext, UUID } from '@biovigil/contracts';
import type { AiSourceType } from '@biovigil/contracts/ai';
import type { BibliographicSource } from '@biovigil/documents/editor/ai-draft';
import type { DraftDocumentStore } from '../drafting/document-sink.js';

/** Brouillon du rapport. */
export interface ReviewDocuments {
  /** Version courante du document du rapport ; `null` si le rapport n'a pas de document. */
  currentVersion(reportId: string): Promise<UUID | null>;
  getContent(
    ctx: RequestContext,
    versionId: UUID,
  ): Promise<{ tiptapJson: JsonValue; revision: number }>;
  updateContent(
    ctx: RequestContext,
    versionId: UUID,
    input: { tiptapJson: JsonValue; revision: number },
  ): Promise<{ revision: number }>;
  /** Métadonnées des sources d'articles (annexe 7). */
  bibliographicSources(ids: readonly string[]): Promise<BibliographicSource[]>;
}

/** Lectures Prisma nécessaires (projections explicites). */
export interface ReviewDocumentsDb {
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

/** Implémentation sur la base et le dépôt documentaire (`DOCUMENT_REPOSITORY`). */
export class PrismaReviewDocuments implements ReviewDocuments {
  constructor(
    private readonly db: ReviewDocumentsDb,
    private readonly documents: DraftDocumentStore,
  ) {}

  async currentVersion(reportId: string): Promise<UUID | null> {
    const report = await this.db.m2PeriodicReport.findFirst({
      where: { id: reportId, deletedAt: null },
      select: { documentId: true },
    });
    if (!report?.documentId) return null;
    const doc = await this.db.document.findUnique({
      where: { id: report.documentId },
      select: { currentVersionId: true },
    });
    return (doc?.currentVersionId ?? null) as UUID | null;
  }

  getContent(ctx: RequestContext, versionId: UUID) {
    return this.documents.getContent(ctx, versionId);
  }

  updateContent(
    ctx: RequestContext,
    versionId: UUID,
    input: { tiptapJson: JsonValue; revision: number },
  ) {
    return this.documents.updateContent(ctx, versionId, input);
  }

  async bibliographicSources(ids: readonly string[]): Promise<BibliographicSource[]> {
    if (ids.length === 0) return [];
    const rows = await this.db.aiSourceDocument.findMany({
      where: { id: { in: [...ids] } },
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
