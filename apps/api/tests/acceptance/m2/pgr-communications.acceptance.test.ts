// Tests d'acceptation M2 (spec §13 « PGR et communications » et compléments) — lots M2-15 à M2-20.
// Titres identiques à `pgr-communications.feature`. Données 100 % synthétiques.
import { isBiovigilError, type RequestContext, type UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { seedAuthority } from '../../../src/m2-safety/test-support/search-records.js';
import {
  createM2TestBed,
  SYNTH,
  type M2TestBed,
} from '../../../src/m2-safety/test-support/setup.js';
import { assessedSignal, detectedSignal } from '../../../src/m2-safety/test-support/signals.js';

const ref = (type: string, id: string) => ({ module: 'm2' as const, type, id: id as UUID });

async function signDoc(t: M2TestBed, ctx: RequestContext, documentId: UUID) {
  const v = (await t.biz.documents.get(ctx, documentId)).currentVersion;
  await t.biz.documents.submitForReview(ctx, v.id);
  const ch = await t.platform.esign.createChallenge(ctx, {
    target: { kind: 'document_version', documentVersionId: v.id },
    meaning: 'approved',
  });
  await t.platform.esign.sign(ctx, t.proof(ctx, ch));
}

const CSA_RMP = {
  substanceId: SYNTH.oxycodone,
  presentationIds: [SYNTH.din99999902],
  type: 'licensor_reference_with_csa',
  basis: 'administrative_submission_carryover',
  versionLabel: '1.0',
  referenceRmpAttachmentId: SYNTH.evidence,
} as const;

/** PGR accepté (documents signés, approbation interne signée, soumis, accepté). */
async function acceptedRmp(t: M2TestBed, withConcern = true) {
  const spec = t.as('pv_specialist');
  const head = t.as('pv_head');
  const ra = t.as('regulatory_affairs');
  const id = (await t.rmps.create(spec, CSA_RMP)).id as UUID;
  if (withConcern) {
    await t.rmps.addConcern(spec, id, {
      category: 'important_identified_risk',
      term: 'SYNTH : dépression respiratoire',
      signalId: await detectedSignal(t),
    });
  }
  for (const kind of ['csa', 'summary_fr', 'summary_en', 'note_to_reviewer'] as const) {
    const { documentId } = await t.rmps.createDocument(spec, id, { kind });
    await signDoc(t, head, documentId as UUID);
  }
  await t.rmps.transition(spec, id, { to: 'in_review' });
  const ch = await t.rmps.signChallenge(head, id);
  await t.rmps.transition(head, id, { to: 'approved_internal', esign: t.proof(head, ch) });
  await t.rmps.transition(ra, id, { to: 'submitted' });
  await t.rmps.transition(ra, id, { to: 'under_hc_review' });
  return id;
}

describe('Fonctionnalité: PGR, veille étrangère et communications', () => {
  it('@REQ-M2-030 Scénario: Échéance de 90 jours du CSO-tRMP', async () => {
    const t = createM2TestBed('2027-09-02T14:00:00Z');
    // Étant donné un PGR "cso_trmp" pour la méthadone avec une lettre de conditions du 2027-09-01
    const r = await t.rmps.create(t.as('pv_specialist'), {
      substanceId: SYNTH.oxycodone,
      presentationIds: [SYNTH.din99999902],
      type: 'cso_trmp',
      basis: 'din_terms_conditions',
      versionLabel: '1.0',
      tcLetterDate: '2027-09-01',
    });
    // Alors l'échéance "M2_HC_CSO_TRMP_90D" est le "2027-11-30"
    const [dl] = await t.platform.deadlines.listForEntity(ref('m2_risk_management_plan', r.id));
    expect(dl?.rule).toBe('M2_HC_CSO_TRMP_90D');
    expect(Date.parse(dl!.dueAt)).toBe(Date.parse('2027-11-30T23:59:59-05:00'));
    // Et les échéances à 24, 30 et 48 mois sont créées pour les engagements d'études
    const due = (await t.commitments.list(t.as('pv_head'), r.id as UUID)).items.map((c) => [
      c.ruleCode,
      c.dueAt,
    ]);
    expect(due).toEqual(
      expect.arrayContaining([
        ['M2_HC_CSO_RETRO_PASS_24M', '2029-09-01'],
        ['M2_HC_CSO_RETRO_PASS_REPORT_30M', '2030-03-01'],
        ['M2_HC_CSO_PROSP_PASS_FINAL_48M', '2031-09-01'],
      ]),
    );
  });

  it('@REQ-M2-032 Scénario: Rapport de diffusion de la CRPS à 14 jours', async () => {
    const t = createM2TestBed('2027-04-20T14:00:00Z');
    const spec = t.as('pv_specialist');
    const ra = t.as('regulatory_affairs');
    const head = t.as('pv_head');
    const id = (
      await t.riskComms.create(head, {
        type: 'hprc_hcp',
        priority: 'expedited',
        substanceId: SYNTH.oxycodone,
        agreedWithHcAt: '2027-04-19T14:00:00Z',
      })
    ).id as UUID;
    await t.riskComms.createDraft(spec, id, {});
    await t.riskComms.transition(ra, id, { to: 'submitted_to_hc' });
    await t.riskComms.transition(spec, id, { to: 'hc_approved' });
    await t.riskComms.transition(spec, id, { to: 'translating' });
    await t.riskComms.patch(spec, id, {
      finalFrVersionId: SYNTH.evidence,
      finalEnVersionId: SYNTH.din99999901,
      distributionPlan: { groups: ['physicians'], methods: ['email'] },
    });
    await t.riskComms.transition(spec, id, { to: 'translation_verified' });
    const ch = await t.riskComms.signChallenge(head, id);
    await t.riskComms.transition(head, id, { to: 'signed', esign: t.proof(head, ch) });
    // Étant donné une CRPS diffusée le "2027-05-10"
    t.clock.set(new Date('2027-05-10T14:00:00Z'));
    await t.riskComms.transition(ra, id, { to: 'disseminated' });
    // Alors l'échéance "M2_HC_HPRC_DISTRIBUTION_14D" est le "2027-05-24"
    const d14 = (await t.platform.deadlines.listForEntity(ref('m2_risk_communication', id))).find(
      (d) => d.rule === 'M2_HC_HPRC_DISTRIBUTION_14D',
    );
    expect(Date.parse(d14!.dueAt)).toBe(Date.parse('2027-05-24T23:59:59-04:00'));
    // Et le gabarit CRPS est refusé pour une communication non approuvée
    const company = await t.riskComms.create(head, {
      type: 'company_communication',
      priority: 'standard',
      substanceId: SYNTH.oxycodone,
      agreedWithHcAt: '2027-05-10T13:00:00Z',
    });
    const err = await t.riskComms
      .createDraft(spec, company.id as UUID, {})
      .catch((e: unknown) => e);
    expect(isBiovigilError(err) && err.i18nKey).toBe(
      'm2.errors.hprc_template_requires_hc_approval',
    );
  });

  it("@REQ-M2-027 @REQ-M2-036 Scénario: PGR d'une présentation administrative, préoccupations ICH E2E et soumission via M6", async () => {
    const t = createM2TestBed('2027-05-03T14:00:00Z');
    const ra = t.as('regulatory_affairs');
    const id = await acceptedRmp(t);
    // Alors la soumission M6 porte les versions signées des documents
    const req = t.m6Fake.requests.at(-1);
    expect(req).toMatchObject({ authority: 'HC_MHPD', sourceRef: `m2:rmp:${id}` });
    expect(req?.documentVersionIds).toHaveLength(4);
    // Et une demande de clarification reçoit une échéance de 15 jours
    await t.rmps.transition(ra, id, { to: 'clarification_requested', reason: 'SYNTH : BSPI.' });
    const clar = (
      await t.platform.deadlines.listForEntity(ref('m2_risk_management_plan', id))
    ).find((d) => d.rule === 'M2_HC_RMP_CLARIFICATION');
    expect(Date.parse(clar!.dueAt)).toBe(Date.parse('2027-05-18T23:59:59-04:00'));
    await t.rmps.transition(ra, id, { to: 'under_hc_review' });
    await t.rmps.transition(ra, id, { to: 'accepted' });
    // Et la nouvelle version reprend les préoccupations du PGR antérieur
    await t.rmps.transition(t.as('pv_head'), id, { to: 'update_required', reason: 'SYNTH' });
    const v2 = await t.rmps.create(t.as('pv_specialist'), {
      ...CSA_RMP,
      versionLabel: '2.0',
      previousVersionId: id,
    });
    const concerns = (await t.rmps.listConcerns(ra, v2.id as UUID)).items;
    expect(concerns).toEqual([expect.objectContaining({ category: 'important_identified_risk' })]);
  });

  it("@REQ-M2-028 Scénario: Mesures d'un PGR accepté suivies selon leur échéancier", async () => {
    const t = createM2TestBed('2027-05-03T14:00:00Z');
    const owner = t.as('pv_specialist');
    const id = (await t.rmps.create(owner, CSA_RMP)).id as UUID;
    // Étant donné un engagement d'atténuation avec une échéance
    const c = await t.commitments.create(owner, id, {
      kind: 'additional_rmm',
      description: 'SYNTH : programme éducatif.',
      dueAt: '2027-06-01',
      ownerId: owner.actor.id,
    });
    // Quand l'échéance est dépassée
    t.clock.set(new Date('2027-06-03T14:00:00Z'));
    await t.jobs.run(t.system(), { job: 'commitments_overdue' });
    // Alors l'engagement passe en retard et une alerte est publiée
    expect((await t.store.get('commitment', c.id))?.status).toBe('overdue');
    expect(t.core.events.published('safety.rmp_commitment.overdue')).toHaveLength(1);
    // Et il n'est terminé qu'avec une preuve
    const noProof = await t.commitments
      .patch(owner, c.id as UUID, { status: 'completed' })
      .catch((e: unknown) => e);
    expect(isBiovigilError(noProof) && noProof.code).toBe('VALIDATION');
    await t.commitments.patch(owner, c.id as UUID, {
      status: 'completed',
      evidenceDocumentId: SYNTH.evidence,
    });
  });

  it('@REQ-M2-029 Scénario: PGR accepté avant le 1er avril 2027 marqué « PGR existant »', async () => {
    // Étant donné un PGR accepté le "2027-03-15"
    const t = createM2TestBed('2027-03-15T14:00:00Z');
    const before = await acceptedRmp(t, false);
    await t.rmps.transition(t.as('regulatory_affairs'), before, { to: 'accepted' });
    // Alors il est marqué « PGR existant » au sens des dispositions agiles
    expect((await t.rmps.get(t.as('pv_head'), before)).existingAgileRmp).toBe(true);
    // Et un PGR accepté le "2027-04-02" ne l'est pas
    const t2 = createM2TestBed('2027-04-02T14:00:00Z');
    const after = await acceptedRmp(t2, false);
    await t2.rmps.transition(t2.as('regulatory_affairs'), after, { to: 'accepted' });
    expect((await t2.rmps.get(t2.as('pv_head'), after)).existingAgileRmp).toBe(false);
  });

  it('@REQ-M2-035 Scénario: Sous-traitance : Biomed reste responsable des délais', async () => {
    const t = createM2TestBed('2027-05-03T14:00:00Z');
    // Étant donné une mesure étrangère connue d'abord par un partenaire mandaté
    const fda = await seedAuthority(t, 'FDA', { country: 'US' });
    const fa = await t.foreignActions.create(t.as('pv_specialist'), {
      authorityId: fda.id,
      part: 'A',
      actionType: 'risk_communication',
      title: 'SYNTH : alerte reçue par le partenaire',
      country: 'US',
      substanceId: SYNTH.oxycodone,
      awarenessAt: '2027-05-02T09:00:00Z',
      awarenessSource: 'partner',
    });
    // Alors l'échéance de 72 h court depuis la connaissance par le partenaire
    const [dl] = await t.platform.deadlines.listForEntity(ref('m2_foreign_action', fa.id));
    expect(Date.parse(dl!.dueAt)).toBe(Date.parse('2027-05-05T09:00:00Z'));
    // Et un engagement délégué à un partenaire d'un plan conjoint garde un propriétaire Biomed
    const owner = t.as('pv_head');
    const joint = await t.rmps.create(t.as('pv_specialist'), {
      substanceId: SYNTH.oxycodone,
      presentationIds: [SYNTH.din99999902],
      type: 'joint_cso_trmp',
      basis: 'din_terms_conditions',
      versionLabel: '1.0',
      tcLetterDate: '2027-05-01',
      collaborators: [
        { partnerId: SYNTH.evidence, responsibilities: 'SYNTH : étude rétrospective.' },
      ],
    });
    const c = await t.commitments.create(owner, joint.id as UUID, {
      kind: 'retrospective_pass',
      description: 'SYNTH : étude menée par le partenaire.',
      ruleCode: 'M2_HC_CSO_RETRO_PASS_24M',
      ownerId: owner.actor.id,
      delegatedPartnerId: SYNTH.evidence,
    });
    expect(c).toMatchObject({ ownerId: owner.actor.id, delegatedPartnerId: SYNTH.evidence });
    expect(c.dueAt).toBe('2029-05-01');
  });

  it('@REQ-M2-022 Scénario: Chaque cycle de veille laisse une preuve, même vide', async () => {
    // Étant donné l'autorité "TGA" avec une veille toutes les 24 h
    const t = createM2TestBed('2027-03-12T16:00:00Z', {
      foreignWatch: {
        sleep: async () => undefined,
        connectors: { rss: { fetchItems: async () => [] } },
      },
    });
    const a = await seedAuthority(t, 'TGA', {
      method: 'rss',
      sourceUrls: ['https://example.org/synthetic-feed.xml'],
    });
    // Quand le connecteur s'exécute sans résultat
    await t.jobs.run(t.system(), { job: 'foreign_watch_due' });
    // Alors un "M2ForeignWatchRun" et un "SearchRecord" sont créés avec 0 résultat
    const runs = await t.store.find('foreignWatchRun', { authorityId: a.id });
    expect(runs).toEqual([expect.objectContaining({ status: 'ok', itemsMatched: 0 })]);
    expect(t.searchRecords.records).toEqual([
      expect.objectContaining({ source: 'foreign_authority', resultsCount: 0 }),
    ]);
  });

  it("@REQ-M2-033 Scénario: Mise à jour de l'étiquette suivie jusqu'à sa mise en œuvre", async () => {
    const t = createM2TestBed('2027-03-01T15:00:00Z');
    // Étant donné un signal évalué dont la décision crée une action « mise à jour de l'étiquette »
    const id = await assessedSignal(t);
    const head = t.as('pv_head');
    const ch = await t.signals.signChallenge(head, id, 'approved');
    await t.signals.decide(head, id, {
      decisionRationale: 'SYNTH : mise à jour de la monographie.',
      conclusion: 'identified_risk',
      actions: [
        {
          type: 'label_update',
          description: 'SYNTH : section 7 de la monographie.',
          ownerId: t.as('regulatory_affairs').actor.id,
          linkedEntityRef: { module: 'm5', entityType: 'label_update', entityId: SYNTH.evidence },
        },
        {
          type: 'licensor_communication',
          description: 'SYNTH : informer le concédant.',
          ownerId: head.actor.id,
        },
      ],
      esign: t.proof(head, ch),
    });
    // Alors la décision est publiée pour M5 avec l'action
    const [decided] = t.core.events.published('safety.signal.decided');
    expect(JSON.stringify(decided?.payload)).toContain('label_update');
    // Et le signal ne peut être clos tant que l'action n'est pas terminée
    const early = await t.signals.close(head, id, { rationale: 'SYNTH' }).catch((e: unknown) => e);
    expect(isBiovigilError(early) && early.i18nKey).toBe('m2.errors.signal_actions_open');
    const actions = await t.store.find('signalAction', { signalId: id });
    for (const a of actions) {
      await t.signals.patchAction(head, id, a.id as UUID, { status: 'in_progress' });
      await t.signals.patchAction(head, id, a.id as UUID, { status: 'completed' });
    }
    const closed = await t.signals.close(head, id, { rationale: 'SYNTH : étiquette mise à jour.' });
    expect(closed.status).toBe('closed');
  });
});
