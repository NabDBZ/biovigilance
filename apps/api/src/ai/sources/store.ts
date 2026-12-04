/**
 * Dépôt des sources IA (`ai_source_document`, `ai_source_page`, `ai_source_passage`) : ajout et
 * lecture seulement (la base refuse toute modification ou suppression, migration `ia_03`).
 *
 * @packageDocumentation
 */
import type { TxClient } from '@biovigil/contracts';
import type { Prisma, PrismaClient } from '@prisma/client';
import type { PassageDraft } from './split/passages.js';

/** Source à enregistrer (avec ses pages et ses passages). */
export interface SourceRecordInput {
  type: string;
  pmid: string | null;
  doi: string | null;
  m3ArticleId: string | null;
  documentVersionId: string | null;
  m5NoticeRef: string | null;
  title: string;
  language: string;
  licence: string;
  url: string | null;
  sha256: string;
  extractor: string;
  retrievedAt: Date;
  /** Date de révision (monographie, `AAAA-MM-JJ`). */
  revisedOn: string | null;
  /** Date de publication (`AAAA`, `AAAA-MM` ou `AAAA-MM-JJ`). */
  publishedOn: string | null;
  /** Bibliographie (articles) : auteurs NLM, revue, volume, numéro, pages. */
  bibAuthors: string[];
  bibJournal: string | null;
  bibVolume: string | null;
  bibIssue: string | null;
  bibPages: string | null;
  /** PDF stocké (→ `file_objects`) ; son empreinte est `sha256`. */
  fileId: string | null;
  /** Copie M3 d'où vient le texte intégral (vue filigranée de M3). */
  m3CopyId: string | null;
  createdBy: string;
  pages: { pageNumber: number; text: string; sha256: string }[];
  passages: (PassageDraft & { ordinal: number; sha256: string })[];
}

/** Ligne de source. */
export interface SourceDocumentRow {
  id: string;
  type: string;
  pmid: string | null;
  doi: string | null;
  m3ArticleId: string | null;
  documentVersionId: string | null;
  m5NoticeRef: string | null;
  title: string;
  language: string;
  licence: string;
  url: string | null;
  sha256: string;
  pageCount: number;
  extractor: string;
  retrievedAt: Date;
  /** Date de révision (monographie, `AAAA-MM-JJ`). */
  revisedOn: string | null;
  /** Date de publication (`AAAA`, `AAAA-MM` ou `AAAA-MM-JJ`). */
  publishedOn: string | null;
  /** Bibliographie (articles) : auteurs NLM, revue, volume, numéro, pages. */
  bibAuthors: string[];
  bibJournal: string | null;
  bibVolume: string | null;
  bibIssue: string | null;
  bibPages: string | null;
  /** PDF stocké (→ `file_objects`) ; son empreinte est `sha256`. */
  fileId: string | null;
  /** Copie M3 d'où vient le texte intégral (vue filigranée de M3). */
  m3CopyId: string | null;
  createdAt: Date;
}

/** Ligne de passage. */
export interface SourcePassageRow {
  id: string;
  documentId: string;
  ordinal: number;
  sectionPath: string[];
  pageStart: number;
  pageEnd: number;
  charStart: number;
  charEnd: number;
  text: string;
  sha256: string;
}

/** Ligne de page. */
export interface SourcePageRow {
  pageNumber: number;
  text: string;
  sha256: string;
}

/** Dépôt. `tx` : transaction ouverte par la plateforme (écritures). */
export interface AiSourceStore {
  findByHash(type: string, sha256: string, tx?: TxClient): Promise<SourceDocumentRow | null>;
  countPassages(documentId: string, tx?: TxClient): Promise<number>;
  /** Insère la source, ses pages et ses passages ; renvoie la source créée. */
  create(input: SourceRecordInput, tx: TxClient): Promise<SourceDocumentRow>;
  getDocument(id: string): Promise<SourceDocumentRow | null>;
  /** Passages d'une source par ordre croissant, à partir de `afterOrdinal` exclu. */
  listPassages(
    documentId: string,
    afterOrdinal: number,
    limit: number,
  ): Promise<SourcePassageRow[]>;
  getPassage(id: string): Promise<SourcePassageRow | null>;
  getPages(documentId: string, from: number, to: number): Promise<SourcePageRow[]>;
}

const DOC_SELECT = {
  id: true,
  type: true,
  pmid: true,
  doi: true,
  m3ArticleId: true,
  documentVersionId: true,
  m5NoticeRef: true,
  title: true,
  language: true,
  licence: true,
  url: true,
  sha256: true,
  pageCount: true,
  extractor: true,
  retrievedAt: true,
  revisedOn: true,
  publishedOn: true,
  bibAuthors: true,
  bibJournal: true,
  bibVolume: true,
  bibIssue: true,
  bibPages: true,
  fileId: true,
  m3CopyId: true,
  createdAt: true,
} as const satisfies Prisma.AiSourceDocumentSelect;

const PASSAGE_SELECT = {
  id: true,
  documentId: true,
  ordinal: true,
  sectionPath: true,
  pageStart: true,
  pageEnd: true,
  charStart: true,
  charEnd: true,
  text: true,
  sha256: true,
} as const satisfies Prisma.AiSourcePassageSelect;

type Db = PrismaClient | Prisma.TransactionClient;

/** Dépôt PostgreSQL (Prisma). */
export class PrismaAiSourceStore implements AiSourceStore {
  constructor(private readonly db: PrismaClient) {}

  private client(tx?: TxClient): Db {
    return (tx as unknown as Prisma.TransactionClient | undefined) ?? this.db;
  }

  findByHash(type: string, sha256: string, tx?: TxClient) {
    return this.client(tx).aiSourceDocument.findUnique({
      where: { type_sha256: { type, sha256 } },
      select: DOC_SELECT,
    });
  }

  countPassages(documentId: string, tx?: TxClient) {
    return this.client(tx).aiSourcePassage.count({ where: { documentId } });
  }

  async create(input: SourceRecordInput, tx: TxClient) {
    const db = this.client(tx);
    const { pages, passages, ...doc } = input;
    const created = await db.aiSourceDocument.create({
      data: { ...doc, pageCount: pages.length },
      select: DOC_SELECT,
    });
    await db.aiSourcePage.createMany({
      data: pages.map((p) => ({ ...p, documentId: created.id })),
    });
    await db.aiSourcePassage.createMany({
      data: passages.map((p) => ({
        documentId: created.id,
        ordinal: p.ordinal,
        sectionPath: p.sectionPath,
        pageStart: p.pageStart,
        pageEnd: p.pageEnd,
        charStart: p.charStart,
        charEnd: p.charEnd,
        text: p.text,
        sha256: p.sha256,
      })),
    });
    return created;
  }

  getDocument(id: string) {
    return this.db.aiSourceDocument.findUnique({ where: { id }, select: DOC_SELECT });
  }

  listPassages(documentId: string, afterOrdinal: number, limit: number) {
    return this.db.aiSourcePassage.findMany({
      where: { documentId, ordinal: { gt: afterOrdinal } },
      orderBy: { ordinal: 'asc' },
      take: limit,
      select: PASSAGE_SELECT,
    });
  }

  getPassage(id: string) {
    return this.db.aiSourcePassage.findUnique({ where: { id }, select: PASSAGE_SELECT });
  }

  getPages(documentId: string, from: number, to: number) {
    return this.db.aiSourcePage.findMany({
      where: { documentId, pageNumber: { gte: from, lte: to } },
      orderBy: { pageNumber: 'asc' },
      select: { pageNumber: true, text: true, sha256: true },
    });
  }
}
