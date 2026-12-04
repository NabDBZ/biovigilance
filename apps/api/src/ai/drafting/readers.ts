/**
 * Lecteurs PostgreSQL du pipeline (lecture seule, projections explicites) :
 *
 * - **M2** (rapport, instantané) : champs agrégés seulement ; jamais `m1_case_ids`, `m1_query` ni
 *   le line listing (lu dans `tabulations`, mais seuls les totaux en sont extraits, `aggregates.ts`) ;
 * - **socle** : DCI de la substance ;
 * - **IA (L3)** : sources et passages enregistrés ;
 * - **M3** : rattachement d'un article au rapport (`m3_article_outcome` confirmé pour la substance
 *   et la période : `article_id` seulement) ;
 * - **M5** : date de publication d'un avis (`m5_recall.last_updated`,
 *   `m5_regulatory_item.published_at`).
 *
 * Les lectures M3 et M5 prolongent la dette acceptée au lot L3 (CLAUDE.md §3 : lecture par l'API
 * publique du module) ; elles seront remplacées par les services publics demandés
 * (`docs/contract-requests/2026-12-04-ia-l4-pipeline.md`) sans changer les ports.
 *
 * @packageDocumentation
 */
import { Prisma, type PrismaClient } from '@prisma/client';
import type { AiSourceType } from '@biovigil/contracts/ai';
import type {
  AiDraftSourceRepository,
  AiReportReader,
  CandidateDoc,
  CandidatePassage,
  DraftReport,
  DraftSnapshot,
} from './ports.js';

/** Résultats M3 qui rattachent un article à un RSA (cas, signal, étude, pertinence RSA). */
export const M3_RELEVANT_OUTCOMES = [
  'valid_case',
  'signal_candidate',
  'secondary_data_study',
  'asr_relevant',
] as const;

/** Colonnes de l'instantané lues (aucun identifiant de cas). */
export const SNAPSHOT_SELECT = {
  id: true,
  sha256: true,
  intervalCaseCount: true,
  cumulativeCaseCount: true,
  tabulations: true,
  specialSituations: true,
  literatureSummary: true,
  signalsSummary: true,
  meddraVersion: true,
} as const;

type Db = Pick<
  PrismaClient,
  | 'm2PeriodicReport'
  | 'm2CompilationSnapshot'
  | 'substance'
  | 'aiSourceDocument'
  | 'aiSourcePassage'
  | '$queryRaw'
>;

const day = (d: Date) => d.toISOString().slice(0, 10);

/** Lecteur du rapport et de l'instantané (M2). */
export class PrismaAiReportReader implements AiReportReader {
  constructor(private readonly db: Db) {}

  async getReport(id: string): Promise<DraftReport | null> {
    const r = await this.db.m2PeriodicReport.findFirst({
      where: { id, deletedAt: null },
      select: {
        id: true,
        number: true,
        format: true,
        status: true,
        language: true,
        substanceId: true,
        periodStart: true,
        periodEnd: true,
        rsiDocumentVersionId: true,
      },
    });
    if (!r) return null;
    return {
      ...r,
      language: r.language === 'en' ? 'en' : 'fr',
      periodStart: day(r.periodStart),
      periodEnd: day(r.periodEnd),
    };
  }

  async latestSnapshot(reportId: string): Promise<DraftSnapshot | null> {
    return (await this.db.m2CompilationSnapshot.findFirst({
      where: { reportId, deletedAt: null },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: SNAPSHOT_SELECT,
    })) as DraftSnapshot | null;
  }

  async getSnapshot(id: string): Promise<DraftSnapshot | null> {
    return (await this.db.m2CompilationSnapshot.findFirst({
      where: { id, deletedAt: null },
      select: SNAPSHOT_SELECT,
    })) as DraftSnapshot | null;
  }

  async substanceNames(substanceId: string): Promise<string[]> {
    const s = await this.db.substance.findUnique({
      where: { id: substanceId },
      select: { innFr: true, innEn: true },
    });
    return s ? [...new Set([s.innFr, s.innEn])] : [];
  }
}

/** Sources candidates et passages (tables IA, M3, M5). */
export class PrismaAiDraftSourceRepository implements AiDraftSourceRepository {
  constructor(private readonly db: Db) {}

