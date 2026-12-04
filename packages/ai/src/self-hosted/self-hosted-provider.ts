/**
 * Fournisseur **auto-hébergé** (IA-01 §4.2, options B et C) : un modèle ouvert servi par un serveur
 * d'inférence de Biomed (vLLM, llama.cpp, Ollama, TGI…) dans le réseau privé d'Azure Canada Est,
 * par une API HTTP de type « chat completions ». Guide de déploiement :
 * `docs/runbooks/ia-deploiement-modele.md`.
 *
 * **Désactivé tant que la configuration ne l'active pas** : indicateur
 * `m2.ai.asr_drafting.enabled`, `m2.ai.provider = self_hosted`, `m2.ai.model_id`, URL de base dans
 * la liste blanche des hôtes (HTTPS, sauf hôte interne explicitement permis), plafonds de jetons
 * non nuls et, si `m2.ai.self_hosted.require_token`, jeton porteur présent dans l'environnement
 * (`AI_SELF_HOSTED_API_TOKEN`). Sinon, toute génération lève `not_configured` (ou `disabled`)
 * **avant** tout appel réseau.
 *
 * **Fournisseur interne** (`external = false`) : les données restent dans l'infrastructure de
 * Biomed au Québec, donc l'`OutboundGuard` n'exige pas d'autorisation de communication
 * (`TransferGuard`). La liste blanche des types d'entrée et la **détection des PII restent
 * actives** : aucune PII n'est envoyée, même en interne (politique la plus prudente).
 *
 * Sortie structurée : `response_format` de type `json_schema` si le serveur l'accepte (mode
 * `auto` : repli automatique sur une consigne JSON stricte au premier refus 400/422), puis
 * validation zod. Un JSON invalide déclenche au plus `json_repair_attempts` demandes de correction,
 * puis l'erreur `invalid_output` (la section est alors « à rédiger manuellement »).
 *
 * Journaux : hôte, statut, tentatives, durée et jetons seulement ; jamais le contenu des requêtes
 * ou des réponses, ni le jeton, ni l'URL complète.
 *
 * @packageDocumentation
 */
import type { AiSettings } from '@biovigil/contracts/ai';
import { createStructuredLogger, type StructuredLogger } from '@biovigil/security';
import { extractJson } from '../bedrock/converse-format.js';
import { aiError } from '../errors.js';
import type {
  LlmGenerateRequest,
  LlmGenerateResult,
  LlmMessage,
  LlmProvider,
} from '../provider.js';
import {
  chatText,
  repairMessage,
  toChatRequest,
  toJsonSchema,
  type ChatCompletionResponse,
} from './chat-format.js';
import { resolveChatEndpoint, type ResolvedEndpoint } from './endpoint-policy.js';

/** Sous-ensemble de `fetch` utilisé (injecté ; faux serveur en test). */
export type FetchLike = (
  url: string,
  init: {
    method: 'POST';
    headers: Record<string, string>;
    body: string;
    signal: AbortSignal;
    redirect: 'error';
  },
) => Promise<{ status: number; text(): Promise<string> }>;

/** Dépendances du fournisseur auto-hébergé. */
export interface SelfHostedProviderDeps {
  settings: AiSettings;
  /** Jeton porteur (environnement, `AI_SELF_HOSTED_API_TOKEN`) ; jamais journalisé. */
  token?: string;
  /** `fetch` injecté ; défaut : `globalThis.fetch`. */
  fetch?: FetchLike;
  logger?: StructuredLogger;
  /** Horloge monotone en millisecondes (tests). */
  now?: () => number;
  /** Attente entre deux reprises (tests) ; défaut : 500 ms × 2^n. */
  sleep?: (ms: number) => Promise<void>;
}

/** Taille maximale d'une réponse HTTP lue (octets, approximation par caractères). */
const MAX_RESPONSE_CHARS = 4_000_000;

