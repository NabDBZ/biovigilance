// Fournisseur auto-hébergé (IA-01 §4.2, options B/C) sur un faux serveur HTTP « chat completions »
// local : réponse valide, JSON invalide puis reprise, délai dépassé, hôte non autorisé, HTTP refusé,
// jeton absent ou présent, aucune PII ni jeton dans les journaux. Données 100 % synthétiques
// (produit fictif « Velquorastat »).
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  AI_PRUDENT_SETTINGS,
  aiSectionOutputSchema,
  type AiSettings,
} from '@biovigil/contracts/ai';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  aiErrorReason,
  createLlmProvider,
  isInternalHost,
  loadAiEnv,
  OutboundGuard,
  packageToMessages,
  resolveChatEndpoint,
  SelfHostedProvider,
  selfHostedConfigurationGaps,
  type FetchLike,
} from '../src/index.js';
import { capturedLogger, ctx, FakeTransferGuard, passage, pkg } from './helpers.js';

const TOKEN = 'synthetic-test-token-0123456789abcdef';
const PASSAGE_TEXT =
  'Velquorastat should be used with caution in patients with hepatic impairment.';
const VALID = {
  section: 'asr.6.5',
  paragraphs: [
    {
      sentences: [
        {
          text: 'Velquorastat should be used with caution in patients with hepatic impairment.',
          citations: [{ passage: 'P1', quote: PASSAGE_TEXT }],
        },
      ],
    },
  ],
  nothingToReport: false,
  gaps: [],
};

interface Received {
  headers: IncomingMessage['headers'];
  body: Record<string, unknown>;
}

type Handler = (req: Received, res: ServerResponse) => void;

let server: Server;
let port = 0;
let handlers: Handler[] = [];
let received: Received[] = [];

const reply = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
};
const completion = (content: string, usage = { prompt_tokens: 120, completion_tokens: 30 }) => ({
  model: 'velq-test-model',
  choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }],
  usage,
});

