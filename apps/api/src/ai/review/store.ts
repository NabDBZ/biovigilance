/**
 * Dépôt de la relecture (`ai_review_event`, `ai_citation_open`, migration
 * `20261204130000_ia_l7_ai_review`). Strictement en ajout seulement : un événement par changement
 * de statut, une ligne par ouverture de citation ; la base refuse toute modification ou
 * suppression (déclencheurs). Aucune PII, aucun texte libre.
 *
 * @packageDocumentation
 */
import type { JsonValue, TxClient } from '@biovigil/contracts';
import type { AiReviewTargetStatus, AiSourceType, AsrHcAiSectionId } from '@biovigil/contracts/ai';
import type { Prisma, PrismaClient } from '@prisma/client';

/** Changement de statut enregistré. */
export interface ReviewEventRow {
  id: string;
  reportId: string;
  sectionId: AsrHcAiSectionId;
  /** Génération (`ai_draft_section`) sur laquelle porte le changement. */
  draftSectionId: string;
  status: AiReviewTargetStatus;
  actorId: string;
  documentVersionId: string | null;
  sectionSha256: string | null;
  checklist: JsonValue;
  createdAt: Date;
}

/** Création d'un changement de statut. */
export type ReviewEventCreate = Omit<ReviewEventRow, 'id' | 'createdAt'>;

/** Ouverture de citation enregistrée. */
export interface CitationOpenRow {
  id: string;
  reportId: string;
  userId: string;
  passageId: string | null;
  sourceDocumentId: string | null;
  sourceType: AiSourceType;
  sha256: string;
  sectionId: AsrHcAiSectionId | null;
  createdAt: Date;
}

/** Création d'une ouverture. */
export type CitationOpenCreate = Omit<CitationOpenRow, 'id' | 'createdAt'>;

/** Dépôt de la relecture. */
export interface AiReviewStore {
  insertEvent(input: ReviewEventCreate, tx: TxClient): Promise<ReviewEventRow>;
  /** Événements d'un rapport, du plus ancien au plus récent. */
  events(reportId: string): Promise<ReviewEventRow[]>;
  insertOpen(input: CitationOpenCreate, tx: TxClient): Promise<CitationOpenRow>;
  /** Ouvertures d'un rapport par un utilisateur. */
  opens(reportId: string, userId: string): Promise<CitationOpenRow[]>;
}

type Db = Pick<PrismaClient, 'aiReviewEvent' | 'aiCitationOpen'>;
type Tx = Pick<Prisma.TransactionClient, 'aiReviewEvent' | 'aiCitationOpen'>;

/** Dépôt PostgreSQL. */
export class PrismaAiReviewStore implements AiReviewStore {
  constructor(private readonly db: Db) {}

  async insertEvent(input: ReviewEventCreate, tx: TxClient): Promise<ReviewEventRow> {
    const row = await (tx as unknown as Tx).aiReviewEvent.create({
      data: { ...input, checklist: input.checklist as Prisma.InputJsonValue },
    });
    return row as unknown as ReviewEventRow;
  }

  async events(reportId: string): Promise<ReviewEventRow[]> {
    const rows = await this.db.aiReviewEvent.findMany({
      where: { reportId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows as unknown as ReviewEventRow[];
  }

  async insertOpen(input: CitationOpenCreate, tx: TxClient): Promise<CitationOpenRow> {
    const row = await (tx as unknown as Tx).aiCitationOpen.create({ data: { ...input } });
    return row as unknown as CitationOpenRow;
  }

  async opens(reportId: string, userId: string): Promise<CitationOpenRow[]> {
    const rows = await this.db.aiCitationOpen.findMany({
      where: { reportId, userId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows as unknown as CitationOpenRow[];
  }
}