/** Ce qui manque à la configuration du fournisseur auto-hébergé (liste vide = configuré). */
export function selfHostedConfigurationGaps(settings: AiSettings, hasToken: boolean): string[] {
  const gaps: string[] = [];
  if (settings.provider !== 'self_hosted') gaps.push('provider');
  if (!settings.modelId) gaps.push('model');
  const endpoint = resolveChatEndpoint({
    baseUrl: settings.selfHostedBaseUrl,
    allowedHosts: settings.selfHostedAllowedHosts,
    privateHttpHosts: settings.selfHostedPrivateHttpHosts,
  });
  if (!endpoint.ok) gaps.push(endpoint.problem);
  if (settings.maxTokensPerReport <= 0) gaps.push('max_tokens_per_report');
  if (settings.maxTokensPerMonth <= 0) gaps.push('max_tokens_per_month');
  if (settings.selfHostedMaxOutputTokens <= 0) gaps.push('max_output_tokens');
  if (settings.selfHostedRequireToken && !hasToken) gaps.push('token');
  return gaps;
}

/** Échec d'une tentative HTTP. */
type HttpFailure =
  | { kind: 'transient'; status?: number; error?: string }
  | { kind: 'response_format_rejected'; status: number }
  | { kind: 'fatal'; status?: number; error?: string };

class HttpAttemptError extends Error {
  constructor(readonly failure: HttpFailure) {
    super('self_hosted_http_failure');
  }
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Modèle ouvert servi par un serveur d'inférence interne (API chat completions). */
export class SelfHostedProvider implements LlmProvider {
  readonly kind = 'self_hosted' as const;
  /** Interne : infrastructure de Biomed au Québec (pas de TransferGuard ; PII toujours refusées). */
  readonly external = false;
  private readonly fetchImpl: FetchLike | undefined;
  private readonly log: StructuredLogger;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  /** Mode `auto` : passe à faux au premier refus de `response_format` par le serveur. */
  private responseFormatSupported = true;

  constructor(private readonly deps: SelfHostedProviderDeps) {
    this.fetchImpl =
      deps.fetch ??
      (typeof globalThis.fetch === 'function'
        ? (globalThis.fetch.bind(globalThis) as unknown as FetchLike)
        : undefined);
    this.log = (deps.logger ?? createStructuredLogger()).child({ component: 'ai.self_hosted' });
    this.now = deps.now ?? (() => performance.now());
    this.sleep = deps.sleep ?? defaultSleep;
  }

  /** Vrai si toutes les conditions d'activation sont réunies. */
  isConfigured(): boolean {
    return (
      this.deps.settings.enabled &&
      !!this.fetchImpl &&
      selfHostedConfigurationGaps(this.deps.settings, !!this.deps.token).length === 0
    );
  }

