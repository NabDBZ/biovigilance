// Fournisseur Bedrock désactivé tant que la configuration ne l'active pas ; faux client Converse,
// aucun appel réseau.
import {
  AI_PRUDENT_SETTINGS,
  aiSectionOutputSchema,
  type AiSettings,
} from '@biovigil/contracts/ai';
import type { UUID } from '@biovigil/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  aiErrorReason,
  BedrockErgoProvider,
  bedrockConfigurationGaps,
  type ConverseClient,
  type ConverseRequest,
  type ConverseResponse,
} from '../src/index.js';

// Valeurs fictives : aucune vraie région, aucun vrai modèle (QO-IA-01).
const CONFIGURED: AiSettings = {
  ...AI_PRUDENT_SETTINGS,
  enabled: true,
  provider: 'bedrock',
  modelId: 'test-model-id',
  region: 'xx-test-1',
  inferenceProfile: 'test-profile',
  providerOrganizationId: '0193a3c4-0000-7000-8000-00000000d001' as UUID,
  maxTokensPerReport: 10_000,
  maxTokensPerMonth: 100_000,
};

const OUTPUT = {
  section: 'asr.9',
  paragraphs: [
    { sentences: [{ text: 'No new risk.', citations: [{ passage: 'P1', quote: 'No new risk' }] }] },
  ],
  nothingToReport: false,
  gaps: [],
};

class FakeConverseClient implements ConverseClient {
  requests: ConverseRequest[] = [];
  constructor(private readonly reply: () => Promise<ConverseResponse>) {}
  converse(request: ConverseRequest): Promise<ConverseResponse> {
    this.requests.push(request);
    return this.reply();
  }
}

const textReply =
  (text: string): (() => Promise<ConverseResponse>) =>
  () =>
    Promise.resolve({
      output: { message: { role: 'assistant', content: [{ text }] } },
      stopReason: 'end_turn',
      usage: { inputTokens: 120, outputTokens: 40, totalTokens: 160 },
      metrics: { latencyMs: 850 },
    });

const req = {
  system: 'Consignes de la section (synthétiques).',
  messages: [{ role: 'user' as const, content: '<<<BIOVIGIL_DATA\n{}\nBIOVIGIL_DATA>>>' }],
  schema: aiSectionOutputSchema,
  maxOutputTokens: 2000,
};

const reasonOf = async (p: Promise<unknown>) => aiErrorReason(await p.catch((e: unknown) => e));

describe('BedrockErgoProvider', () => {
  const fetchSpy = vi.fn();
  beforeEach(() => vi.stubGlobal('fetch', fetchSpy));
  afterEach(() => {
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('configuration prudente : désactivé, aucun appel au client', async () => {
    const client = new FakeConverseClient(textReply(JSON.stringify(OUTPUT)));
    const p = new BedrockErgoProvider({ settings: AI_PRUDENT_SETTINGS, client });
    expect(p.isConfigured()).toBe(false);
    expect(await reasonOf(p.generate(req))).toBe('disabled');
    expect(client.requests).toHaveLength(0);
  });

  it('activé mais incomplet : « non configuré » avec la liste des manques', async () => {
    const settings = { ...AI_PRUDENT_SETTINGS, enabled: true, provider: 'bedrock' as const };
    expect(bedrockConfigurationGaps(settings, false)).toEqual([
      'model',
      'region',
      'max_tokens_per_report',
      'max_tokens_per_month',
      'client',
    ]);
    const error = await new BedrockErgoProvider({ settings })
      .generate(req)
      .catch((e: unknown) => e);
    expect(aiErrorReason(error)).toBe('not_configured');
    // Configuré, mais sans client injecté : toujours « non configuré ».
    expect(await reasonOf(new BedrockErgoProvider({ settings: CONFIGURED }).generate(req))).toBe(
      'not_configured',
    );
  });

  it('configuré avec un faux client : requête Converse générique, sortie validée, usage', async () => {
    const client = new FakeConverseClient(
      textReply('```json\n' + JSON.stringify(OUTPUT) + '\n```'),
    );
    const p = new BedrockErgoProvider({ settings: CONFIGURED, client });
    expect(p.isConfigured()).toBe(true);
    const out = await p.generate(req);
    expect(out.output).toEqual(OUTPUT);
    expect(out.usage).toEqual({ inputTokens: 120, outputTokens: 40 });
    expect(out.modelId).toBe('test-profile');
    expect(out.latencyMs).toBe(850);
    expect(client.requests).toEqual([
      {
        modelId: 'test-profile',
        system: [{ text: req.system }],
        messages: [{ role: 'user', content: [{ text: req.messages[0]!.content }] }],
        inferenceConfig: { maxTokens: 2000, temperature: 0 },
      },
    ]);
  });

  it('sortie non conforme : `invalid_output` sans le texte produit', async () => {
    const leaked = 'A 45-year-old woman named in the output';
    const client = new FakeConverseClient(textReply(leaked));
    const error = await new BedrockErgoProvider({ settings: CONFIGURED, client })
      .generate(req)
      .catch((e: unknown) => e);
    expect(aiErrorReason(error)).toBe('invalid_output');
    expect(JSON.stringify(error)).not.toContain('45-year-old');
  });

  it('erreur du client : `provider_failure` sans son message ; plafond de jetons par rapport', async () => {
    const client = new FakeConverseClient(() =>
      Promise.reject(new Error('ThrottlingException: request body contained patient data')),
    );
    const p = new BedrockErgoProvider({ settings: CONFIGURED, client });
    const error = await p.generate(req).catch((e: unknown) => e);
    expect(aiErrorReason(error)).toBe('provider_failure');
    expect(JSON.stringify(error)).not.toContain('patient data');
    expect(await reasonOf(p.generate({ ...req, maxOutputTokens: 20_000 }))).toBe(
      'token_cap_exceeded',
    );
  });
});
