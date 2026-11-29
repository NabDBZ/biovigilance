// Avis de changement important (M2-17) : création depuis un signal, contenu `TPL-M2-SIGCHANGE`
// signé par le pv_head, dépôt via M6 sans le RSA (aucune pièce jointe acceptée), accusé qui
// satisfait l'échéance de 72 h. Données synthétiques.
import {
  isBiovigilError,
  submissionReceiptConfirmed,
  type RequestContext,
  type UUID,
} from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { draftingReport } from '../test-support/flow.js';
import { createM2TestBed, SYNTH, type M2TestBed } from '../test-support/setup.js';

async function signDoc(t: M2TestBed, ctx: RequestContext, documentId: UUID) {
  const v = (await t.biz.documents.get(ctx, documentId)).currentVersion;
  await t.biz.documents.submitForReview(ctx, v.id);
  const ch = await t.platform.esign.createChallenge(ctx, {
    target: { kind: 'document_version', documentVersionId: v.id },
    meaning: 'approved',
  });
  await t.platform.esign.sign(ctx, t.proof(ctx, ch));
}

describe('M2-17 avis de changement important', () => {
  it('REQ-M2-004 : avis signé déposé via M6 sans le RSA, échéance satisfaite à l’accusé', async () => {
    const t = createM2TestBed();
    const reportId = await draftingReport(t);
    t.clock.set(new Date('2027-07-02T18:00:00Z'));
    const { noticeId } = await t.reports.concludeSignificantChange(
      t.as('medical_reviewer'),
      reportId,
      {
        conclusion: 'significant_change',
        rationale: 'SYNTH : enjeu émergent.',
      },
    );
    const id = noticeId as UUID;
    // Aucune pièce jointe acceptée (schéma strict) : le RSA ne peut pas être joint.
    const withAsr = await t.notices
      .submit(t.as('pv_head'), id, { documentVersionIds: [SYNTH.evidence] })
      .catch((e: unknown) => e);
    expect(isBiovigilError(withAsr) && withAsr.code).toBe('VALIDATION');
    const notSigned = await t.notices.submit(t.as('pv_head'), id, {}).catch((e: unknown) => e);
    expect(isBiovigilError(notSigned) && notSigned.i18nKey).toBe('m2.errors.notice_not_signed');
    const { documentId } = await t.notices.createDocument(t.as('pv_specialist'), id, 'fr');
    await signDoc(t, t.as('pv_head'), documentId);
    const { submissionId } = await t.notices.submit(t.as('regulatory_affairs'), id, {});
    const req = t.m6Fake.requests.at(-1);
    expect(req?.sourceRef).toBe(`m2:notice:${id}`);
    expect(req?.documentVersionIds).toHaveLength(1);
    const report = await t.store.get('report', reportId);
    expect(req?.documentVersionIds).not.toContain(report?.finalVersionId);
    expect(t.core.events.published('safety.significant_change.notified')).toHaveLength(1);

    t.clock.set(new Date('2027-07-03T18:00:00Z'));
    await t.core.transaction(t.system(), (tctx) =>
      t.core.events.forModule('m6').publish(tctx, submissionReceiptConfirmed, {
        submissionId,
        transmissionId: SYNTH.evidence,
        sourceModule: 'm2',
        sourceRef: `m2:notice:${id}`,
        hcOfficialReceiptAt: '2027-07-03T17:00:00.000Z',
        deemedReceiptDate: '2027-07-03',
        channel: 'CESG_USP',
      }),
    );
    await t.core.flush();
    const n = await t.notices.get(t.as('qa'), id);
    expect(n.status).toBe('acknowledged');
    const [dl] = await t.platform.deadlines.listForEntity({
      module: 'm2',
      type: 'm2_significant_change_notice',
      id,
    });
    expect(dl?.status).toBe('met');
  });

  it('crée un avis depuis un signal (API) avec mesures prévues', async () => {
    const t = createM2TestBed('2027-03-01T15:00:00Z');
    const n = await t.notices.createFromApi(t.as('medical_reviewer'), {
      substanceId: SYNTH.tapentadol,
      origin: 'signal',
      refs: {},
      conclusionAt: '2027-03-01T14:00:00.000Z',
      description: 'SYNTH',
      basis: 'SYNTH',
      plannedActions: [{ action: 'SYNTH : mise à jour de la monographie', dueDate: '2027-04-01' }],
    });
    expect(n.number).toMatch(/^BIO-SCN-2027-\d{4}$/);
    expect(n.plannedActions).toHaveLength(1);
  });
});