beforeAll(async () => {
  server = createServer((req, res) => {
    let data = '';
    req.on('data', (c: Buffer) => (data += c.toString('utf8')));
    req.on('end', () => {
      const r: Received = {
        headers: req.headers,
        body: JSON.parse(data) as Record<string, unknown>,
      };
      received.push(r);
      const h = handlers.shift() ?? ((_r, res2) => reply(res2, 500, { error: 'no handler' }));
      h(r, res);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  handlers = [];
  received = [];
});

const settings = (over: Partial<AiSettings> = {}): AiSettings => ({
  ...AI_PRUDENT_SETTINGS,
  enabled: true,
  provider: 'self_hosted',
  modelId: 'velq-test-model',
  maxTokensPerReport: 50_000,
  maxTokensPerMonth: 500_000,
  selfHostedBaseUrl: `http://127.0.0.1:${port}/v1`,
  selfHostedAllowedHosts: ['127.0.0.1'],
  selfHostedPrivateHttpHosts: ['127.0.0.1'],
  selfHostedRequireToken: true,
  selfHostedTimeoutMs: 5_000,
  selfHostedMaxRetries: 0,
  selfHostedJsonRepairAttempts: 1,
  selfHostedMaxOutputTokens: 4_000,
  ...over,
});

const fetchImpl = globalThis.fetch.bind(globalThis) as unknown as FetchLike;

const make = (over: Partial<AiSettings> = {}, token: string | null = TOKEN) => {
  const log = capturedLogger();
  const provider = new SelfHostedProvider({
    settings: settings(over),
    ...(token ? { token } : {}),
    fetch: fetchImpl,
    logger: log.logger,
    sleep: () => Promise.resolve(),
  });
  return { provider, lines: log.lines };
};

const request = () => {
  const p = pkg([passage('P1', PASSAGE_TEXT)]);
  return {
    system: 'Draft section 6.5 of the annual summary report.',
    messages: packageToMessages(p as never),
    schema: aiSectionOutputSchema,
    maxOutputTokens: 2_000,
  };
};

const reasonOf = async (p: Promise<unknown>) => {
  const e = await p.catch((x: unknown) => x);
  return {
    reason: aiErrorReason(e),
    details: (e as { details?: Record<string, unknown> }).details,
  };
};

describe('SelfHostedProvider — réponse valide', () => {
  it('envoie la requête chat completions (schéma JSON, température 0, jeton) et valide la sortie', async () => {
    handlers.push((_r, res) => reply(res, 200, completion(JSON.stringify(VALID))));
    const { provider } = make();
    expect(provider.external).toBe(false);
    expect(provider.isConfigured()).toBe(true);
    const out = await provider.generate(request());
    expect(out.output).toEqual(VALID);
    expect(out.usage).toEqual({ inputTokens: 120, outputTokens: 30 });
    expect(out.modelId).toBe('velq-test-model');
    const [r] = received;
    expect(r?.headers['authorization']).toBe(`Bearer ${TOKEN}`);
    expect(r?.body).toMatchObject({
      model: 'velq-test-model',
      temperature: 0,
      stream: false,
      max_tokens: 2_000,
      response_format: { type: 'json_schema', json_schema: { strict: true } },
    });
    expect(r?.body['tools']).toBeUndefined();
    const messages = r?.body['messages'] as { role: string; content: string }[];
    expect(messages[0]?.role).toBe('system');
    expect(messages[0]?.content).toContain('JSON object only');
    expect(messages[1]?.content).toContain('BIOVIGIL_DATA');
  });

  it('accepte une clôture Markdown ```json et plafonne max_tokens à la taille maximale configurée', async () => {
    handlers.push((_r, res) =>
      reply(res, 200, completion('```json\n' + JSON.stringify(VALID) + '\n```')),
    );
    const { provider } = make({ selfHostedMaxOutputTokens: 500 });
    await provider.generate(request());
    expect(received[0]?.body['max_tokens']).toBe(500);
  });

  it('mode auto : serveur qui refuse response_format (400) → repli sur la consigne JSON stricte', async () => {
    handlers.push((_r, res) => reply(res, 400, { error: 'response_format not supported' }));
    handlers.push((_r, res) => reply(res, 200, completion(JSON.stringify(VALID))));
    const { provider, lines } = make();
    const out = await provider.generate(request());
    expect(out.output.section).toBe('asr.6.5');
    expect(received[0]?.body['response_format']).toBeDefined();
    expect(received[1]?.body['response_format']).toBeUndefined();
    const system = (received[1]?.body['messages'] as { content: string }[])[0]?.content ?? '';
    expect(system).toContain('JSON Schema');
    expect(lines.join('\n')).toContain('ai.self_hosted.response_format_fallback');
  });

  it('mode `prompt` : jamais de response_format', async () => {
    handlers.push((_r, res) => reply(res, 200, completion(JSON.stringify(VALID))));
    const { provider } = make({ selfHostedResponseFormat: 'prompt' });
    await provider.generate(request());
    expect(received[0]?.body['response_format']).toBeUndefined();
  });
});

describe('SelfHostedProvider — JSON invalide puis reprise', () => {
  it('JSON invalide → message de correction au modèle → sortie valide ; jetons cumulés', async () => {
    handlers.push((_r, res) => reply(res, 200, completion('Here is the section: {not json')));
    handlers.push((_r, res) => reply(res, 200, completion(JSON.stringify(VALID))));
    const { provider } = make();
    const out = await provider.generate(request());
    expect(out.output).toEqual(VALID);
    expect(out.usage).toEqual({ inputTokens: 240, outputTokens: 60 });
    const messages = received[1]?.body['messages'] as { role: string; content: string }[];
    expect(messages.at(-2)?.role).toBe('assistant');
    expect(messages.at(-1)?.role).toBe('user');
    expect(messages.at(-1)?.content).toContain('rejected');
  });

  it('REQ-IA-017 schéma non respecté à chaque tentative → `invalid_output` (chemins seulement), nombre borné', async () => {
    const bad = JSON.stringify({ ...VALID, section: 'asr.99', extra: PASSAGE_TEXT });
    handlers.push((_r, res) => reply(res, 200, completion(bad)));
    handlers.push((_r, res) => reply(res, 200, completion(bad)));
    handlers.push((_r, res) => reply(res, 200, completion(JSON.stringify(VALID))));
    const { provider } = make({ selfHostedJsonRepairAttempts: 1 });
    const { reason, details } = await reasonOf(provider.generate(request()));
    expect(reason).toBe('invalid_output');
    expect(received).toHaveLength(2);
    expect(details).toMatchObject({ attempts: 2, inputTokens: 240, outputTokens: 60 });
    expect(JSON.stringify(details)).not.toContain('Velquorastat');
  });
});

describe('SelfHostedProvider — délais, reprises et erreurs HTTP', () => {
  it('délai dépassé → `provider_failure` (timeout), sans reprise si max_retries = 0', async () => {
    handlers.push((_r, res) => setTimeout(() => reply(res, 200, completion('{}')), 1_500));
    const { provider } = make({ selfHostedTimeoutMs: 1_000 });
    const { reason, details } = await reasonOf(provider.generate(request()));
    expect(reason).toBe('provider_failure');
    expect(details).toMatchObject({ error: 'timeout', retries: 0 });
  });

  it('erreur transitoire (503) puis succès : une reprise', async () => {
    handlers.push((_r, res) => reply(res, 503, { error: 'loading' }));
    handlers.push((_r, res) => reply(res, 200, completion(JSON.stringify(VALID))));
    const { provider } = make({ selfHostedMaxRetries: 1 });
    await expect(provider.generate(request())).resolves.toMatchObject({
      modelId: 'velq-test-model',
    });
    expect(received).toHaveLength(2);
  });

  it('401 : `provider_failure` (unauthorized), sans reprise', async () => {
    handlers.push((_r, res) => reply(res, 401, { error: 'bad token' }));
    const { provider } = make({ selfHostedMaxRetries: 3 });
    const { reason, details } = await reasonOf(provider.generate(request()));
    expect(reason).toBe('provider_failure');
    expect(details).toMatchObject({ status: 401, error: 'unauthorized' });
    expect(received).toHaveLength(1);
  });
});

describe('REQ-IA-017 SelfHostedProvider — sécurité réseau', () => {
  const noFetch: FetchLike = () => Promise.reject(new Error('aucun appel attendu'));
  const refused = async (over: Partial<AiSettings>) => {
    const p = new SelfHostedProvider({
      settings: settings(over),
      token: TOKEN,
      fetch: noFetch,
      logger: capturedLogger().logger,
    });
    return reasonOf(p.generate(request()));
  };

  it('hôte hors liste blanche : `not_configured` (host_not_allowed), aucun appel', async () => {
    const r = await refused({ selfHostedBaseUrl: 'https://llm.elsewhere.example/v1' });
    expect(r.reason).toBe('not_configured');
    expect(r.details?.['missing']).toContain('host_not_allowed');
    expect(received).toHaveLength(0);
  });

  it('HTTP refusé hors hôte interne explicitement permis', async () => {
    const r1 = await refused({
      selfHostedBaseUrl: 'http://llm.biomed.example/v1',
      selfHostedAllowedHosts: ['llm.biomed.example'],
      selfHostedPrivateHttpHosts: [],
    });
    expect(r1.details?.['missing']).toContain('https_required');
    // Permis en HTTP par la configuration, mais nom public : refusé quand même.
    const r2 = await refused({
      selfHostedBaseUrl: 'http://llm.biomed.example/v1',
      selfHostedAllowedHosts: ['llm.biomed.example'],
      selfHostedPrivateHttpHosts: ['llm.biomed.example'],
    });
    expect(r2.details?.['missing']).toContain('private_host_required');
    // Hôte interne permis en HTTP mais absent de la liste blanche : refusé.
    const r3 = await refused({ selfHostedAllowedHosts: [] });
    expect(r3.details?.['missing']).toContain('host_not_allowed');
    expect(received).toHaveLength(0);
  });

  it('identifiants ou requête dans l’URL : refusés', () => {
    const base = { allowedHosts: ['llm.biomed.internal'], privateHttpHosts: [] };
    expect(resolveChatEndpoint({ ...base, baseUrl: 'https://u:p@llm.biomed.internal/v1' })).toEqual(
      { ok: false, problem: 'credentials_in_url' },
    );
    expect(
      resolveChatEndpoint({ ...base, baseUrl: 'https://llm.biomed.internal/v1?key=x' }),
    ).toEqual({ ok: false, problem: 'query_in_url' });
    expect(resolveChatEndpoint({ ...base, baseUrl: 'ftp://llm.biomed.internal/' })).toEqual({
      ok: false,
      problem: 'https_required',
    });
    expect(resolveChatEndpoint({ ...base, baseUrl: 'https://llm.biomed.internal/v1/' })).toEqual({
      ok: true,
      endpoint: {
        url: 'https://llm.biomed.internal/v1/chat/completions',
        host: 'llm.biomed.internal',
        protocol: 'https',
      },
    });
  });

  it('hôtes internes reconnus', () => {
    for (const h of [
      '10.1.2.3',
      '172.20.0.5',
      '192.168.1.10',
      '127.0.0.1',
      'llm',
      'llm.biomed.internal',
      'localhost',
    ]) {
      expect(isInternalHost(h)).toBe(true);
    }
    for (const h of ['8.8.8.8', '172.32.0.1', 'llm.example.com', 'internal.example.com']) {
      expect(isInternalHost(h)).toBe(false);
    }
  });

  it('redirections refusées (redirect: error)', async () => {
    let init: Parameters<FetchLike>[1] | undefined;
    const spy: FetchLike = (_url, i) => {
      init = i;
      return Promise.resolve({
        status: 200,
        text: () => Promise.resolve(JSON.stringify(completion(JSON.stringify(VALID)))),
      });
    };
    const p = new SelfHostedProvider({
      settings: settings(),
      token: TOKEN,
      fetch: spy,
      logger: capturedLogger().logger,
    });
    await p.generate(request());
    expect(init?.redirect).toBe('error');
  });
});

describe('REQ-IA-017 SelfHostedProvider — jeton', () => {
  it('jeton exigé et absent : `not_configured` (token), aucun appel', async () => {
    const { provider } = make({}, null);
    expect(provider.isConfigured()).toBe(false);
    const r = await reasonOf(provider.generate(request()));
    expect(r.reason).toBe('not_configured');
    expect(r.details?.['missing']).toEqual(['token']);
    expect(received).toHaveLength(0);
  });

  it('jeton facultatif et absent : aucun en-tête Authorization', async () => {
    handlers.push((_r, res) => reply(res, 200, completion(JSON.stringify(VALID))));
    const { provider } = make({ selfHostedRequireToken: false }, null);
    await provider.generate(request());
    expect(received[0]?.headers['authorization']).toBeUndefined();
  });

  it('jeton lu dans l’environnement par loadAiEnv ; vide = absent ; espace refusé', () => {
    expect(loadAiEnv({ AI_SELF_HOSTED_API_TOKEN: TOKEN }).AI_SELF_HOSTED_API_TOKEN).toBe(TOKEN);
    expect(loadAiEnv({ AI_SELF_HOSTED_API_TOKEN: '' }).AI_SELF_HOSTED_API_TOKEN).toBeUndefined();
    expect(loadAiEnv({}).AI_SELF_HOSTED_API_TOKEN).toBeUndefined();
    let message = '';
    try {
      loadAiEnv({ AI_SELF_HOSTED_API_TOKEN: 'bad token' });
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toContain('AI_SELF_HOSTED_API_TOKEN');
    expect(message).not.toContain('bad token');
  });
});

describe('SelfHostedProvider — journaux et garde sortante', () => {
  it('REQ-IA-015 REQ-IA-017 aucun contenu de requête ou de réponse, aucun jeton, aucune URL complète dans les journaux', async () => {
    handlers.push((_r, res) => reply(res, 200, completion('not json at all: ' + PASSAGE_TEXT)));
    handlers.push((_r, res) => reply(res, 500, { error: PASSAGE_TEXT }));
    const { provider, lines } = make({ selfHostedMaxRetries: 0 });
    await provider.generate(request()).catch(() => undefined);
    const all = lines.join('\n');
    expect(lines.length).toBeGreaterThan(0);
    expect(all).not.toContain('Velquorastat');
    expect(all).not.toContain('hepatic');
    expect(all).not.toContain(TOKEN);
    expect(all).not.toContain('/v1');
    expect(all).toContain('127.0.0.1');
  });

  it('REQ-IA-004 REQ-IA-017 fournisseur interne : pas de TransferGuard, mais toute PII reste refusée avant l’appel', async () => {
    const transferGuard = new FakeTransferGuard(true);
    const guard = new OutboundGuard({ transferGuard, logger: capturedLogger().logger });
    const { provider } = make();
    const ok = await guard.check(ctx, pkg([passage('P1', PASSAGE_TEXT)]), {
      provider,
      providerOrganizationId: '',
    });
    expect(ok.trace.provider).toBe('self_hosted');
    expect(transferGuard.calls).toHaveLength(0);
    const withPii = pkg([passage('P1', 'A 45-year-old woman developed jaundice on Velquorastat.')]);
    const e = await guard
      .check(ctx, withPii, { provider, providerOrganizationId: '' })
      .catch((x: unknown) => x);
    expect(aiErrorReason(e)).toBe('pii_detected');
  });
});

describe('createLlmProvider / configuration', () => {
  it('`self_hosted` : fournisseur interne ; lacunes listées sans valeur', () => {
    const p = createLlmProvider(settings(), { selfHostedToken: TOKEN, fetch: fetchImpl });
    expect(p).toBeInstanceOf(SelfHostedProvider);
    expect(p.external).toBe(false);
    expect(selfHostedConfigurationGaps({ ...AI_PRUDENT_SETTINGS, enabled: true }, false)).toEqual([
      'provider',
      'model',
      'base_url',
      'max_tokens_per_report',
      'max_tokens_per_month',
      'max_output_tokens',
      'token',
    ]);
  });

  it('REQ-IA-001 indicateur désactivé : `disabled` avant tout appel', async () => {
    const p = new SelfHostedProvider({
      settings: settings({ enabled: false }),
      token: TOKEN,
      fetch: fetchImpl,
    });
    expect((await reasonOf(p.generate(request()))).reason).toBe('disabled');
    expect(received).toHaveLength(0);
  });

  it('demande au-delà du plafond par rapport : `token_cap_exceeded`', async () => {
    const { provider } = make({ maxTokensPerReport: 1_000 });
    expect((await reasonOf(provider.generate(request()))).reason).toBe('token_cap_exceeded');
  });
});
