/**
 * Dépôt des exécutions et des sections (`ai_draft_run`, `ai_draft_section`, migration
 * `20261204120000_ia_l4_ai_drafts`). Ajout seulement : une section n'est jamais modifiée ; une
 * exécution ne change que d'état (`queued` → `running` → `completed` | `failed`), ce que la base
 * contrôle aussi (déclencheur). Aucun texte envoyé au modèle n'est écrit.
 *
 * @packageDocumentation
 */
import type { TxClient } from '@biovigil/contracts';
import type {
  AiDraftInputRef,
  AiDraftRejectedSentence,
  AiDraftRunKind,
  AiDraftRunState,
  AiDraftSectionState,
  AiProviderKind,
  AiSectionOutput,
  AsrHcAiSectionId,
} from '@biovigil/contracts/ai';
import type { Prisma, PrismaClient } from '@prisma/client';

/** Exécution enregistrée. */
export interface RunRow {
  id: string;
  reportId: string;
  snapshotId: string;
  snapshotSha256: string;
  kind: AiDraftRunKind;
  sections: AsrHcAiSectionId[];
  excludedSourceIds: string[];
  requestedBy: string;
  provider: AiProviderKind;
  modelId: string;
  promptVersion: string;
  promptsSha256: string;
  regenerationHintSha256: string | null;
  state: AiDraftRunState;
  inputTokens: number;
  outputTokens: number;
  durationMs: number | null;
  failureReason: string | null;
  createdAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
}

/** Création d'une exécution. */
export type RunCreate = Pick<
  RunRow,
  | 'reportId'
  | 'snapshotId'
  | 'snapshotSha256'
  | 'kind'
  | 'sections'
  | 'excludedSourceIds'
  | 'requestedBy'
  | 'provider'
  | 'modelId'
  | 'promptVersion'
  | 'promptsSha256'
  | 'regenerationHintSha256'
>;

/** Fin d'une exécution. */
export interface RunFinish {
  state: 'completed' | 'failed';
  modelId?: string;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
  failureReason: string | null;
  finishedAt: Date;
}

/** Section enregistrée. */
export interface SectionRow {
  id: string;
  runId: string;
  reportId: string;
  sectionId: AsrHcAiSectionId;
  state: AiDraftSectionState;
  output: AiSectionOutput | null;
  rejected: AiDraftRejectedSentence[];
  sentenceCount: number;
  rejectedCount: number;
  failureReason: string | null;
  inputs: AiDraftInputRef[];
  inputSha256: string | null;
  instructionsSha256: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  createdAt: Date;
}

/** Création d'une section. */
export type SectionCreate = Omit<SectionRow, 'id' | 'createdAt'>;

/** Dépôt du pipeline. */
export interface AiDraftStore {
  createRun(input: RunCreate, tx: TxClient): Promise<RunRow>;
  getRun(id: string): Promise<RunRow | null>;
  /** Exécution `queued` ou `running` d'un rapport. */
  activeRun(reportId: string): Promise<RunRow | null>;
  /** Exécutions d'un rapport, plus récentes d'abord (curseur = nombre déjà lu). */
  listRuns(reportId: string, offset: number, limit: number): Promise<RunRow[]>;
  /**
   * Passe à `running` la plus ancienne exécution `queued` (ou celle donnée), sans attente ni
   * double prise (verrou `SKIP LOCKED`) ; `null` s'il n'y en a pas.
   */
  claim(startedAt: Date, id?: string): Promise<RunRow | null>;
  finishRun(id: string, finish: RunFinish, tx: TxClient): Promise<RunRow>;
  insertSection(input: SectionCreate, tx: TxClient): Promise<SectionRow>;
  sections(runId: string): Promise<SectionRow[]>;
  /** Jetons consommés par les exécutions d'un rapport. */
  reportTokens(reportId: string): Promise<number>;
  /** Jetons consommés par les exécutions créées depuis `since`. */
  tokensSince(since: Date): Promise<number>;
}