  async generate<T>(request: LlmGenerateRequest<T>): Promise<LlmGenerateResult<T>> {
    const s = this.deps.settings;
    if (!s.enabled) throw aiError('disabled', { provider: 'self_hosted' });
    const gaps = selfHostedConfigurationGaps(s, !!this.deps.token);
    if (!this.fetchImpl) gaps.push('fetch');
    const resolved = resolveChatEndpoint({
      baseUrl: s.selfHostedBaseUrl,
      allowedHosts: s.selfHostedAllowedHosts,
      privateHttpHosts: s.selfHostedPrivateHttpHosts,
    });
    if (gaps.length > 0 || !resolved.ok) {
      this.log.warn('ai.self_hosted.not_configured', { missing: gaps });
      throw aiError('not_configured', { provider: 'self_hosted', missing: gaps });
    }
    if (request.maxOutputTokens > s.maxTokensPerReport) {
      throw aiError('token_cap_exceeded', {
        provider: 'self_hosted',
        maxOutputTokens: request.maxOutputTokens,
        maxTokensPerReport: s.maxTokensPerReport,
      });
    }
    const endpoint = resolved.endpoint;
    const maxTokens = Math.min(request.maxOutputTokens, s.selfHostedMaxOutputTokens);
    // Schéma JSON : imposé par `response_format` si le serveur l'accepte, et rappelé en consigne.
    const jsonSchema = toJsonSchema(request.schema);
    const started = this.now();
    const usage = { inputTokens: 0, outputTokens: 0 };
    const extra: LlmMessage[] = [];
    const maxAttempts = 1 + s.selfHostedJsonRepairAttempts;
    let lastPaths: string[] = [];
    let lastFinish: string | null = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const response = await this.send(endpoint, request, {
        maxTokens,
        jsonSchema,
        extra,
      });
      usage.inputTokens += response.usage?.prompt_tokens ?? 0;
      usage.outputTokens += response.usage?.completion_tokens ?? 0;
      lastFinish = response.choices?.[0]?.finish_reason ?? null;
      if (response.model && response.model !== s.modelId) {
        // Le serveur sert un autre modèle que celui qualifié : signalé (noms seulement).
        this.log.warn('ai.self_hosted.model_mismatch', {
          configured: s.modelId,
          served: response.model.slice(0, 200),
        });
      }
      const text = chatText(response);
      let json: unknown;
      try {
        json = text === undefined ? undefined : extractJson(text);
      } catch {
        json = undefined;
      }
      const parsed = request.schema.safeParse(json);
      if (parsed.success) {
        return {
          output: parsed.data,
          usage,
          modelId: s.modelId,
          latencyMs: Math.max(0, Math.round(this.now() - started)),
        };
      }
      // Chemins et codes seulement, jamais le texte produit.
      lastPaths =
        json === undefined
          ? ['(json)']
          : parsed.error.issues.slice(0, 10).map((i) => i.path.join('.') || '(racine)');
      const problems =
        json === undefined
          ? ['the answer is not parseable JSON']
          : parsed.error.issues
              .slice(0, 10)
              .map((i) => `${i.path.join('.') || '(root)'}: ${i.code}`);
      this.log.warn('ai.self_hosted.invalid_output', {
        host: endpoint.host,
        attempt,
        maxAttempts,
        finishReason: lastFinish,
        paths: lastPaths,
      });
      if (attempt < maxAttempts) {
        extra.push(
          { role: 'assistant', content: text ?? '' },
          { role: 'user', content: repairMessage(problems) },
        );
      }
    }
    throw aiError('invalid_output', {
      provider: 'self_hosted',
      attempts: maxAttempts,
      finishReason: lastFinish,
      paths: lastPaths,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
    });
  }

  /** Un appel HTTP, avec reprises bornées des erreurs transitoires. */
  private async send<T>(
    endpoint: ResolvedEndpoint,
    request: LlmGenerateRequest<T>,
    options: {
      maxTokens: number;
      jsonSchema: Record<string, unknown> | undefined;
      extra: LlmMessage[];
    },
  ): Promise<ChatCompletionResponse> {
    const s = this.deps.settings;
    const maxRetries = s.selfHostedMaxRetries;
    for (let retry = 0; ; retry += 1) {
      const useResponseFormat =
        s.selfHostedResponseFormat === 'json_schema' ||
        (s.selfHostedResponseFormat === 'auto' && this.responseFormatSupported);
      const body = toChatRequest(s.modelId, request, {
        maxTokens: options.maxTokens,
        jsonSchema: options.jsonSchema,
        useResponseFormat,
        extra: options.extra,
      });
      try {
        return await this.post(endpoint, JSON.stringify(body), request.signal, retry);
      } catch (error) {
        if (!(error instanceof HttpAttemptError)) throw error;
        const f = error.failure;
        if (f.kind === 'response_format_rejected') {
          if (s.selfHostedResponseFormat === 'auto' && useResponseFormat && options.jsonSchema) {
            // Serveur sans `response_format` json_schema : repli sur la consigne JSON stricte.
            this.responseFormatSupported = false;
            this.log.warn('ai.self_hosted.response_format_fallback', {
              host: endpoint.host,
              status: f.status,
            });
            retry -= 1; // le repli ne consomme pas de reprise
            continue;
          }
          throw aiError('provider_failure', {
            provider: 'self_hosted',
            status: f.status,
            problem: useResponseFormat ? 'response_format_rejected' : 'bad_request',
          });
        }
        if (f.kind === 'transient' && retry < maxRetries) {
          this.log.warn('ai.self_hosted.retry', {
            host: endpoint.host,
            retry: retry + 1,
            maxRetries,
            ...(f.status === undefined ? {} : { status: f.status }),
            ...(f.error === undefined ? {} : { error: f.error }),
          });
          await this.sleep(500 * 2 ** retry);
          continue;
        }
        this.log.error('ai.self_hosted.failure', {
          host: endpoint.host,
          retries: retry,
          ...(f.status === undefined ? {} : { status: f.status }),
          ...(f.error === undefined ? {} : { error: f.error }),
        });
        throw aiError('provider_failure', {
          provider: 'self_hosted',
          retries: retry,
          ...(f.status === undefined ? {} : { status: f.status }),
          ...(f.error === undefined ? {} : { error: f.error }),
        });
      }
    }
  }

