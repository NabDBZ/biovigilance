// IA-01 lot L5 (§7) : une suggestion IA non résolue bloque la mise en revue par la règle existante
// du suivi des modifications (`submitForReview`, M0-24/M0-31) ; une citation dont le passage est
// inconnu ou dont l'empreinte ne concorde pas est refusée au gel.
import type { RequestContext, UUID } from '@biovigil/contracts';
import type { JSONContent } from '@tiptap/core';
import { describe, expect, it, vi } from 'vitest';
import { aiAssistantAuthor, applyAiDraft } from '../../src/editor/ai-draft/index.js';
import { resolveAll } from '../../src/editor/core/index.js';
import { DocumentLifecycle } from '../../src/lifecycle/lifecycle.js';
import type { DocumentRepository } from '../../src/repository/repository.js';
import { deterministic, output65, PASSAGES, template } from '../editor/ai-draft-fixtures.js';

const VERSION_ID = '0193e7a0-0000-7000-8000-0000000000d1' as UUID;

function lifecycle(
  content: JSONContent,
  passages: { id: string; documentId: string; sha256: string }[],
) {
  const findMany = vi.fn().mockResolvedValue(passages);
  const repository = {
    requireVersion: vi.fn().mockResolvedValue({
      version: {
        id: VERSION_ID,
        status: 'draft',
        contentFormat: 'tiptap_json',
        contentRef: content,
      },
      document: { id: 'doc', links: [], language: 'en', confidentiality: 'internal' },
    }),
    assertEdit: vi.fn().mockResolvedValue(undefined),
    prisma: {
      documentComment: { count: vi.fn().mockResolvedValue(0) },
      aiSourcePassage: { findMany },
    },
  } as unknown as DocumentRepository;
  return { lc: new DocumentLifecycle({ repository }), findMany };
}

const drafted = () =>
  applyAiDraft(template('en'), 'asr.6.5', output65(), PASSAGES, aiAssistantAuthor('en'), {
    language: 'en',
    ...deterministic(),
  }).doc;

const recorded = PASSAGES.flatMap((p) =>
  p.inputType === 'snapshot_aggregate'
    ? []
    : [{ id: p.passageId, documentId: p.sourceDocumentId, sha256: p.sha256 }],
);

describe('mise en revue d’un RSA rédigé avec l’assistant IA', () => {
  it('REQ-IA-008 REQ-M0-025 : refusée tant qu’une suggestion IA n’est pas acceptée ou refusée', async () => {
    const { lc, findMany } = lifecycle(drafted(), recorded);
    await expect(lc.submitForReview({} as RequestContext, VERSION_ID)).rejects.toMatchObject({
      i18nKey: 'core.documents.errors.unresolvedSuggestions',
    });
    expect(findMany).not.toHaveBeenCalled();
  });

  it('suggestions traitées : les citations sont contrôlées contre les passages enregistrés', async () => {
    const accepted = resolveAll(drafted(), 'accept');
    // Passage modifié depuis la rédaction (empreinte différente) : refus.
    const tampered = recorded.map((p, i) => (i === 0 ? { ...p, sha256: '0'.repeat(64) } : p));
    const { lc, findMany } = lifecycle(accepted, tampered);
    await expect(lc.submitForReview({} as RequestContext, VERSION_ID)).rejects.toMatchObject({
      i18nKey: 'core.documents.errors.invalidCitation',
    });
    expect(findMany).toHaveBeenCalledTimes(1);
    // Passage inconnu : refus aussi.
    const missing = lifecycle(accepted, recorded.slice(1)).lc;
    await expect(missing.submitForReview({} as RequestContext, VERSION_ID)).rejects.toMatchObject({
      i18nKey: 'core.documents.errors.invalidCitation',
    });
  });
});
