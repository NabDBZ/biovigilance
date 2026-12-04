/**
 * Adaptateur de format vers l'API **Converse** générique d'Amazon Bedrock (IA-01 §4, option A).
 *
 * Seul ce fichier connaît la forme des requêtes et réponses du fournisseur. Il suit la forme
 * générique de Converse (`modelId`, `system[].text`, `messages[].content[].text`,
 * `inferenceConfig.maxTokens` ; réponse `output.message.content[].text`, `usage`, `metrics`) et
 * n'utilise **ni outils ni sortie structurée native** : le JSON est demandé en texte, puis validé
 * par le schéma zod.
 *
 * TODO(QO-IA-01) : confirmer sur la fiche Bedrock officielle du modèle Ergo (pages AWS non
 * accessibles lors du lot L2) : prise en charge de Converse, du message système, de la sortie
 * structurée et des paramètres d'inférence ; identifiant ou profil d'inférence ; région. Tant que
 * ce n'est pas confirmé, aucun client réel n'est branché (`UnconfiguredConverseClient`).
 *
 * @packageDocumentation
 */
import type { LlmGenerateRequest } from '../provider.js';

/** Requête Converse (sous-ensemble utilisé). */
export interface ConverseRequest {
  modelId: string;
  system: { text: string }[];
  messages: { role: 'user' | 'assistant'; content: { text: string }[] }[];
  inferenceConfig: { maxTokens: number; temperature: number };
}

/** Réponse Converse (sous-ensemble lu). */
export interface ConverseResponse {
  output?: { message?: { role?: string; content?: { text?: string }[] } };
  stopReason?: string;
  usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number };
  metrics?: { latencyMs?: number };
}

/**
 * Client Converse injecté. En production, il enveloppera `ConverseCommand` du SDK
 * `@aws-sdk/client-bedrock-runtime` (version exacte épinglée, `pnpm audit` vérifié) une fois
 * QO-IA-01 et QO-IA-02 tranchées ; dans les tests, un faux client.
 */
export interface ConverseClient {
  converse(request: ConverseRequest, options?: { signal?: AbortSignal }): Promise<ConverseResponse>;
}

/** Construit la requête Converse d'une génération. */
export function toConverseRequest(
  modelId: string,
  request: Pick<LlmGenerateRequest<unknown>, 'system' | 'messages' | 'maxOutputTokens'>,
): ConverseRequest {
  return {
    modelId,
    system: [{ text: request.system }],
    messages: request.messages.map((m) => ({ role: m.role, content: [{ text: m.content }] })),
    // Température nulle : sortie aussi stable que possible (requalification M7).
    inferenceConfig: { maxTokens: request.maxOutputTokens, temperature: 0 },
  };
}

/** Texte de la réponse (concaténation des blocs texte), ou `undefined`. */
export function converseText(response: ConverseResponse): string | undefined {
  const parts = response.output?.message?.content ?? [];
  const text = parts.map((p) => p.text ?? '').join('');
  return text.length > 0 ? text : undefined;
}

/** Extrait le JSON d'un texte de modèle (accepte une clôture Markdown ```json … ```). */
export function extractJson(text: string): unknown {
  const fenced = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/.exec(text);
  return JSON.parse(fenced ? (fenced[1] ?? '') : text.trim());
}
