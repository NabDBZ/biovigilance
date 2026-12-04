/**
 * Choix du fournisseur par configuration (`m2.ai.provider`, IA-01 §5.1) : changer d'option =
 * changer la configuration, pas le code. Sans indicateur actif, ou pour un fournisseur non livré
 * (`self_hosted`), toute génération est refusée.
 *
 * @packageDocumentation
 */
import type { AiProviderKind, AiSettings } from '@biovigil/contracts/ai';
import { BedrockErgoProvider } from './bedrock/bedrock-ergo-provider.js';
import type { ConverseClient } from './bedrock/converse-format.js';
import { aiError } from './errors.js';
import { FakeProvider } from './fake-provider.js';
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
      // Point de terminaison privé (option B/C) : non livré au lot L2.
      return new RefusingProvider('self_hosted', 'not_configured');
    case 'disabled':
      return new RefusingProvider('disabled', 'disabled');
  }
}
