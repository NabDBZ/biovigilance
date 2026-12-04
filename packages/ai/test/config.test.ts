// Configuration de l'IA : registre (valeurs prudentes par défaut), interrupteur d'environnement,
// choix du fournisseur par configuration.
import type { JsonValue } from '@biovigil/contracts';
import { AI_PRUDENT_SETTINGS } from '@biovigil/contracts/ai';
import { describe, expect, it } from 'vitest';
import {
  aiErrorReason,
  createLlmProvider,
  FakeProvider,
  loadAiEnv,
  loadAiSettings,
  type AiSettingsReader,
} from '../src/index.js';

const registry = (values: Record<string, JsonValue>, flag?: boolean): AiSettingsReader => ({
  flag: (key) =>
    key === 'm2.ai.asr_drafting.enabled' && flag !== undefined
      ? Promise.resolve(flag)
      : Promise.reject(new Error('unknown key')),
  value: (key) =>
    key in values
      ? Promise.resolve(values[key] as JsonValue)
      : Promise.reject(new Error('unknown')),
});

describe('loadAiSettings', () => {
  it('REQ-IA-001 registre vide : valeurs prudentes (tout désactivé)', async () => {
    const { settings, fallbacks } = await loadAiSettings(registry({}));
    expect(settings).toEqual(AI_PRUDENT_SETTINGS);
    expect(fallbacks).toContain('m2.ai.asr_drafting.enabled');
    expect(fallbacks).toContain('m2.ai.provider');
  });

  it('REQ-IA-001 valeurs approuvées lues ; valeur invalide ramenée à sa valeur prudente', async () => {
    const { settings, fallbacks } = await loadAiSettings(
      registry(
        {
          'm2.ai.provider': 'fake',
          'm2.ai.tokens.max_per_report': 5000,
          'm2.ai.tokens.max_per_month': -3,
          'm2.ai.verifier.max_rejected_sentence_ratio': 0.1,
          'm2.ai.bedrock.region': 'not a region',
        },
        true,
      ),
    );
    expect(settings.enabled).toBe(true);
    expect(settings.provider).toBe('fake');
    expect(settings.maxTokensPerReport).toBe(5000);
    expect(settings.maxTokensPerMonth).toBe(0);
    expect(settings.maxRejectedSentenceRatio).toBe(0.1);
    expect(settings.region).toBe('');
    expect(fallbacks).toEqual(
      expect.arrayContaining(['m2.ai.tokens.max_per_month', 'm2.ai.bedrock.region']),
    );
  });

  it('REQ-IA-001 interrupteur d’environnement : coupe l’IA quelle que soit la configuration', async () => {
    const env = loadAiEnv({ AI_DRAFTING_KILL_SWITCH: 'true' });
    const { settings } = await loadAiSettings(registry({ 'm2.ai.provider': 'fake' }, true), env);
    expect(settings.enabled).toBe(false);
    expect(loadAiEnv({}).AI_DRAFTING_KILL_SWITCH).toBe(false);
    expect(() => loadAiEnv({ AI_DRAFTING_KILL_SWITCH: 'yes' })).toThrow(/AI_DRAFTING_KILL_SWITCH/);
  });
});

describe('createLlmProvider', () => {
  it('désactivé par défaut ; `fake` si activé ; `self_hosted` non configuré ; Bedrock sans client refusé', async () => {
    const disabled = createLlmProvider(AI_PRUDENT_SETTINGS);
    expect(
      aiErrorReason(
        await disabled
          .generate({ system: 's', messages: [], schema: {} as never, maxOutputTokens: 1 })
          .catch((e: unknown) => e),
      ),
    ).toBe('disabled');
    expect(
      createLlmProvider({ ...AI_PRUDENT_SETTINGS, enabled: true, provider: 'fake' }),
    ).toBeInstanceOf(FakeProvider);
    const selfHosted = createLlmProvider({
      ...AI_PRUDENT_SETTINGS,
      enabled: true,
      provider: 'self_hosted',
    });
    expect(
      aiErrorReason(
        await selfHosted
          .generate({ system: 's', messages: [], schema: {} as never, maxOutputTokens: 1 })
          .catch((e: unknown) => e),
      ),
    ).toBe('not_configured');
    const bedrock = createLlmProvider({
      ...AI_PRUDENT_SETTINGS,
      enabled: true,
      provider: 'bedrock',
    });
    expect(bedrock.external).toBe(true);
    expect(
      aiErrorReason(
        await bedrock
          .generate({ system: 's', messages: [], schema: {} as never, maxOutputTokens: 1 })
          .catch((e: unknown) => e),
      ),
    ).toBe('not_configured');
  });
});
