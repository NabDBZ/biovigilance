// `pnpm ai:smoke` (IA-01, guide `docs/runbooks/ia-deploiement-modele.md`) : refus sans indicateur
// ni fournisseur configuré ; paquet fictif « Velquorastat » contrôlé par la garde sortante, envoyé
// au fournisseur, sortie vérifiée par le vérificateur du pipeline, jetons affichés. Aucun appel
// réseau réel (faux fournisseur et `fetch` simulé).
import type { JsonValue } from '@biovigil/contracts';
import { detectPiiKinds, type FetchLike } from '@biovigil/ai';
import { aiInputItemText } from '@biovigil/contracts/ai';
import { describe, expect, it } from 'vitest';
import {
  formatSmokeResult,
  loadPipelineCode,
  rowsReader,
  runAiSmoke,
  SMOKE_ITEMS,
} from '../src/ai-smoke.js';

const TOKEN = 'synthetic-smoke-token-0123456789';
const reader = (values: Record<string, JsonValue>) => rowsReader(new Map(Object.entries(values)));
const SELF_HOSTED: Record<string, JsonValue> = {
  'm2.ai.asr_drafting.enabled': true,
  'm2.ai.provider': 'self_hosted',
  'm2.ai.model_id': 'velq-smoke-model',
  'm2.ai.tokens.max_per_report': 50_000,
  'm2.ai.tokens.max_per_month': 500_000,
  'm2.ai.self_hosted.base_url': 'https://llm.biomed.internal/v1',
  'm2.ai.self_hosted.allowed_hosts': ['llm.biomed.internal'],
  'm2.ai.self_hosted.max_output_tokens': 3_000,
};

describe('ai:smoke — refus', () => {
  it('REQ-IA-001 REQ-IA-017 registre vide (valeurs prudentes) : refus, indicateur désactivé', async () => {
    const r = await runAiSmoke({ reader: reader({}), env: {}, language: 'fr' });
    expect(r).toEqual({ status: 'refused', reason: 'flag_disabled' });
    expect(formatSmokeResult(r)).toContain('REFUS');
  });

  it('indicateur actif mais fournisseur `disabled` : refus', async () => {
    const r = await runAiSmoke({
      reader: reader({ 'm2.ai.asr_drafting.enabled': true }),
      env: {},
      language: 'fr',
    });
    expect(r).toEqual({ status: 'refused', reason: 'provider_disabled' });
  });

  it('interrupteur d’environnement : refus', async () => {
    const r = await runAiSmoke({
      reader: reader({ 'm2.ai.asr_drafting.enabled': true, 'm2.ai.provider': 'fake' }),
      env: { AI_DRAFTING_KILL_SWITCH: 'true' },
      language: 'fr',
    });
    expect(r).toMatchObject({ status: 'refused' });
  });

  it('auto-hébergé sans jeton : refus avec la liste des manques', async () => {
    const r = await runAiSmoke({ reader: reader(SELF_HOSTED), env: {}, language: 'fr' });
    expect(r).toEqual({ status: 'refused', reason: 'not_configured', missing: ['token'] });
  });
});

describe('ai:smoke — exécution', () => {
  it('paquet fictif sans PII', () => {
    for (const item of SMOKE_ITEMS) expect(detectPiiKinds(aiInputItemText(item))).toEqual([]);
  });

  it('faux fournisseur : sortie, vérificateur et jetons affichés', async () => {
    const r = await runAiSmoke({
      reader: reader({ 'm2.ai.asr_drafting.enabled': true, 'm2.ai.provider': 'fake' }),
      env: {},
      language: 'en',
      pipeline: await loadPipelineCode(),
    });
    expect(r.status).toBe('done');
    if (r.status !== 'done') return;
    expect(r.verification).toMatchObject({ state: 'generated', rejectedCount: 0 });
    expect(r.ok).toBe(true);
    const text = formatSmokeResult(r);
    expect(text).toContain('Jetons');
    expect(text).toContain('Vérificateur de citations');
    expect(text).toContain('RÉSULTAT : OK');
  });

  it('REQ-IA-007 REQ-IA-017 auto-hébergé (fetch simulé) : requête authentifiée, citation inventée rejetée', async () => {
    const calls: { url: string; auth: string | undefined }[] = [];
    const output = {
      section: 'asr.6.5',
      paragraphs: [
        {
          sentences: [
            {
              text: 'The safety of velquorastat in children has not been established.',
              citations: [
                {
                  passage: 'P1',
                  quote:
                    'Pediatrics: the safety of velquorastat in children has not been established.',
                },
              ],
            },
            {
              text: 'Velquorastat was withdrawn in 2019.',
              citations: [{ passage: 'P2', quote: 'withdrawn in 2019' }],
            },
          ],
        },
      ],
      nothingToReport: false,
      gaps: [],
    };
    const fetch: FetchLike = (url, init) => {
      calls.push({ url, auth: init.headers['authorization'] });
      return Promise.resolve({
        status: 200,
        text: () =>
          Promise.resolve(
            JSON.stringify({
              model: 'velq-smoke-model',
              choices: [{ message: { content: JSON.stringify(output) }, finish_reason: 'stop' }],
              usage: { prompt_tokens: 900, completion_tokens: 120 },
            }),
          ),
      });
    };
    const r = await runAiSmoke({
      reader: reader(SELF_HOSTED),
      env: { AI_SELF_HOSTED_API_TOKEN: TOKEN },
      language: 'fr',
      fetch,
      pipeline: await loadPipelineCode(),
    });
    expect(calls).toEqual([
      { url: 'https://llm.biomed.internal/v1/chat/completions', auth: `Bearer ${TOKEN}` },
    ]);
    expect(r.status).toBe('done');
    if (r.status !== 'done') return;
    expect(r.usage).toEqual({ inputTokens: 900, outputTokens: 120 });
    expect(r.verification).toMatchObject({ sentenceCount: 2, rejectedCount: 1 });
    expect(r.ok).toBe(false);
    const text = formatSmokeResult(r);
    expect(text).toContain('quote_mismatch');
    expect(text).not.toContain(TOKEN);
  });

  it('erreur du fournisseur : motif et détails sans secret', async () => {
    const fetch: FetchLike = () =>
      Promise.resolve({ status: 401, text: () => Promise.resolve('{}') });
    const r = await runAiSmoke({
      reader: reader({ ...SELF_HOSTED, 'm2.ai.self_hosted.max_retries': 0 }),
      env: { AI_SELF_HOSTED_API_TOKEN: TOKEN },
      language: 'fr',
      fetch,
      pipeline: await loadPipelineCode(),
    });
    expect(r).toMatchObject({ status: 'error', reason: 'provider_failure' });
    expect(JSON.stringify(r)).not.toContain(TOKEN);
    expect(formatSmokeResult(r)).toContain('Dépannage');
  });
});
