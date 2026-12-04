/**
 * File `m2.ai_draft` (IA-01 lot L4) : le travailleur ordonnance la génération assistée des
 * sections du RSA, l'API l'exécute (`POST /api/v1/m2/ai-drafts/process`, compte de service ;
 * même principe que `api-jobs.ts`). Chaque passage réclame au plus quelques exécutions `queued`
 * (`FOR UPDATE SKIP LOCKED` côté API) ; le corps de réponse ne porte que des compteurs.
 *
 * @packageDocumentation
 */
import { AI_DRAFT_QUEUE, AI_DRAFT_ROUTES, type AiDraftProcessResult } from '@biovigil/contracts/ai';
import { M2RepeatQueue, type M2RepeatQueueOptions } from './api-jobs.js';

export { AI_DRAFT_QUEUE };

/** Intervalle par défaut entre deux passages (30 s : une demande attend au plus un cycle). */
export const AI_DRAFT_EVERY_MS = 30_000;

/** Chemin de la route de traitement (contrat). */
export const AI_DRAFT_PROCESS_PATH =
  AI_DRAFT_ROUTES.find((r) => r.operationId === 'aiProcessDrafts')?.path ??
  '/api/v1/m2/ai-drafts/process';

/** Erreur d'appel (statut et code d'erreur seulement, jamais le corps). */
export class AiDraftProcessError extends Error {
  constructor(
    readonly status: number,
    readonly code?: string,
  ) {
    super(`m2.ai_draft : HTTP ${status}${code ? ` ${code}` : ''}`);
  }
}

/** Options du client. */
export interface AiDraftClientOptions {
  baseUrl: string;
  /** Jeton du compte de service du travailleur (jamais journalisé). */
  token: string;
  fetch?: typeof fetch;
  /** Délai maximal d'un appel (ms) ; la génération peut durer plusieurs minutes. */
  timeoutMs?: number;
}

/** Client HTTP de la route de traitement. */
export class AiDraftClient {
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly opts: AiDraftClientOptions) {
    this.fetchImpl = opts.fetch ?? fetch;
  }

  async process(): Promise<AiDraftProcessResult> {
    const res = await this.fetchImpl(new URL(AI_DRAFT_PROCESS_PATH, this.opts.baseUrl), {
      method: 'POST',
      headers: { authorization: `Bearer ${this.opts.token}`, accept: 'application/json' },
      signal: AbortSignal.timeout(this.opts.timeoutMs ?? 900_000),
    });
    if (!res.ok) {
      let code: string | undefined;
      try {
        code = ((await res.json()) as { code?: string }).code;
      } catch {
        code = undefined;
      }
      throw new AiDraftProcessError(res.status, code);
    }
    return (await res.json()) as AiDraftProcessResult;
  }
}

/** File répétée `m2.ai_draft` (concurrence 1). */
export function aiDraftQueue(
  opts: Omit<M2RepeatQueueOptions, 'run' | 'schedulerId' | 'queueName'> & {
    client: AiDraftClient;
    queueName?: string;
  },
): M2RepeatQueue {
  const { client, queueName = AI_DRAFT_QUEUE, ...rest } = opts;
  return new M2RepeatQueue({
    ...rest,
    queueName,
    schedulerId: `${AI_DRAFT_QUEUE}-tick`,
    run: () => client.process(),
  });
}
