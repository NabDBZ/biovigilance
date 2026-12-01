/**
 * Files BullMQ entre l'API et le travailleur de M5 (décision AM du 2026-11-29 : la logique
 * métier vit dans l'API, le travailleur ordonnance) :
 *
 * - `m5-api` (consommée ici) : commandes du travailleur — `apply_run` (application d'une
 *   exécution de connecteur, `IngestionService.applyRun`) et `evaluate_clocks` (horloges de
 *   norme, `AuthorizationService.evaluateClocks`, lot M5-04) ;
 * - `m5-ingestion` (alimentée ici) : exécutions manuelles et téléversements (mode dégradé).
 *
 * La forme des commandes reprend `apps/worker/src/m5/runner/commands.ts` (en attendant un
 * contrat partagé dans `packages/contracts/src/m5`).
 *
 * @packageDocumentation
 */
import { randomUUID } from 'node:crypto';
import type { RequestContext, UUID } from '@biovigil/contracts';
import type { M5Services } from '../services.js';
import type { IngestionRunInput } from './ingestion.service.js';
import type { M5IngestionDispatcher, M5IngestionJobInput } from './source.service.js';

/** File des commandes du travailleur. */
export const M5_API_QUEUE = 'm5-api';
/** File des exécutions de connecteurs (travailleur). */
export const M5_INGESTION_QUEUE = 'm5-ingestion';

/** Nom d'une file selon le préfixe (`biovigil` : nom nu, comme le travailleur). */
export function m5QueueName(prefix: string, name: string): string {
  return prefix === 'biovigil' ? name : `${prefix}-${name}`;
}

/** Commande du travailleur. */
export type M5ApiCommand =
  | {
      kind: 'apply_run';
      sourceCode: string;
      runId?: string;
      actorUserId?: string;
      result: IngestionRunInput;
      cursor?: { state: Record<string, unknown> };
    }
  | { kind: 'evaluate_clocks'; asOf: string };

/** Contexte d'un utilisateur ayant téléversé un fichier (permission contrôlée à la demande). */
function uploaderContext(system: RequestContext, userId: string): RequestContext {
  return {
    ...system,
    actor: { kind: 'user', id: userId as UUID, roles: [], permissions: new Set() },
    correlationId: `m5:upload:${randomUUID()}`,
  };
}

/** Traite une commande du travailleur. */
export async function handleM5Command(
  services: Pick<M5Services, 'ingestion' | 'authorizations'>,
  systemContext: () => RequestContext,
  command: M5ApiCommand,
): Promise<void> {
  const system = systemContext();
  if (command.kind === 'evaluate_clocks') {
    await services.authorizations.evaluateClocks(system);
    return;
  }
  const uploader = command.result.trigger === 'upload' ? command.actorUserId : undefined;
  const upload = Boolean(uploader);
  await services.ingestion.applyRun(
    uploader ? uploaderContext(system, uploader) : system,
    command.sourceCode,
    command.result,
    {
      ...(command.runId ? { runId: command.runId } : {}),
      ...(command.cursor ? { cursor: command.cursor } : {}),
      ...(upload ? { preauthorized: true } : {}),
    },
  );
}

/**
 * Pilote de files (BullMQ en production). `apps/api` ne dépend pas encore de `bullmq` : le pilote
 * est fourni par l'assemblage (demande de contrat `2026-11-29-m5-files-api.md`).
 */
export interface M5QueueDriver {
  queue<T>(name: string): { add(name: string, data: T): Promise<unknown>; close(): Promise<void> };
  worker<T>(name: string, handler: (data: T) => Promise<void>): { close(): Promise<void> };
}

/** Options des files de M5 dans l'API. */
export interface M5QueueOptions {
  driver: M5QueueDriver;
  /** Préfixe des files (défaut `biovigil`). */
  prefix?: string;
}

/** Consommateur de la file `m5-api` (hébergé par le processus API). */
export class M5ApiCommandConsumer {
  private worker?: { close(): Promise<void> };

  constructor(
    private readonly services: Pick<M5Services, 'ingestion' | 'authorizations'>,
    private readonly systemContext: () => RequestContext,
    private readonly opts: M5QueueOptions,
  ) {}

  start(): void {
    this.worker = this.opts.driver.worker<M5ApiCommand>(
      m5QueueName(this.opts.prefix ?? 'biovigil', M5_API_QUEUE),
      (command) => handleM5Command(this.services, this.systemContext, command),
    );
  }

  async close(): Promise<void> {
    await this.worker?.close();
  }
}

/** Mise en file des exécutions manuelles et téléversements (`m5-ingestion`). */
export class QueueIngestionDispatcher implements M5IngestionDispatcher {
  private readonly queue: ReturnType<M5QueueDriver['queue']>;

  constructor(opts: M5QueueOptions) {
    this.queue = opts.driver.queue<M5IngestionJobInput>(
      m5QueueName(opts.prefix ?? 'biovigil', M5_INGESTION_QUEUE),
    );
  }

  async dispatch(job: M5IngestionJobInput): Promise<void> {
    await this.queue.add('ingest', job);
  }

  async close(): Promise<void> {
    await this.queue.close();
  }
}
