// Tests d'acceptation M2 (spec §13) — flux du RSA (lot M2-08) et parcours du jalon D5. Titres
// identiques à `rsa.feature`. Données 100 % synthétiques.
import { ERROR_HTTP_STATUS, isBiovigilError, type UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { lockedReport, twelveCases } from '../../../src/m2-safety/test-support/fixtures.js';
import { draftingReport, finalizeReport } from '../../../src/m2-safety/test-support/flow.js';
import { createM2TestBed, SYNTH } from '../../../src/m2-safety/test-support/setup.js';

describe('Fonctionnalité: Calendrier des RSA', () => {
  it("@REQ-M2-005 Scénario: Un RSA final n'est pas soumis sans demande", async () => {
    const t = createM2TestBed();
    // Étant donné un RSA au statut "final" sans demande liée
    const id = await draftingReport(t);
    await finalizeReport(t, id);
    // Quand un utilisateur "regulatory_affairs" tente de le soumettre
    const err = await t.reports
      .submit(t.as('regulatory_affairs'), id, { channel: 'CESG_USP' })
      .catch((e: unknown) => e);
    // Alors la réponse est "409 STATE_CONFLICT" avec le message i18n "m2.errors.asrRequiresRequest"
    expect(isBiovigilError(err) && ERROR_HTTP_STATUS[err.code]).toBe(409);
    expect(isBiovigilError(err) && err.i18nKey).toBe('m2.errors.asrRequiresRequest');
  });
});

describe('Fonctionnalité: Changement important', () => {
  it('@REQ-M2-003 @REQ-M2-004 Scénario: Avis sans tarder, sans RSA joint', async () => {
    const t = createM2TestBed();
    // Étant donné un RSA en rédaction
    const id = await draftingReport(t);
    // Quand le PSQ conclut "significant_change" le "2027-07-02T14:00:00-04:00"
    t.clock.set(new Date('2027-07-02T14:00:00-04:00'));
    const out = await t.reports.concludeSignificantChange(t.as('medical_reviewer'), id, {
      conclusion: 'significant_change',
      rationale: 'SYNTH : enjeu d’innocuité émergent exigeant une action urgente.',
    });
    // Alors un avis "BIO-SCN" est créé avec une échéance "M2_HC_SIG_CHANGE_NOTIFY" au …
    const notice = await t.store.get('notice', out.noticeId as UUID);
    expect(notice?.number).toMatch(/^BIO-SCN-2027-\d{4}$/);
    const [dl] = await t.platform.deadlines.listForEntity({
      module: 'm2',
      type: 'm2_significant_change_notice',
      id: out.noticeId as UUID,
    });
    expect(dl?.rule).toBe('M2_HC_SIG_CHANGE_NOTIFY');
    expect(Date.parse(dl!.dueAt)).toBe(Date.parse('2027-07-05T14:00:00-04:00'));
    // Et la soumission de l'avis refuse toute pièce jointe de type RSA (corps strict : aucune
    // pièce jointe ; seule la version signée de l'avis est transmise, lot M2-17).
    const r = await t.store.get('report', id);
    const refused = await t.notices
      .submit(t.as('pv_head'), out.noticeId as UUID, {
        documentVersionIds: [r?.finalVersionId ?? SYNTH.evidence],
      })
      .catch((e: unknown) => e);
    expect(isBiovigilError(refused) && refused.code).toBe('VALIDATION');
    expect(notice?.submissionId).toBeNull();
    expect(t.core.events.published('safety.significant_change.concluded')).toHaveLength(1);
  });
});

describe('Fonctionnalité: Parcours du RSA (jalon D5)', () => {
  it('@REQ-M2-001 @REQ-M2-003 @REQ-M2-007 @REQ-M2-020 @REQ-M2-034 Scénario: RSA compilé depuis M1 et M3, conclusion sur le changement important, signé PSQ', async () => {
    const t = createM2TestBed();
    // Étant donné un calendrier approuvé, un jeu d'exposition validé et des cas synthétiques dans M1
    const r = await lockedReport(t);
    twelveCases(t);
    const file = await t.core.storage.put(t.as('pv_specialist'), {
      bytes: new TextEncoder().encode('din,month,units\n99999901,2027-03,36525\n'),
      mime: 'text/csv',
      filename: 'exposure_import_v1.csv',
    });
    const exposure = await t.exposure.create(t.as('pv_specialist'), {
      fileId: file.fileId,
      substanceId: SYNTH.methylphenidate,
      presentationIds: [SYNTH.din99999901],
      periodStart: '2027-02-01',
      periodEnd: '2027-06-14',
      region: 'CA',
      source: 'erp_sales',
      method: 'patient_years_from_ddd',
      assumptions: 'SYNTH : unités × teneur ÷ DDD ÷ 365,25 ; observance supposée totale.',
      dddValue: '30',
      dddUnit: 'mg',
      strengthPerUnit: '10',
    });
    await t.exposure.validate(t.as('pv_head'), exposure.id as UUID);
    // Et une synthèse de la littérature de la période dans M3
    t.m3Fake.add({
      substanceId: SYNTH.methylphenidate,
      from: '2027-02-01',
      to: '2027-06-14',
      asOf: '2027-06-15T00:00:00.000Z',
      coverageOk: true,
      gaps: [],
      runs: [],
      cases: [],
      signals: [],
      findings: [
        {
          outcomeId: SYNTH.evidence,
          type: 'asr_relevant',
          citation: 'SYNTH Auteur et al., J Synth 2027',
        },
      ],
      secondaryStudies: [],
    } as never);
    // Quand les données sont gelées à la DLP, le RSA compilé et rédigé à partir du gabarit
    const snap = await t.compilation.compile(t.as('pv_specialist'), r.id as UUID, {
      exposureDatasetIds: [exposure.id],
    });
    await t.documents.create(t.as('pv_specialist'), r.id as UUID, {
      templateCode: 'TPL-M2-ASR-CA',
      language: 'fr',
    });
    // Et la conclusion sur le changement important rendue
    // Et le RSA signé par l'auteur, révisé par le medical_reviewer et approuvé par le pv_head
    const final = await finalizeReport(t, r.id as UUID);
    // Alors le RSA est "final", sa version est verrouillée et l'échéance de 70 jours est satisfaite
    expect(final.status).toBe('final');
    expect(final.sigChangeConclusion).toBe('none');
    const detail = await t.reports.get(t.as('qa'), r.id as UUID);
    const doc = await t.biz.documents.get(t.as('pv_head'), detail.documentId as UUID);
    expect(doc.currentVersion.status).toBe('signed');
    expect(doc.currentVersion.hashSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(detail.deadlines.find((d) => d.rule === 'M2_HC_ASR_FINALIZE_70D')?.status).toBe('met');
    // Et l'instantané porte l'exposition en patients-années et la littérature de M3
    const full = await t.compilation.getSnapshot(t.as('qa'), r.id as UUID, snap.id as UUID);
    expect(JSON.stringify(full.tabulations)).toContain('"patientYears":"33.333"');
    expect((full.literatureSummary as { available: boolean }).available).toBe(true);
    expect(t.m1Fake.requests.every((q) => q.get('asOf') === r.dataLockedAt)).toBe(true);
  });
});
