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
 * **Compte de service** (exécution en file) : il n'a aucun droit documentaire général. L'écriture
 * reçoit un contexte restreint ({@link injectionContext} : `core.document.read|edit` seulement,
 * demandeur en `onBehalfOf`, donc initiateur de l'audit du document), et n'est permise que
 * - sur la version courante du document lié au rapport de l'exécution ;
 * - si ce rapport est `compiled` ou `drafting` ;
 * - si la seule différence est faite de suggestions « Assistant IA » (plus les dérivés
 *   déterministes de L5 : libellés des appels d'articles et corps de l'annexe 7)
 *   ({@link assertAiSuggestionsOnly}).
 * Un utilisateur (régénération synchrone) agit avec ses propres droits.
 *
 * @packageDocumentation
 */
import { BiovigilError, type JsonValue, type RequestContext, type UUID } from '@biovigil/contracts';
import { AI_DRAFT_REPORT_STATUSES, type AiSourceType } from '@biovigil/contracts/ai';
import {
  AI_ASSISTANT_AUTHOR_ID,
  BIBLIOGRAPHY_SECTION_ID,
  CITATION_MARK,
  aiAssistantAuthor,
  applyAiDraft,
  applyBibliography,
  findSectionRange,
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
      select: { documentId: true; status: true };
    }): Promise<{ documentId: string | null; status: string } | null>;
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

/** Permissions du contexte restreint d'injection (et seulement elles). */
export const INJECTION_PERMISSIONS = ['core.document.read', 'core.document.edit'] as const;

/**
 * Contexte d'écriture : un utilisateur garde le sien ; un compte de service reçoit
 * `core.document.read|edit` seulement, pour le demandeur (`onBehalfOf`).
 */
export function injectionContext(ctx: RequestContext, requestedBy: string): RequestContext {
  if (ctx.actor.kind === 'user') return ctx;
  return {
    ...ctx,
    actor: {
      ...ctx.actor,
      onBehalfOf: requestedBy as UUID,
      roles: [],
      permissions: new Set(INJECTION_PERMISSIONS),
    },
  };
}

const forbidden = (reason: string): never => {
  throw new BiovigilError('FORBIDDEN', 'm2.errors.ai_injection_forbidden', { reason });
};

/** Contenu hors IA : suggestions IA non résolues, libellés d'appels et annexe 7 neutralisés. */
function humanContent(doc: TiptapJson): JsonValue {
  const strip = (node: TiptapJson): TiptapJson | null => {
    const marks = node.marks ?? [];
    if (
      node.type === 'text' &&
      marks.some((m) => m.type === 'insertion' && m.attrs?.['author'] === AI_ASSISTANT_AUTHOR_ID)
    ) {
      return null;
    }
    const cite = marks.find((m) => m.type === CITATION_MARK);
    let out: TiptapJson = node;
    if (cite) {
      out = {
        ...node,
        text: '',
        marks: marks.map((m) =>
          m === cite ? { ...m, attrs: { ...(m.attrs ?? {}), label: '' } } : m,
        ),
      };
    }
    if (!node.content) return out;
    const content = node.content.map(strip).filter((c): c is TiptapJson => c !== null);
    // Bloc entièrement fait de suggestions IA : il disparaît avec elles.
    if (node.content.length > 0 && content.length === 0 && node.type !== 'doc') return null;
    return { ...out, content };
  };
  const range = findSectionRange(doc, BIBLIOGRAPHY_SECTION_ID);
  const blocks = doc.content ?? [];
  const kept = range ? [...blocks.slice(0, range.start + 1), ...blocks.slice(range.end)] : blocks;
  return strip({ ...doc, content: kept }) as unknown as JsonValue;
}

/**
 * Refuse toute écriture qui ne se réduit pas à des suggestions « Assistant IA » (et aux dérivés
 * déterministes de L5 : libellés des appels, annexe 7).
 */
export function assertAiSuggestionsOnly(before: TiptapJson, after: TiptapJson): void {
  if (JSON.stringify(humanContent(before)) !== JSON.stringify(humanContent(after))) {
    forbidden('non_ai_change');
  }
}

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
    const wctx = injectionContext(ctx, input.requestedBy);
    const { tiptapJson, revision } = await this.deps.documents.getContent(wctx, versionId);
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
    assertAiSuggestionsOnly(tiptapJson as TiptapJson, bibliography.doc);
    const saved = await this.deps.documents.updateContent(wctx, versionId, {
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

  /** Version courante du document du rapport (rapport `compiled` ou `drafting` seulement). */
  private async workingVersion(reportId: string): Promise<UUID> {
    const report = await this.deps.db.m2PeriodicReport.findFirst({
      where: { id: reportId, deletedAt: null },
      select: { documentId: true, status: true },
    });
    if (report && !(AI_DRAFT_REPORT_STATUSES as readonly string[]).includes(report.status)) {
      forbidden('report_status');
    }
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