type Db = Pick<PrismaClient, 'aiDraftRun' | 'aiDraftSection' | '$queryRaw'>;
type Tx = Pick<Prisma.TransactionClient, 'aiDraftRun' | 'aiDraftSection'>;

const toRun = (r: Record<string, unknown>): RunRow => r as unknown as RunRow;
const toSection = (r: Record<string, unknown>): SectionRow => r as unknown as SectionRow;

/** Dépôt PostgreSQL. */
export class PrismaAiDraftStore implements AiDraftStore {
  constructor(private readonly db: Db) {}

  async createRun(input: RunCreate, tx: TxClient): Promise<RunRow> {
    return toRun(await (tx as unknown as Tx).aiDraftRun.create({ data: { ...input } }));
  }

  async getRun(id: string): Promise<RunRow | null> {
    const r = await this.db.aiDraftRun.findUnique({ where: { id } });
    return r ? toRun(r) : null;
  }

  async activeRun(reportId: string): Promise<RunRow | null> {
    const r = await this.db.aiDraftRun.findFirst({
      where: { reportId, state: { in: ['queued', 'running'] } },
      orderBy: { createdAt: 'asc' },
    });
    return r ? toRun(r) : null;
  }

  async listRuns(reportId: string, offset: number, limit: number): Promise<RunRow[]> {
    const rows = await this.db.aiDraftRun.findMany({
      where: { reportId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: offset,
      take: limit,
    });
    return rows.map(toRun);
  }

  async claim(startedAt: Date, id?: string): Promise<RunRow | null> {
    const rows = id
      ? await this.db.$queryRaw<{ id: string }[]>`
          UPDATE ai_draft_run SET state = 'running', started_at = ${startedAt}
           WHERE id = ${id}::uuid AND state = 'queued' RETURNING id`
      : await this.db.$queryRaw<{ id: string }[]>`
          UPDATE ai_draft_run SET state = 'running', started_at = ${startedAt}
           WHERE id = (SELECT id FROM ai_draft_run WHERE state = 'queued'
                        ORDER BY created_at, id FOR UPDATE SKIP LOCKED LIMIT 1)
          RETURNING id`;
    const claimed = rows[0];
    return claimed ? this.getRun(claimed.id) : null;
  }

  async finishRun(id: string, f: RunFinish, tx: TxClient): Promise<RunRow> {
    return toRun(
      await (tx as unknown as Tx).aiDraftRun.update({
        where: { id },
        data: {
          state: f.state,
          ...(f.modelId !== undefined ? { modelId: f.modelId } : {}),
          inputTokens: f.inputTokens,
          outputTokens: f.outputTokens,
          durationMs: f.durationMs,
          failureReason: f.failureReason,
          finishedAt: f.finishedAt,
        },
      }),
    );
  }

  async insertSection(input: SectionCreate, tx: TxClient): Promise<SectionRow> {
    return toSection(
      await (tx as unknown as Tx).aiDraftSection.create({
        data: {
          ...input,
          output: (input.output ?? undefined) as Prisma.InputJsonValue | undefined,
          rejected: input.rejected as unknown as Prisma.InputJsonValue,
          inputs: input.inputs as unknown as Prisma.InputJsonValue,
        },
      }),
    );
  }

  async sections(runId: string): Promise<SectionRow[]> {
    const rows = await this.db.aiDraftSection.findMany({
      where: { runId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toSection);
  }

  async reportTokens(reportId: string): Promise<number> {
    const a = await this.db.aiDraftRun.aggregate({
      where: { reportId },
      _sum: { inputTokens: true, outputTokens: true },
    });
    return (a._sum.inputTokens ?? 0) + (a._sum.outputTokens ?? 0);
  }

  async tokensSince(since: Date): Promise<number> {
    const a = await this.db.aiDraftRun.aggregate({
      where: { createdAt: { gte: since } },
      _sum: { inputTokens: true, outputTokens: true },
    });
    return (a._sum.inputTokens ?? 0) + (a._sum.outputTokens ?? 0);
  }
}
