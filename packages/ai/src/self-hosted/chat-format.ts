/**
 * Adaptateur de format vers une API HTTP de type **chat completions** (`POST <base>/chat/completions`),
 * le format largement adopté par les serveurs d'inférence de modèles ouverts (vLLM, llama.cpp
 * `llama-server`, Ollama, TGI…). Seul ce fichier connaît la forme des requêtes et des réponses.
 *
 * Sous-ensemble utilisé : `model`, `messages[]` (`system`, `user`, `assistant`), `max_tokens`,
 * `temperature`, `stream: false` et, si le serveur l'accepte, `response_format` de type
 * `json_schema`. Réponse lue : `choices[0].message.content`, `choices[0].finish_reason`,
 * `usage.prompt_tokens`, `usage.completion_tokens`, `model`. Aucun outil (`tools`) n'est jamais
 * envoyé : le modèle ne peut agir sur rien (IA-01 §8).
 *
 * La prise en charge exacte de `response_format` varie selon le serveur et sa version : le
 * fournisseur se replie sur une consigne JSON stricte quand le serveur la refuse (mode `auto`).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import type { LlmGenerateRequest, LlmMessage } from '../provider.js';

/** Message au format chat completions. */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** `response_format` de type `json_schema`. */
export interface ChatJsonSchemaFormat {
  type: 'json_schema';
  json_schema: { name: string; schema: Record<string, unknown>; strict: boolean };
}

/** Requête chat completions (sous-ensemble envoyé). */
export interface ChatCompletionRequest {
  model: string;
  messages: ChatMessage[];
  max_tokens: number;
  temperature: number;
  stream: false;
  response_format?: ChatJsonSchemaFormat;
}

/** Réponse chat completions (sous-ensemble lu ; tout champ peut manquer). */
export interface ChatCompletionResponse {
  model?: string;
  choices?: { message?: { role?: string; content?: string | null }; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
}

/** Nom du schéma annoncé au serveur. */
export const JSON_SCHEMA_NAME = 'biovigil_section_output';

/**
 * Schéma JSON d'un schéma zod, ou `undefined` s'il n'est pas représentable. Les raffinements
 * (`refine`) ne sont pas traduits : la validation zod qui suit reste la seule autorité.
 */
export function toJsonSchema(schema: z.ZodType): Record<string, unknown> | undefined {
  try {
    const json = z.toJSONSchema(schema, { unrepresentable: 'any' }) as Record<string, unknown>;
    // Le méta-schéma est inutile au serveur et refusé par certains.
    const { $schema: _ignored, ...rest } = json;
    return rest;
  } catch {
    return undefined;
  }
}

/**
 * Consigne JSON stricte ajoutée au message système : seule garantie de forme quand le serveur
 * n'impose pas le schéma, et rappel utile quand il l'impose.
 */
export function strictJsonInstruction(jsonSchema: Record<string, unknown> | undefined): string {
  const lines = [
    'OUTPUT FORMAT (mandatory): answer with one JSON object only, with no text before or after it and no Markdown code fence.',
  ];
  if (jsonSchema) {
    lines.push(
      `The JSON object must validate against this JSON Schema: ${JSON.stringify(jsonSchema)}`,
    );
  }
  return lines.join('\n');
}

/** Construit la requête chat completions d'une génération. */
export function toChatRequest(
  model: string,
  request: Pick<LlmGenerateRequest<unknown>, 'system' | 'messages'>,
  options: {
    maxTokens: number;
    jsonSchema: Record<string, unknown> | undefined;
    useResponseFormat: boolean;
    /** Échanges de correction ajoutés après les messages d'origine. */
    extra?: readonly LlmMessage[];
  },
): ChatCompletionRequest {
  const system = `${request.system}\n\n${strictJsonInstruction(options.jsonSchema)}`;
  const body: ChatCompletionRequest = {
    model,
    messages: [
      { role: 'system', content: system },
      ...request.messages.map((m) => ({ role: m.role, content: m.content })),
      ...(options.extra ?? []).map((m) => ({ role: m.role, content: m.content })),
    ],
    max_tokens: options.maxTokens,
    // Température nulle : sortie aussi stable que possible (requalification M7).
    temperature: 0,
    stream: false,
  };
  if (options.useResponseFormat && options.jsonSchema) {
    body.response_format = {
      type: 'json_schema',
      json_schema: { name: JSON_SCHEMA_NAME, schema: options.jsonSchema, strict: true },
    };
  }
  return body;
}

/** Texte de la première réponse, ou `undefined`. */
export function chatText(response: ChatCompletionResponse): string | undefined {
  const content = response.choices?.[0]?.message?.content;
  return typeof content === 'string' && content.length > 0 ? content : undefined;
}

/**
 * Message de correction envoyé au modèle après une sortie invalide : chemins et codes d'erreur
 * seulement (aucun texte de source ni de sortie n'y est recopié).
 */
export function repairMessage(problems: readonly string[]): string {
  const list = problems.length > 0 ? problems.join('; ') : 'not a JSON object';
  return [
    `Your previous answer was rejected: it is not valid JSON matching the required schema (${list}).`,
    'Answer again with the corrected JSON object only, with no text before or after it and no Markdown code fence.',
  ].join('\n');
}
