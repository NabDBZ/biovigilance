/**
 * Faux fournisseur **déterministe** (IA-01 §5.1 ; CI et démos) : aucun appel réseau. Pour chaque
 * passage textuel du paquet (ordre des étiquettes), il propose une phrase qui reprend **mot pour
 * mot** la première phrase du passage et la cite (`{passage, quote}`) : la sortie passe le schéma
 * et le vérificateur de citations et de chiffres (lot L4). Sans passage, il répond
 * `nothingToReport`.
 *
 * @packageDocumentation
 */
import type { AiSectionOutput } from '@biovigil/contracts/ai';
import { aiError } from './errors.js';
import { messagesToPackageData } from './package-message.js';
import {
  estimateTokens,
  type LlmGenerateRequest,
  type LlmGenerateResult,
  type LlmProvider,
} from './provider.js';

/** Identifiant de modèle du faux fournisseur. */
export const FAKE_MODEL_ID = 'biovigil-fake-1';

/** Options du faux fournisseur. */
export interface FakeProviderOptions {
  /** Nombre maximal de phrases proposées (défaut : 5). */
  maxSentences?: number;
  /** Longueur maximale d'une citation (défaut : 300 caractères). */
  maxQuoteLength?: number;
}

/** Première phrase d'un texte, telle quelle (sous-chaîne exacte). */
export function firstSentence(text: string, maxLength: number): string {
  const trimmed = text.trim();
  const end = /[.!?](?=\s|$)/.exec(trimmed);
  const sentence = end ? trimmed.slice(0, end.index + 1) : trimmed;
  return sentence.length <= maxLength ? sentence : sentence.slice(0, maxLength).trimEnd();
}

/** Faux fournisseur déterministe. */
export class FakeProvider implements LlmProvider {
  readonly kind = 'fake' as const;
  readonly external = false;
  /** Requêtes reçues (tests). */
  readonly calls: { system: string; messageCount: number }[] = [];

  constructor(private readonly options: FakeProviderOptions = {}) {}

  generate<T>(request: LlmGenerateRequest<T>): Promise<LlmGenerateResult<T>> {
    this.calls.push({ system: request.system, messageCount: request.messages.length });
    const data = messagesToPackageData(request.messages);
    if (!data) return Promise.reject(aiError('invalid_package', { provider: 'fake' }));
    const maxSentences = this.options.maxSentences ?? 5;
    const maxQuote = this.options.maxQuoteLength ?? 300;
    const sentences = data.items
      .filter((i) => i.type !== 'snapshot_aggregate' && typeof i.text === 'string')
      .slice(0, maxSentences)
      .map((i) => {
        const quote = firstSentence(i.text ?? '', maxQuote);
        return { text: quote, citations: [{ passage: i.label, quote }] };
      })
      .filter((s) => s.text.length > 0);
    const draft: AiSectionOutput = {
      section: data.section,
      paragraphs: sentences.length ? [{ sentences }] : [],
      nothingToReport: sentences.length === 0,
      gaps: [],
    };
    const parsed = request.schema.safeParse(draft);
    if (!parsed.success) {
      return Promise.reject(aiError('invalid_output', { provider: 'fake' }));
    }
    const input = [request.system, ...request.messages.map((m) => m.content)].join('\n');
    const outputTokens = estimateTokens(JSON.stringify(draft));
    if (outputTokens > request.maxOutputTokens) {
      return Promise.reject(
        aiError('token_cap_exceeded', {
          provider: 'fake',
          maxOutputTokens: request.maxOutputTokens,
        }),
      );
    }
    return Promise.resolve({
      output: parsed.data,
      usage: { inputTokens: estimateTokens(input), outputTokens },
      modelId: FAKE_MODEL_ID,
      latencyMs: 0,
    });
  }
}
