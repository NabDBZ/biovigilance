/**
 * Fournisseur « Ergo sur Amazon Bedrock » (IA-01 §4, D1 option A) — **désactivé tant que la
 * configuration ne l'active pas** : indicateur `m2.ai.asr_drafting.enabled`, `m2.ai.provider = bedrock`,
 * identifiant de modèle ou profil d'inférence, région, plafonds de jetons non nuls et client
 * Converse injecté. Sinon, toute génération lève `not_configured` (ou `disabled`) **avant** tout
 * appel. Aucune valeur de modèle, de région ni de prix n'est codée ici (QO-IA-01).
 *
 * Le paquet doit avoir passé l'`OutboundGuard` (liste blanche, PII, TransferGuard) : ce
 * fournisseur est `external`.
 *
 * @packageDocumentation
 */
import type { AiSettings } from '@biovigil/contracts/ai';
import { BiovigilError } from '@biovigil/contracts';
import { aiError } from '../errors.js';
import type { LlmGenerateRequest, LlmGenerateResult, LlmProvider } from '../provider.js';
import {
  converseText,
  extractJson,
  toConverseRequest,
  type ConverseClient,
  type ConverseRequest,
  type ConverseResponse,
} from './converse-format.js';

/** Client par défaut : lève « non configuré » (aucun SDK ni réseau ; QO-IA-01). */
export class UnconfiguredConverseClient implements ConverseClient {
  converse(): Promise<ConverseResponse> {
    return Promise.reject(aiError('not_configured', { provider: 'bedrock', missing: 'client' }));
  }
}

/** Dépendances du fournisseur Bedrock. */
export interface BedrockErgoProviderDeps {
  settings: AiSettings;
  /** Client Converse (faux client en test) ; défaut : {@link UnconfiguredConverseClient}. */
  client?: ConverseClient;
  /** Horloge monotone en millisecondes (tests). */
  now?: () => number;
}

/** Ce qui manque à la configuration de Bedrock (liste vide = configuré). */
export function bedrockConfigurationGaps(settings: AiSettings, hasClient: boolean): string[] {
  const gaps: string[] = [];
  if (settings.provider !== 'bedrock') gaps.push('provider');
  if (!settings.modelId && !settings.inferenceProfile) gaps.push('model');
  if (!settings.region) gaps.push('region');
  if (settings.maxTokensPerReport <= 0) gaps.push('max_tokens_per_report');
  if (settings.maxTokensPerMonth <= 0) gaps.push('max_tokens_per_month');
  if (!hasClient) gaps.push('client');
  return gaps;
}

/** Ergo sur Amazon Bedrock, par l'API Converse générique. */
export class BedrockErgoProvider implements LlmProvider {
  readonly kind = 'bedrock' as const;
  readonly external = true;
  private readonly client: ConverseClient | undefined;
  private readonly now: () => number;

  constructor(private readonly deps: BedrockErgoProviderDeps) {
    this.client = deps.client;
    this.now = deps.now ?? (() => performance.now());
  }

  /** Vrai si toutes les conditions d'activation sont réunies. */
  isConfigured(): boolean {
    return (
      this.deps.settings.enabled &&
      bedrockConfigurationGaps(this.deps.settings, !!this.client).length === 0
    );
  }

  async generate<T>(request: LlmGenerateRequest<T>): Promise<LlmGenerateResult<T>> {
    const s = this.deps.settings;
    if (!s.enabled) throw aiError('disabled', { provider: 'bedrock' });
    const gaps = bedrockConfigurationGaps(s, !!this.client);
    if (gaps.length > 0 || !this.client) {
      throw aiError('not_configured', { provider: 'bedrock', missing: gaps });
    }
    if (request.maxOutputTokens > s.maxTokensPerReport) {
      throw aiError('token_cap_exceeded', {
        provider: 'bedrock',
        maxOutputTokens: request.maxOutputTokens,
        maxTokensPerReport: s.maxTokensPerReport,
      });
    }
    // Un profil d'inférence se passe comme identifiant de modèle à Converse.
    const modelId = s.inferenceProfile || s.modelId;
    const converseRequest: ConverseRequest = toConverseRequest(modelId, request);
    const started = this.now();
    let response: ConverseResponse;
    try {
      response = await this.client.converse(
        converseRequest,
        request.signal ? { signal: request.signal } : undefined,
      );
    } catch (error) {
      if (error instanceof BiovigilError) throw error;
      // Le message d'une erreur du SDK peut citer la requête : seul son nom est gardé.
      throw aiError('provider_failure', {
        provider: 'bedrock',
        error: error instanceof Error ? error.name : 'unknown',
      });
    }
    const latencyMs = Math.max(0, Math.round(this.now() - started));
    const text = converseText(response);
    let json: unknown;
    try {
      json = text === undefined ? undefined : extractJson(text);
    } catch {
      json = undefined;
    }
    const parsed = request.schema.safeParse(json);
    if (!parsed.success) {
      throw aiError('invalid_output', {
        provider: 'bedrock',
        stopReason: response.stopReason ?? null,
        // Chemins seulement, jamais le texte produit.
        paths: parsed.error.issues.slice(0, 10).map((i) => i.path.join('.') || '(racine)'),
      });
    }
    return {
      output: parsed.data,
      usage: {
        inputTokens: response.usage?.inputTokens ?? 0,
        outputTokens: response.usage?.outputTokens ?? 0,
      },
      modelId,
      latencyMs: response.metrics?.latencyMs ?? latencyMs,
    };
  }
}
