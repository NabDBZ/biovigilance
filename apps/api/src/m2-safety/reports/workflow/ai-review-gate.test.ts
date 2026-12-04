// IA-01 L7 : barrière de la relecture IA avant `in_review` dans le workflow de M2 et mention
// « Rédaction assistée par IA » au manifeste de chaque signature (raison figée avec la
// signature, réservée à l'enregistrement : QO-IA-07). Signatures inchangées (authored, reviewed, approved) ; l'IA ne signe jamais.
// Banc d'essai de M2 et relecture réelle (pipeline L4 + FakeProvider). Données synthétiques.
import { BiovigilError, isBiovigilError, type UUID } from '@biovigil/contracts';
import * as ai from '@biovigil/contracts/ai';
import { describe, expect, it } from 'vitest';
import {
  QA_PERSON,
  REVIEWER,
  acceptAllSuggestions,
  draft,
  reviewBench,
} from '../../../ai/review/test-support/memory.js';
import { draftingReport, signReport } from '../../test-support/flow.js';
import { createM2TestBed } from '../../test-support/setup.js';
import type { AiReviewGatePort } from './ai-review-gate.js';

const code = (e: unknown) => (isBiovigilError(e) ? `${e.code}:${e.i18nKey}` : String(e));
const DISCLOSURE = 'Rédaction assistée par IA : oui, modèle synth-1, consignes asr-hc-v1';

async function concluded(t: ReturnType<typeof createM2TestBed>) {
  const id = await draftingReport(t);
  await t.reports.concludeSignificantChange(t.as('pv_specialist'), id, {
    conclusion: 'none',
    rationale: 'SYNTH : aucun enjeu émergent.',
  });
  return id;
}

