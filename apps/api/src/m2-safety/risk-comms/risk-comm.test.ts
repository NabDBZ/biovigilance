// Communications sur les risques (M2-20) : chemin critique, brouillon CRPS, version bilingue,
// copies signées, diffusion, rapport à 14 j, refus du gabarit CRPS hors approbation.
import { isBiovigilError, type UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { SYNTH, createM2TestBed, type M2TestBed } from '../test-support/setup.js';

const ref = (id: string) => ({
  module: 'm2' as const,
  type: 'm2_risk_communication',
  id: id as UUID,
});

async function toSigned(t: M2TestBed, id: UUID) {
  const ra = t.as('regulatory_affairs');
  const spec = t.as('pv_specialist');
  await t.riskComms.createDraft(spec, id, { language: 'fr' });
  await t.riskComms.transition(ra, id, { to: 'submitted_to_hc' });
  await t.riskComms.transition(spec, id, {
    to: 'hc_revisions',
    reason: 'SYNTH : commentaires de SC.',
  });
  await t.riskComms.transition(ra, id, { to: 'submitted_to_hc' });
  await t.riskComms.transition(spec, id, { to: 'hc_approved' });
  await t.riskComms.transition(spec, id, { to: 'translating' });
  const noEn = await t.riskComms
    .transition(spec, id, { to: 'translation_verified' })
    .catch((e: unknown) => e);
  expect(isBiovigilError(noEn) && noEn.i18nKey).toBe('m2.errors.risk_comm_bilingual_required');
  await t.riskComms.patch(spec, id, {
    finalFrVersionId: SYNTH.evidence,
    finalEnVersionId: SYNTH.din99999901,
    distributionPlan: { groups: ['pharmacists', 'physicians'], methods: ['email', 'mail'] },
  });
  await t.riskComms.transition(spec, id, { to: 'translation_verified' });
  const head = t.as('pv_head');
  const ch = await t.riskComms.signChallenge(head, id);
  await t.riskComms.transition(head, id, { to: 'signed', esign: t.proof(head, ch) });
}

describe('M2-20 communications sur les risques', () => {
  it('@REQ-M2-032 Scénario: Rapport de diffusion de la CRPS à 14 jours', async () => {
    const t = createM2TestBed('2027-04-20T14:00:00Z');
    const rc = await t.riskComms.create(t.as('pv_head'), {
      type: 'hprc_hcp',
      priority: 'standard',
      substanceId: SYNTH.oxycodone,
      presentationIds: [SYNTH.din99999902],
      agreedWithHcAt: '2027-04-19T14:00:00Z',
    });
    expect(rc.number).toMatch(/^BIO-HPRC-2027-/);
    const id = rc.id as UUID;
    const [cp] = await t.platform.deadlines.listForEntity(ref(id));
    // 25 j ouvrables comptés en jours civils (valeur prudente, m2.hprc.use_business_days = faux).
    expect(cp?.rule).toBe('M2_HC_HPRC_STANDARD');
    expect(Date.parse(cp!.dueAt)).toBe(Date.parse('2027-05-14T23:59:59-04:00'));
    await toSigned(t, id);
    t.clock.set(new Date('2027-05-10T14:00:00Z'));
    const diss = await t.riskComms.transition(t.as('regulatory_affairs'), id, {
      to: 'disseminated',
    });
    expect(diss.disseminatedAt).toBe('2027-05-10T14:00:00.000Z');
    const d14 = (await t.platform.deadlines.listForEntity(ref(id))).find(
      (d) => d.rule === 'M2_HC_HPRC_DISTRIBUTION_14D',
    );
    expect(Date.parse(d14!.dueAt)).toBe(Date.parse('2027-05-24T23:59:59-04:00'));
    expect(t.core.events.published('safety.risk_communication.disseminated')).toHaveLength(1);
    t.clock.set(new Date('2027-05-20T14:00:00Z'));
    const done = await t.riskComms.reportDistribution(t.as('regulatory_affairs'), id, {
      groups: ['pharmacists', 'physicians'],
      methods: ['email'],
      recipientsReached: 1250,
      sentAt: '2027-05-20T13:00:00Z',
    });
    expect(done).toMatchObject({ status: 'distribution_reported', recipientsReached: 1250 });
    const after = (await t.platform.deadlines.listForEntity(ref(id))).filter((d) => d.metAt);
    expect(after.map((d) => d.rule).sort()).toEqual([
      'M2_HC_HPRC_DISTRIBUTION_14D',
      'M2_HC_HPRC_STANDARD',
    ]);
    await t.riskComms.transition(t.as('pv_head'), id, { to: 'closed' });
  });

  it('@REQ-M2-032 refus d’utiliser le gabarit CRPS sans approbation de Santé Canada', async () => {
    const t = createM2TestBed('2027-04-20T14:00:00Z');
    const company = await t.riskComms.create(t.as('pv_head'), {
      type: 'company_communication',
      priority: 'standard',
      substanceId: SYNTH.oxycodone,
      agreedWithHcAt: '2027-04-19T14:00:00Z',
    });
    const err = await t.riskComms
      .createDraft(t.as('pv_specialist'), company.id as UUID, {})
      .catch((e: unknown) => e);
    expect(isBiovigilError(err) && err.i18nKey).toBe(
      'm2.errors.hprc_template_requires_hc_approval',
    );
    // CRPS non approuvée : aucun saut vers la signature ou la diffusion.
    const rc = await t.riskComms.create(t.as('pv_head'), {
      type: 'hprc_public',
      priority: 'urgent',
      substanceId: SYNTH.oxycodone,
      agreedWithHcAt: '2027-04-20T10:00:00Z',
    });
    const [cp] = await t.platform.deadlines.listForEntity(ref(rc.id));
    expect(cp?.rule).toBe('M2_HC_HPRC_URGENT_48H');
    expect(Date.parse(cp!.dueAt)).toBe(Date.parse('2027-04-22T10:00:00Z'));
    const jump = await t.riskComms
      .transition(t.as('regulatory_affairs'), rc.id as UUID, { to: 'disseminated' })
      .catch((e: unknown) => e);
    expect(isBiovigilError(jump) && jump.code).toBe('INVALID_STATE');
  });
});