  /** Une tentative HTTP (délai propre à la tentative). */
  private async post(
    endpoint: ResolvedEndpoint,
    body: string,
    outer: AbortSignal | undefined,
    retry: number,
  ): Promise<ChatCompletionResponse> {
    const s = this.deps.settings;
    if (outer?.aborted) throw new HttpAttemptError({ kind: 'fatal', error: 'aborted' });
    const fetchImpl = this.fetchImpl;
    if (!fetchImpl) throw new HttpAttemptError({ kind: 'fatal', error: 'fetch' });
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, s.selfHostedTimeoutMs);
    const onAbort = () => controller.abort();
    outer?.addEventListener('abort', onAbort, { once: true });
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      accept: 'application/json',
    };
    if (this.deps.token) headers['authorization'] = `Bearer ${this.deps.token}`;
    const started = this.now();
    try {
      let res: { status: number; text(): Promise<string> };
      try {
        res = await fetchImpl(endpoint.url, {
          method: 'POST',
          headers,
          body,
          signal: controller.signal,
          redirect: 'error',
        });
      } catch (error) {
        if (timedOut) throw new HttpAttemptError({ kind: 'transient', error: 'timeout' });
        if (outer?.aborted) throw new HttpAttemptError({ kind: 'fatal', error: 'aborted' });
        // Le message d'une erreur réseau peut citer l'URL : seul son nom est gardé.
        throw new HttpAttemptError({
          kind: 'transient',
          error: error instanceof Error ? error.name : 'unknown',
        });
      }
      let text: string;
      try {
        text = await res.text();
      } catch {
        if (timedOut) throw new HttpAttemptError({ kind: 'transient', error: 'timeout' });
        throw new HttpAttemptError({ kind: 'transient', error: 'read_failed' });
      }
      const latencyMs = Math.max(0, Math.round(this.now() - started));
      const status = res.status;
      if (status >= 200 && status < 300) {
        if (text.length > MAX_RESPONSE_CHARS) {
          throw new HttpAttemptError({ kind: 'fatal', status, error: 'response_too_large' });
        }
        let parsed: ChatCompletionResponse;
        try {
          parsed = JSON.parse(text) as ChatCompletionResponse;
        } catch {
          throw new HttpAttemptError({ kind: 'fatal', status, error: 'invalid_response' });
        }
        this.log.info('ai.self_hosted.response', {
          host: endpoint.host,
          status,
          retry,
          latencyMs,
          promptTokens: parsed.usage?.prompt_tokens ?? null,
          completionTokens: parsed.usage?.completion_tokens ?? null,
          finishReason: parsed.choices?.[0]?.finish_reason ?? null,
        });
        return parsed;
      }
      this.log.warn('ai.self_hosted.http_status', {
        host: endpoint.host,
        status,
        retry,
        latencyMs,
      });
      if (status === 400 || status === 422) {
        throw new HttpAttemptError({ kind: 'response_format_rejected', status });
      }
      if (status === 408 || status === 429 || status >= 500) {
        throw new HttpAttemptError({ kind: 'transient', status });
      }
      throw new HttpAttemptError({
        kind: 'fatal',
        status,
        ...(status === 401 || status === 403 ? { error: 'unauthorized' } : {}),
      });
    } finally {
      clearTimeout(timer);
      outer?.removeEventListener('abort', onAbort);
    }
  }
}