  async candidates(report: DraftReport): Promise<CandidateDoc[]> {
    const docSelect = { id: true, type: true, title: true, language: true, m5NoticeRef: true };
    const monographs = report.rsiDocumentVersionId
      ? await this.db.aiSourceDocument.findMany({
          where: { type: 'monograph', documentVersionId: report.rsiDocumentVersionId },
          select: docSelect,
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        })
      : [];
    // Articles retenus par M3 pour la substance, décision confirmée, rattachés à la période.
    const articleIds = await this.db.$queryRaw<{ article_id: string }[]>`
      SELECT DISTINCT o.article_id::text AS article_id
        FROM m3_article_outcome o
       WHERE o.substance_id = ${report.substanceId}::uuid
         AND o.deleted_at IS NULL
         AND o.confirmed_at IS NOT NULL
         AND o.type::text IN (${Prisma.join([...M3_RELEVANT_OUTCOMES])})
         AND ((o.day0 BETWEEN ${report.periodStart}::date AND ${report.periodEnd}::date)
              OR (o.confirmed_at::date BETWEEN ${report.periodStart}::date AND ${report.periodEnd}::date))`;
    const articles = articleIds.length
      ? await this.db.aiSourceDocument.findMany({
          where: {
            type: { in: ['pubmed_abstract', 'pmc_oa_article'] },
            m3ArticleId: { in: articleIds.map((a) => a.article_id) },
          },
          select: docSelect,
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        })
      : [];
    const notices = await this.db.aiSourceDocument.findMany({
      where: { type: 'hc_public_notice', m5NoticeRef: { not: null } },
      select: docSelect,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    const dates = await this.noticeDates(notices.map((n) => n.m5NoticeRef ?? ''));
    const out = (rows: typeof monographs, dated = false): CandidateDoc[] =>
      rows.map((d) => ({
        id: d.id,
        type: d.type as AiSourceType,
        title: d.title,
        language: d.language,
        publishedOn: dated ? (dates.get(d.m5NoticeRef ?? '') ?? null) : null,
      }));
    return [...out(monographs), ...out(articles), ...out(notices, true)];
  }

  /** Date de publication (`AAAA-MM-JJ`) des avis M5 (`recall:<nid>`, `hc_announcement:<id>`). */
  private async noticeDates(refs: readonly string[]): Promise<Map<string, string>> {
    const recalls = refs.filter((r) => r.startsWith('recall:')).map((r) => r.slice(7));
    const items = refs
      .filter((r) => r.startsWith('hc_announcement:'))
      .map((r) => r.slice('hc_announcement:'.length));
    const out = new Map<string, string>();
    if (recalls.length) {
      const rows = await this.db.$queryRaw<{ nid: string; d: string }[]>`
        SELECT nid, to_char(last_updated AT TIME ZONE 'America/Toronto', 'YYYY-MM-DD') AS d
          FROM m5_recall WHERE nid IN (${Prisma.join(recalls)})`;
      for (const r of rows) out.set(`recall:${r.nid}`, r.d);
    }
    if (items.length) {
      const rows = await this.db.$queryRaw<{ id: string; d: string | null }[]>`
        SELECT id::text AS id,
               to_char(published_at AT TIME ZONE 'America/Toronto', 'YYYY-MM-DD') AS d
          FROM m5_regulatory_item
         WHERE id::text IN (${Prisma.join(items)}) AND deleted_at IS NULL`;
      for (const r of rows) if (r.d) out.set(`hc_announcement:${r.id}`, r.d);
    }
    return out;
  }

  async passages(documentIds: readonly string[]): Promise<CandidatePassage[]> {
    if (documentIds.length === 0) return [];
    return this.db.aiSourcePassage.findMany({
      where: { documentId: { in: [...documentIds] } },
      select: {
        id: true,
        documentId: true,
        ordinal: true,
        sectionPath: true,
        pageStart: true,
        pageEnd: true,
        text: true,
        sha256: true,
      },
      orderBy: [{ documentId: 'asc' }, { ordinal: 'asc' }],
    });
  }

  async search(
    documentIds: readonly string[],
    query: { en: string; fr: string },
    limit: number,
  ): Promise<string[]> {
    if (documentIds.length === 0 || limit <= 0) return [];
    const rows = await this.db.$queryRaw<{ id: string }[]>`
      WITH q AS (
        SELECT p.id, p.document_id, p.ordinal,
               CASE WHEN d.language LIKE 'fr%'
                    THEN ts_rank(to_tsvector('biovigil_fr'::regconfig, p.text),
                                 websearch_to_tsquery('biovigil_fr'::regconfig, ${query.fr}))
                    ELSE ts_rank(to_tsvector('biovigil_en'::regconfig, p.text),
                                 websearch_to_tsquery('biovigil_en'::regconfig, ${query.en}))
               END AS rank,
               CASE WHEN d.language LIKE 'fr%'
                    THEN to_tsvector('biovigil_fr'::regconfig, p.text)
                         @@ websearch_to_tsquery('biovigil_fr'::regconfig, ${query.fr})
                    ELSE to_tsvector('biovigil_en'::regconfig, p.text)
                         @@ websearch_to_tsquery('biovigil_en'::regconfig, ${query.en})
               END AS hit
          FROM ai_source_passage p
          JOIN ai_source_document d ON d.id = p.document_id
         WHERE p.document_id::text IN (${Prisma.join([...documentIds])})
      )
      SELECT id::text AS id FROM q WHERE hit
       ORDER BY rank DESC, document_id, ordinal
       LIMIT ${limit}`;
    return rows.map((r) => r.id);
  }
}
