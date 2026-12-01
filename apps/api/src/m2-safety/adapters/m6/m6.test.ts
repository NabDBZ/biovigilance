// Client M6 et accusés (M2-10) : soumission d'un RSA sur demande (paquet M6), note au réviseur
// signée exigée, idempotence, accusé de Santé Canada (échéance satisfaite à la réception
// officielle), rejet qui laisse l'échéance ouverte. Données synthétiques.
import {
  isBiovigilError,
  submissionHcValidationRejected,
  submissionReceiptConfirmed,
  submissionTransmissionSent,
  type RequestContext,
  type UUID,
} from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { draftingReport, finalizeReport } from '../../test-support/flow.js';
import { createM2TestBed, SYNTH, type M2TestBed } from '../../test-support/setup.js';
import { HttpM6SubmissionClient } from './m6-client.js';

async function signDoc(t: M2TestBed, ctx: RequestContext, versionId: UUID) {
  await t.biz.documents.submitForReview(ctx, versionId);
  const ch = await t.platform.esign.createChallenge(ctx, {
    target: { kind: 'document_version', documentVersionId: versionId },
    meaning: 'approved',
  });
  await t.platform.esign.sign(ctx, t.proof(ctx, ch));
}

async function readyToSubmit(t: M2TestBed) {
  const id = await draftingReport(t);
  await finalizeReport(t, id);
  const req = await t.hcRequests.create(t.as('regulatory_affairs'), {
    type: 'asr_request',
    legalBasis: 'C.01.018(5)',
    letterAttachmentId: SYNTH.evidence,
    letterDate: '2027-06-20',
    receivedAt: '2027-06-21T14:00:00.000Z',
    dueAt: '2027-07-21T21:00:00.000Z',
    substanceId: SYNTH.methylphenidate,
    scope: 'SYNTH : RSA de la période 2027.',
  });
  await t.hcRequests.linkReport(t.as('regulatory_affairs'), req.id as UUID, { reportId: id });
  return { id, req };
}

const sendEvent = async <T>(
  t: M2TestBed,
  def: Parameters<ReturnType<M2TestBed['core']['events']['forModule']>['publish']>[1],
  payload: T,
) => {
  await t.core.transaction(t.system(), (tctx) =>
    t.core.events.forModule('m6').publish(tctx, def as never, payload as never),
  );
  await t.core.flush();
};

describe('M2-10 client M6', () => {
  it('REQ-M2-006 : note au réviseur signée exigée, puis soumission en paquet par M6', async () => {
    const t = createM2TestBed('2027-06-22T15:00:00Z');
    const { id, req } = await readyToSubmit(t);
    const noNtr = await t.reports
      .submit(t.as('regulatory_affairs'), id, { channel: 'CESG_USP' })
      .catch((e: unknown) => e);
    expect(isBiovigilError(noNtr) && noNtr.i18nKey).toBe('m2.errors.ntr_not_signed');
    const ntr = await t.documents.createNoteToReviewer(t.as('regulatory_affairs'), id);
    await signDoc(t, t.as('pv_head'), ntr.versionId);
    const out = await t.reports.submit(t.as('regulatory_affairs'), id, { channel: 'CESG_USP' });
    const sent = t.m6Fake.requests[0];
    expect(sent?.sourceRef).toBe(`m2:report:${id}`);
    expect(sent?.authority).toBe('HC_MHPD');
    expect(sent?.deadlineId).toBe(req.deadlineId);
    expect(sent?.documentVersionIds).toHaveLength(2);
    // Idempotence : un second envoi rend la même soumission.
    const again = await t.reports.submit(t.as('regulatory_affairs'), id, { channel: 'CESG_USP' });
    expect(again.submissionId).toBe(out.submissionId);
    expect(t.core.events.published('safety.report.submission_requested').length).toBeGreaterThan(0);

    // Envoi puis accusé officiel : échéance de la demande satisfaite à la réception officielle.
    t.clock.set(new Date('2027-06-22T17:00:00Z'));
    await sendEvent(t, submissionTransmissionSent, {
      transmissionId: SYNTH.evidence,
      submissionId: out.submissionId,
      channel: 'CESG_USP',
      mode: 'package',
      environment: 'production',
      attempt: 1,
      sentAt: '2027-06-22T15:30:00.000Z',
    });
    expect((await t.store.get('report', id))?.status).toBe('submitted');
    await sendEvent(t, submissionReceiptConfirmed, {
      submissionId: out.submissionId,
      transmissionId: SYNTH.evidence,
      sourceModule: 'm2',
      sourceRef: `m2:report:${id}`,
      deadlineId: req.deadlineId,
      hcOfficialReceiptAt: '2027-06-22T16:00:00.000Z',
      deemedReceiptDate: '2027-06-22',
      channel: 'CESG_USP',
    });
    expect((await t.store.get('report', id))?.status).toBe('acknowledged');
    const r = await t.hcRequests.get(t.as('qa'), req.id as UUID);
    expect(r.status).toBe('closed');
    const dl = r.deadlines.find((d) => d.id === req.deadlineId);
    expect(dl?.status).toBe('met');
    expect(dl?.metAt).toBe('2027-06-22T16:00:00.000Z');
  });

  it('rejet de validation : échéance maintenue ouverte et alerte', async () => {
    const t = createM2TestBed('2027-06-22T15:00:00Z');
    const { id, req } = await readyToSubmit(t);
    const ntr = await t.documents.createNoteToReviewer(t.as('regulatory_affairs'), id);
    await signDoc(t, t.as('pv_head'), ntr.versionId);
    const out = await t.reports.submit(t.as('regulatory_affairs'), id, { channel: 'CESG_USP' });
    await sendEvent(t, submissionHcValidationRejected, {
      submissionId: out.submissionId,
      transmissionId: SYNTH.evidence,
      reportAckId: SYNTH.evidence,
    });
    const r = await t.hcRequests.get(t.as('qa'), req.id as UUID);
    expect(r.deadlines.find((d) => d.id === req.deadlineId)?.status).toBe('open');
    const q = await t.biz.tasks.myQueue(t.as('pv_head'), { includeRoleQueues: true });
    expect(q.items.map((x) => x.type)).toContain('m2.deadline.late_justification');
  });

  it('client HTTP : corps validé par le contrat de M6, refus traduit', async () => {
    const client = new HttpM6SubmissionClient({
      baseUrl: 'http://m6.test',
      fetch: async () => ({ ok: false, status: 409, json: async () => ({}) }),
    });
    const err = await client
      .request({
        sourceModule: 'm2',
        sourceRef: 'm2:report:x',
        authority: 'HC_MHPD',
        documentVersionIds: [SYNTH.evidence],
      })
      .catch((e: unknown) => e);
    expect(isBiovigilError(err) && err.i18nKey).toBe('m2.errors.m6_refused');
  });
});
