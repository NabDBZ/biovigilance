// Mesures étrangères (M2-16) : retard au-delà de 72 h justifié, courriel de secours (preuve, dépôt
// ESG dû), formulaire de suivi, BPF ou qualité (tâche M4), PSQ obligatoire. Données synthétiques.
import { isBiovigilError, type RequestContext, type UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { createM2TestBed, SYNTH, type M2TestBed } from '../test-support/setup.js';

const AUTH = '019ac700-0000-7000-8000-0000000000aa' as UUID;

async function setup(now: string) {
  const t = createM2TestBed(now);
  await t.core.transaction(t.as('pv_head'), (tctx) =>
    t.store.insert(tctx, 'foreignAuthority', {
      id: AUTH,
      code: 'TGA',
      name: 'SYNTH TGA',
      country: 'AU',
      partA: true,
      partB: true,
      partC: true,
      humanDrugs: true,
      method: 'manual_web_review',
      sourceUrls: [],
      checkEveryHours: 24,
      hcListVersion: '2026-10-01',
      active: true,
      inactiveJustification: null,
      updatedAt: '2026-10-01T00:00:00.000Z',
      deletedAt: null,
      deletedReason: null,
    }),
  );
  return t;
}

async function ready(t: M2TestBed, opts: { gmp?: boolean; followUp?: boolean } = {}) {
  const fa = await t.foreignActions.create(t.as('pv_specialist'), {
    authorityId: AUTH,
    part: 'B',
    actionType: 'label_change',
    title: 'SYNTH',
    country: 'AU',
    substanceId: SYNTH.oxycodone,
    awarenessAt: '2027-05-01T13:00:00.000Z',
    awarenessSource: 'licensor',
  });
  const id = fa.id as UUID;
  await t.foreignActions.triage(t.as('pv_specialist'), id, {
    applicability: 'in_scope',
    affectedPresentationIds: [SYNTH.din99999902],
  });
  const notQhp = await t.foreignActions
    .qhpAssessment(t.as('pv_specialist'), id, {
      seriousRisk: true,
      safetyRelated: true,
      gmpOrQuality: false,
      isSignificantChange: false,
      assessment: 'SYNTH',
    })
    .catch((e: unknown) => e);
  expect(isBiovigilError(notQhp) && notQhp.code).toBe('FORBIDDEN');
  await t.foreignActions.qhpAssessment(t.as('pv_head'), id, {
    seriousRisk: true,
    safetyRelated: true,
    gmpOrQuality: opts.gmp ?? false,
    isSignificantChange: false,
    assessment: 'SYNTH',
  });
  const { documentId } = await t.foreignActions.notice(t.as('pv_specialist'), id, {
    canadianActions: 'SYNTH : mise à jour de la monographie prévue.',
    followUpDecisionPending: opts.followUp ?? false,
    combineWithSigChange: false,
  });
  const ctx: RequestContext = t.as('pv_head');
  const v = (await t.biz.documents.get(ctx, documentId as UUID)).currentVersion;
  await t.biz.documents.submitForReview(ctx, v.id);
  const ch = await t.platform.esign.createChallenge(ctx, {
    target: { kind: 'document_version', documentVersionId: v.id },
    meaning: 'approved',
  });
  await t.platform.esign.sign(ctx, t.proof(ctx, ch));
  return { id, versionId: v.id };
}

describe('M2-16 mesures prises à l’étranger', () => {
  it('au-delà de 72 h : justification de retard obligatoire', async () => {
    const t = await setup('2027-05-01T14:00:00Z');
    const { id } = await ready(t);
    t.clock.set(new Date('2027-05-04T14:00:00Z'));
    const late = await t.foreignActions
      .submit(t.as('regulatory_affairs'), id, { channel: 'esg_form' })
      .catch((e: unknown) => e);
    expect(isBiovigilError(late) && late.i18nKey).toBe('m2.errors.late_justification_required');
    await t.foreignActions.submit(t.as('regulatory_affairs'), id, {
      channel: 'esg_form',
      lateJustification: 'SYNTH : panne du portail.',
    });
    const n = t.core.events.published('safety.foreign_action.notified')[0];
    expect((n?.payload as { withinDeadline: boolean }).withinDeadline).toBe(false);
  });

  it('REQ-M2-024 : courriel de secours : 72 h satisfaites par la preuve, dépôt ESG dû', async () => {
    const t = await setup('2027-05-01T14:00:00Z');
    const { id } = await ready(t);
    const mail = await t.core.storage.put(t.as('pv_head'), {
      bytes: new TextEncoder().encode('SYNTH : courriel envoyé à Santé Canada'),
      mime: 'message/rfc822',
      filename: 'courriel-secours.eml',
    });
    await t.foreignActions.submit(t.as('pv_head'), id, {
      channel: 'email_fallback_then_esg',
      emailEvidenceAttachmentId: mail.fileId,
    });
    const d = await t.platform.deadlines.listForEntity({
      module: 'm2',
      type: 'm2_foreign_action',
      id,
    });
    expect(d.find((x) => x.rule === 'M2_HC_FOREIGN_ACTION_72H')?.status).toBe('met');
    expect(d.map((x) => x.rule)).toContain('M2_HC_FOREIGN_EMAIL_FALLBACK_ESG');
  });

  it('BPF ou qualité : tâche « aviser M4 » ; suivi déposé puis clôture', async () => {
    const t = await setup('2027-05-01T14:00:00Z');
    const { id, versionId } = await ready(t, { gmp: true, followUp: true });
    const q = await t.biz.tasks.myQueue(t.as('qa'), { includeRoleQueues: true });
    expect(q.items.map((x) => x.type)).toContain('m2.foreign_action.notify_m4');
    await t.foreignActions.submit(t.as('regulatory_affairs'), id, {
      channel: 'online_form_gmp_quality',
    });
    const fu = await t.foreignActions.followUp(t.as('pv_head'), id, {
      documentVersionId: versionId,
    });
    expect(fu.submissionId).toBeTruthy();
    expect((await t.store.get('foreignAction', id))?.status).toBe('closed');
  });
});
