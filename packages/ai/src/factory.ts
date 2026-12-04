/**
 * Choix du fournisseur par configuration (`m2.ai.provider`, IA-01 §5.1) : changer d'option =
 * changer la configuration, pas le code. Sans indicateur actif, toute génération est refusée ; un
 * fournisseur incomplètement configuré refuse lui-même (`not_configured`) avant tout appel.
 *
 * @packageDocumentation
 */
import type { AiProviderKind, AiSettings } from '@biovigil/contracts/ai';
import { BedrockErgoProvider } from './bedrock/bedrock-ergo-provider.js';
import type { ConverseClient } from './bedrock/converse-format.js';
import { aiError } from './errors.js';
import { FakeProvider } from './fake-provider.js';
import { SelfHostedProvider, type FetchLike } from './self-hosted/self-hosted-provider.js';
import type { StructuredLogger } from '@biovigil/security';
import type { LlmGenerateRequest, LlmGenerateResult, LlmProvider } from './provider.js';

/** Fournisseur refusant toute génération (motif `disabled` ou `not_configured`). */
export class RefusingProvider implements LlmProvider {
  readonly external = false;

  constructor(
    readonly kind: AiProviderKind,
    private readonly reason: 'disabled' | 'not_configured',
  ) {}

  generate<T>(_request: LlmGenerateRequest<T>): Promise<LlmGenerateResult<T>> {
    return Promise.reject(aiError(this.reason, { provider: this.kind }));
  }
}

/** Dépendances optionnelles des fournisseurs. */
export interface ProviderFactoryDeps {
  bedrockClient?: ConverseClient;
  /** Jeton porteur du serveur auto-hébergé (`loadAiEnv().AI_SELF_HOSTED_API_TOKEN`). */
  selfHostedToken?: string;
  /** `fetch` du fournisseur auto-hébergé (tests) ; défaut : `globalThis.fetch`. */
  fetch?: FetchLike;
  logger?: StructuredLogger;
}

/** Fournisseur correspondant à la configuration. */
export function createLlmProvider(
  settings: AiSettings,
  deps: ProviderFactoryDeps = {},
): LlmProvider {
  if (!settings.enabled) return new RefusingProvider(settings.provider, 'disabled');
  switch (settings.provider) {
    case 'fake':
      return new FakeProvider();
    case 'bedrock':
      return new BedrockErgoProvider({
        settings,
        ...(deps.bedrockClient ? { client: deps.bedrockClient } : {}),
      });
    case 'self_hosted':
      // Point de terminaison privé (options B/C) : `docs/runbooks/ia-deploiement-modele.md`.
      return new SelfHostedProvider({
        settings,
        ...(deps.selfHostedToken ? { token: deps.selfHostedToken } : {}),
        ...(deps.fetch ? { fetch: deps.fetch } : {}),
        ...(deps.logger ? { logger: deps.logger } : {}),
      });
    case 'disabled':
      return new RefusingProvider('disabled', 'disabled');
  }
}
