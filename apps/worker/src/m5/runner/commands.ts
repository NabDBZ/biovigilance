/**
 * Commandes que le travailleur de M5 adresse à l'API de M5 (décision AM du 2026-11-29 : la
 * logique métier vit dans l'API, le travailleur ordonnance). Elles transitent par la file BullMQ
 * `m5-api`, consommée par le module M5 de l'API (`apps/api/src/m5-regwatch/sources/api-queue.ts`).
 * La forme est reprise côté API en attendant un contrat partagé (`packages/contracts/src/m5`).
 *
 * Aucune PII : les sources de M5 sont publiques ; un téléversement ne porte que l'identifiant de
 * l'utilisateur.
 *
 * @packageDocumentation
 */
import type { RunResult } from './runner.js';

/** File des commandes adressées à l'API de M5. */
export const M5_API_QUEUE = 'm5-api';
/** File des exécutions de connecteurs. */
export const M5_INGESTION_QUEUE = 'm5-ingestion';
/** File des horloges de M5 (lot M5-04). */
export const M5_CLOCKS_QUEUE = 'm5-clocks';

/** Nom d'une file de M5 selon le préfixe du travailleur (`biovigil` : nom nu). */
export function m5QueueName(prefix: string, name: string): string {
  return prefix === 'biovigil' ? name : `${prefix}-${name}`;
}

/** Application d'une exécution par l'API (`IngestionService.applyRun`). */
export interface M5ApplyRunCommand {
  kind: 'apply_run';
  sourceCode: string;
  /** Identifiant réservé de l'exécution (réponse de `POST /sources/:code/run`). */
  runId?: string;
  /** Utilisateur du téléversement (mode dégradé) ; absent pour une exécution du connecteur. */
  actorUserId?: string;
  result: RunResult;
  /** Curseur à conserver (`M5IngestionRun.cursor`) : état des observations. */
  cursor?: { state: Record<string, unknown> };
}

/** Évaluation quotidienne des horloges de norme (famille B, `AuthorizationService.evaluateClocks`). */
export interface M5EvaluateClocksCommand {
  kind: 'evaluate_clocks';
  /** Instant de la passe (ISO 8601 UTC). */
  asOf: string;
}

/** Commande adressée à l'API de M5. */
export type M5ApiCommand = M5ApplyRunCommand | M5EvaluateClocksCommand;

/** Destination des commandes (file `m5-api` en production ; doublure en test). */
export interface M5CommandSink {
  send(command: M5ApiCommand): Promise<void>;
}

/** Doublure : commandes gardées en mémoire. */
export class MemoryCommandSink implements M5CommandSink {
  readonly sent: M5ApiCommand[] = [];
  async send(command: M5ApiCommand): Promise<void> {
    this.sent.push(structuredClone(command));
  }
}