describe('IA-01 L7 : barrière avant la revue et manifeste de signature (workflow M2)', () => {
  it('REQ-IA-011 barrière fermée : défi « authored » refusé, version non figée, statut inchangé', async () => {
    const gate: AiReviewGatePort = {
      assertReadyForReview: async () => {
        throw new BiovigilError('VALIDATION', 'm2.errors.ai_review_gate_blocked', {
          blockers: ['section_not_qa_done:asr.6.5'],
        });
      },
      signatureDisclosure: async () => DISCLOSURE,
    };
    const t = createM2TestBed(undefined, { aiReview: gate });
    const id = await concluded(t);
    const err = await t.reports
      .signChallenge(t.as('pv_specialist'), id, 'authored')
      .catch((e: unknown) => e);
    expect(code(err)).toBe('VALIDATION:m2.errors.ai_review_gate_blocked');
    const r = await t.store.get('report', id);
    expect(r?.status).toBe('drafting');
    const doc = await t.biz.documents.get(t.as('pv_head'), r!.documentId as UUID);
    expect(doc.currentVersion.status).toBe('draft');
  });

  it('REQ-IA-012 barrière levée : authored, reviewed, approved portent la mention IA ; audit de la transition', async () => {
    const calls: string[] = [];
    const gate: AiReviewGatePort = {
      assertReadyForReview: async (_ctx, reportId) => {
        calls.push(reportId);
      },
      signatureDisclosure: async () => DISCLOSURE,
    };
    const t = createM2TestBed(undefined, { aiReview: gate });
    const id = await concluded(t);
    await signReport(t, t.as('pv_specialist'), id, 'authored');
    await signReport(t, t.as('medical_reviewer'), id, 'reviewed');
    const final = await signReport(t, t.as('pv_head'), id, 'approved');
    expect(final.status).toBe('final');
    expect(calls).toEqual([id, id]);
    const r = await t.store.get('report', id);
    const sigs = await t.biz.esign.listForTarget({ documentVersionId: r!.finalVersionId as UUID });
    expect(sigs.map((s) => s.meaning).sort()).toEqual(['approved', 'authored', 'reviewed']);
    expect(sigs.every((s) => s.reason === DISCLOSURE)).toBe(true);
    // QO-IA-07 : mention réservée à l'enregistrement (jamais rendue dans le rapport final).
    expect(sigs.every((s) => s.reasonRecordOnly === true)).toBe(true);
    const sigIds = new Set<string>(sigs.map((s) => s.id));
    const signAudits = t.core.audit
      .all()
      .filter((e) => e.action === 'sign' && e.entityType === 'signature' && sigIds.has(e.entityId));
    expect(signAudits).toHaveLength(3);
    for (const e of signAudits) {
      expect(e.after).toMatchObject({ reason: DISCLOSURE, reasonRecordOnly: true });
    }
    // Aucune signature au nom de l'assistant : signataires humains seulement.
    expect(sigs.every((s) => !s.signerUserId.endsWith('a1400'))).toBe(true);
    const review = t.core.audit
      .all()
      .find((e) => e.action === 'status_change' && e.reason === 'submitted_for_review');
    expect(review?.metadata?.['aiDisclosure']).toBe(DISCLOSURE);
  });

  it('REQ-IA-012 rapport sans exécution IA : aucune mention (raison absente)', async () => {
    const gate: AiReviewGatePort = {
      assertReadyForReview: async () => undefined,
      signatureDisclosure: async () => null,
    };
    const t = createM2TestBed(undefined, { aiReview: gate });
    const id = await concluded(t);
    await signReport(t, t.as('pv_specialist'), id, 'authored');
    const r = await t.store.get('report', id);
    const doc = await t.biz.documents.get(t.as('pv_head'), r!.documentId as UUID);
    const sigs = await t.biz.esign.listForTarget({ documentVersionId: doc.currentVersion.id });
    expect(sigs[0]?.reason).toBeUndefined();
    expect(sigs[0]?.reasonRecordOnly).toBeUndefined();
  });

  it('REQ-IA-010 REQ-IA-011 REQ-IA-012 bout en bout : brouillon FakeProvider, Relue puis QA faite par deux personnes → mise en revue possible', async () => {
    const b = reviewBench();
    await draft(b, ['asr.6.5']);
    const aiId = b.report.report.id;
    // Le rapport M2 du banc est relié à la relecture du brouillon synthétique.
    const gate: AiReviewGatePort = {
      assertReadyForReview: (ctx) => b.review.assertReadyForReview(ctx, aiId),
      signatureDisclosure: () => b.review.signatureDisclosure(aiId),
    };
    const t = createM2TestBed(undefined, { aiReview: gate });
    const id = await concluded(t);
    const blocked = await t.reports
      .signChallenge(t.as('pv_specialist'), id, 'authored')
      .catch((e: unknown) => e);
    expect(code(blocked)).toBe('VALIDATION:m2.errors.ai_review_gate_blocked');
    // Relecture : suggestions acceptées, citations ouvertes, « Relue » (relecteur).
    b.documents.doc = acceptAllSuggestions(b.documents.doc);
    const view = await b.review.view(REVIEWER, aiId);
    expect(view.sections[0]?.citations.total).toBeGreaterThan(0);
    for (const c of view.sections) expect(c.status).toBe('ai_draft');
    const { listCitations } = await import('@biovigil/documents/editor/ai-draft');
    for (const c of listCitations(b.documents.doc as never)) {
      await b.review.logCitationOpened(REVIEWER, aiId, {
        passageId: c.attrs.passageId,
        sourceDocumentId: c.attrs.sourceDocumentId,
        sourceType: c.attrs.sourceType,
        sha256: c.attrs.sha256,
      });
    }
    await b.review.setStatus(REVIEWER, aiId, 'asr.6.5', { status: 'reviewed' });
    // QA par une autre personne.
    const done = await b.review.setStatus(QA_PERSON, aiId, 'asr.6.5', {
      status: 'qa_done',
      confirmedItems: ai.AI_QA_DEFAULT_CHECKLIST.map((i) => i.code),
    });
    expect(done.gate).toEqual({ ready: true, blockers: [] });
    await signReport(t, t.as('pv_specialist'), id, 'authored');
    expect((await t.store.get('report', id))?.status).toBe('in_review');
    const r = await t.store.get('report', id);
    const doc = await t.biz.documents.get(t.as('pv_head'), r!.documentId as UUID);
    const [sig] = await t.biz.esign.listForTarget({ documentVersionId: doc.currentVersion.id });
    expect(sig?.reason).toMatch(
      /^Rédaction assistée par IA : oui, modèle .+, consignes asr-hc-v1$/,
    );
  });
});
