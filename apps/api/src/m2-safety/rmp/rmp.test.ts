// PGR (M2-18) et engagements / CSO-tRMP (M2-19) : cycle complet d'un PGR fictif, nouvelle
// version, clarifications, CSO-tRMP (90 j, 24, 30 et 48 mois), retards. Données synthétiques.
import { isBiovigilError, type RequestContext, type UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { SYNTH, createM2TestBed, type M2TestBed } from '../test-support/setup.js';
import { detectedSignal } from '../test-support/signals.js';

async function signDoc(t: M2TestBed, ctx: RequestContext, documentId: UUID) {
  const v = (await t.biz.documents.get(ctx, documentId)).currentVersion;
  await t.biz.documents.submitForReview(ctx, v.id);
  const ch = await t.platform.esign.createChallenge(ctx, {
    target: { kind: 'document_version', documentVersionId: v.id },
    meaning: 'approved',
  });
  await t.platform.esign.sign(ctx, t.proof(ctx, ch));
}

const BASE = {
  substanceId: SYNTH.oxycodone,
  presentationIds: [SYNTH.din99999902],
  type: 'licensor_reference_with_csa',
  basis: 'administrative_submission_carryover',
  versionLabel: '1.0',
  referenceRmpAttachmentId: SYNTH.evidence,
} as const;

/** PGR prêt à soumettre (documents signés, approbation interne signée). */
async function approvedRmp(t: M2TestBed, body: Record<string, unknown> = {}) {
  const spec = t.as('pv_specialist');
  const head = t.as('pv_head');
  const r = await t.rmps.create(spec, { ...BASE, ...body });
  const id = r.id as UUID;
  const sig = await detectedSignal(t);
  await t.rmps.addConcern(spec, id, {
    category: 'important_identified_risk',
    term: 'SYNTH : dépression respiratoire',
    meddraPtCode: 10038678,
    signalId: sig,
  });
  for (const kind of ['csa', 'summary_fr', 'summary_en', 'note_to_reviewer'] as const) {
    const { documentId } = await t.rmps.createDocument(spec, id, { kind, language: 'fr' });
    await signDoc(t, head, documentId as UUID);
  }
  await t.rmps.transition(spec, id, { to: 'in_review' });
  const ch = await t.rmps.signChallenge(head, id);
  await t.rmps.transition(head, id, { to: 'approved_internal', esign: t.proof(head, ch) });
  return id;
}

describe('M2-18 PGR : registre, documents et cycle', () => {
  it('@REQ-M2-027 @REQ-M2-036 Scénario: Cycle complet d’un PGR fictif puis nouvelle version', async () => {
    const t = createM2TestBed('2027-05-03T14:00:00Z');
    const id = await approvedRmp(t);
    const r0 = await t.rmps.get(t.as('pv_head'), id);
    expect(r0.status).toBe('approved_internal');
    expect(r0.concerns).toHaveLength(1);
    expect(r0.csaDocumentId && r0.summaryFrDocumentId && r0.summaryEnDocumentId).toBeTruthy();
    const ra = t.as('regulatory_affairs');
    const sub = await t.rmps.transition(ra, id, { to: 'submitted' });
    expect(sub.submissionId).toBeTruthy();
    expect(t.m6Fake.requests.at(-1)).toMatchObject({ authority: 'HC_MHPD', sourceModule: 'm2' });
    expect(t.m6Fake.requests.at(-1)?.documentVersionIds).toHaveLength(4);
    expect(t.core.events.published('safety.rmp.submitted')).toHaveLength(1);
    await t.rmps.transition(ra, id, { to: 'under_hc_review' });
    // Demande de clarification : 15 j (borne prudente de 15 à 30 j).
    await t.rmps.transition(ra, id, {
      to: 'clarification_requested',
      reason: 'SYNTH : lettre du BSPI.',
    });
    const clar = (
      await t.platform.deadlines.listForEntity({
        module: 'm2',
        type: 'm2_risk_management_plan',
        id,
      })
    ).find((d) => d.rule === 'M2_HC_RMP_CLARIFICATION');
    expect(Date.parse(clar!.dueAt)).toBe(Date.parse('2027-05-18T23:59:59-04:00'));
    await t.rmps.transition(ra, id, { to: 'under_hc_review' });
    const accepted = await t.rmps.transition(ra, id, { to: 'accepted' });
    expect(accepted.acceptedAt).toBe('2027-05-03');
    expect((await t.rmps.get(ra, id)).existingAgileRmp).toBe(false);
    // Les risques changent : mise à jour requise (30 j), nouvelle version, ancienne remplacée.
    await t.rmps.transition(t.as('pv_head'), id, {
      to: 'update_required',
      reason: 'SYNTH : nouveau risque.',
    });
    const v2 = await t.rmps.create(t.as('pv_specialist'), {
      ...BASE,
      versionLabel: '2.0',
      previousVersionId: id,
    });
    expect(v2.previousVersionId).toBe(id);
    expect((await t.rmps.listConcerns(ra, v2.id as UUID)).items).toHaveLength(1);
    const dup = await t.rmps
      .create(t.as('pv_specialist'), { ...BASE, versionLabel: '2.1', previousVersionId: id })
      .catch((e: unknown) => e);
    expect(isBiovigilError(dup) && dup.code).toBe('CONFLICT');
  });

  it('refus : transition interdite, approbation sans signature, soumission de documents non signés', async () => {
    const t = createM2TestBed('2027-05-03T14:00:00Z');
    const spec = t.as('pv_specialist');
    const r = await t.rmps.create(spec, BASE);
    const id = r.id as UUID;
    const jump = await t.rmps.transition(spec, id, { to: 'accepted' }).catch((e: unknown) => e);
    expect(isBiovigilError(jump) && jump.code).toBe('INVALID_STATE');
    await t.rmps.transition(spec, id, { to: 'in_review' });
    const noSign = await t.rmps
      .transition(t.as('pv_head'), id, { to: 'approved_internal' })
      .catch((e: unknown) => e);
    expect(isBiovigilError(noSign) && noSign.code).toBe('VALIDATION');
    const head = t.as('pv_head');
    const ch = await t.rmps.signChallenge(head, id);
    await t.rmps.transition(head, id, { to: 'approved_internal', esign: t.proof(head, ch) });
    const unsigned = await t.rmps
      .transition(t.as('regulatory_affairs'), id, { to: 'submitted' })
      .catch((e: unknown) => e);
    expect(isBiovigilError(unsigned) && unsigned.i18nKey).toBe('m2.errors.rmp_documents_missing');
  });
});

describe('M2-19 CSO-tRMP et engagements', () => {
  it('@REQ-M2-030 Scénario: Échéance de 90 jours du CSO-tRMP', async () => {
    const t = createM2TestBed('2027-09-02T14:00:00Z');
    const r = await t.rmps.create(t.as('pv_specialist'), {
      substanceId: SYNTH.oxycodone,
      presentationIds: [SYNTH.din99999902],
      type: 'cso_trmp',
      basis: 'din_terms_conditions',
      versionLabel: '1.0',
      tcLetterDate: '2027-09-01',
    });
    const id = r.id as UUID;
    const [dl] = await t.platform.deadlines.listForEntity({
      module: 'm2',
      type: 'm2_risk_management_plan',
      id,
    });
    expect(dl?.rule).toBe('M2_HC_CSO_TRMP_90D');
    expect(Date.parse(dl!.dueAt)).toBe(Date.parse('2027-11-30T23:59:59-05:00'));
    const commitments = (await t.commitments.list(t.as('pv_head'), id)).items;
    expect(commitments.map((c) => [c.ruleCode, c.dueAt])).toEqual([
      ['M2_HC_CSO_MULTISURV_ANNUAL', '2028-09-01'],
      ['M2_HC_CSO_RETRO_PASS_24M', '2029-09-01'],
      ['M2_HC_CSO_RETRO_PASS_REPORT_30M', '2030-03-01'],
      ['M2_HC_CSO_PROSP_PASS_FINAL_48M', '2031-09-01'],
    ]);
    // Un addenda canadien à un PGR UE n'est pas accepté pour un CSO-tRMP.
    const csa = await t.rmps
      .createDocument(t.as('pv_specialist'), id, { kind: 'csa' })
      .catch((e: unknown) => e);
    expect(isBiovigilError(csa) && csa.i18nKey).toBe('m2.errors.cso_trmp_requires_canadian_data');
    const body = await t.rmps.createDocument(t.as('pv_specialist'), id, {
      kind: 'body',
      language: 'en',
    });
    expect(body.documentId).toBeTruthy();
  });

  it('@REQ-M2-028 engagements : preuve obligatoire, échéance satisfaite, alerte de retard', async () => {
    const t = createM2TestBed('2027-09-02T14:00:00Z');
    const owner = t.as('pv_specialist');
    const r = await t.rmps.create(owner, { ...BASE });
    const c = await t.commitments.create(owner, r.id as UUID, {
      kind: 'additional_rmm',
      description: 'SYNTH : matériel éducatif aux prescripteurs.',
      dueAt: '2027-10-01',
      ownerId: owner.actor.id,
    });
    const noProof = await t.commitments
      .patch(owner, c.id as UUID, { status: 'completed' })
      .catch((e: unknown) => e);
    expect(isBiovigilError(noProof) && noProof.code).toBe('VALIDATION');
    const other = await t.commitments
      .patch(t.as('regulatory_affairs'), c.id as UUID, { status: 'in_progress' })
      .catch((e: unknown) => e);
    expect(isBiovigilError(other) && other.code).toBe('FORBIDDEN');
    t.clock.set(new Date('2027-10-05T14:00:00Z'));
    expect((await t.jobs.run(t.system(), { job: 'commitments_overdue' })).counts).toEqual({
      overdue: 1,
    });
    expect(t.core.events.published('safety.rmp_commitment.overdue')).toHaveLength(1);
    const done = await t.commitments.patch(owner, c.id as UUID, {
      status: 'completed',
      evidenceDocumentId: SYNTH.evidence,
    });
    expect(done).toMatchObject({ status: 'completed', evidenceDocumentId: SYNTH.evidence });
    expect(t.core.events.published('safety.rmp_commitment.completed')).toHaveLength(1);
  });

  it('plan conjoint : collaborateurs obligatoires', async () => {
    const t = createM2TestBed('2027-09-02T14:00:00Z');
    const err = await t.rmps
      .create(t.as('pv_specialist'), {
        ...BASE,
        type: 'joint_cso_trmp',
        tcLetterDate: '2027-09-01',
      })
      .catch((e: unknown) => e);
    expect(isBiovigilError(err) && err.i18nKey).toBe('m2.errors.joint_plan_collaborators_required');
  });
});
