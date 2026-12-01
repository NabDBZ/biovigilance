// Tests d'acceptation M4 (spec §13) — incidents de substances désignées (lot M4-14, jalon D4).
// Titres identiques à `rsd-incidents.feature`. Données 100 % synthétiques.
import {
  icsrCaseSpecialSituationFlagged,
  type BiovigilError,
  type UUID,
} from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { RecordingSubmissionPort } from '../../../src/m4-recalls/common/submissions.js';
import { DOC, sentByM6 } from '../../../src/m4-recalls/test-support/fixtures.js';
import {
  SYNTH_FACILITY_LICENCE,
  SYNTH_SUBSTANCE,
  createM4TestBed,
  type M4TestBed,
} from '../../../src/m4-recalls/test-support/setup.js';

const CASE = '019acb00-0000-7000-9000-0000004b0101' as UUID;
const INTAKE = '019acb00-0000-7000-9000-0000004b0102' as UUID;
const ORG = '019acb00-0000-7000-9000-0000004b0103' as UUID;
const THRESHOLD = '019acb00-0000-7000-9000-0000004b0104' as UUID;

const iref = (id: UUID) => ({ module: 'm4' as const, type: 'rsd_incident', id });
const deadline = async (t: M4TestBed, id: UUID, rule: string) =>
  (await t.platform.deadlines.listForEntity(iref(id))).find((d) => d.rule === rule);

async function reason(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (e) {
    return (e as BiovigilError).details?.reason ?? (e as Error).message;
  }
  throw new Error('aurait dû échouer');
}

function incident(t: M4TestBed, knowledgeAt: string, extra: Record<string, unknown> = {}) {
  return t.rsd.create(t.as('qp_rsd'), {
    facilityLicenceId: SYNTH_FACILITY_LICENCE,
    knowledgeAt,
    description: 'Écart constaté à la voûte (synthétique).',
    lines: [{ substanceId: SYNTH_SUBSTANCE, qtyUnits: 12, qtyBase: '120.000000' }],
    ...extra,
  });
}

async function alertFromM1(t: M4TestBed) {
  const m1 = t.core.events.forModule('m1');
  await t.core.transactions.run(t.as('pv_specialist'), (tctx) =>
    m1.publish(tctx, icsrCaseSpecialSituationFlagged, {
      caseId: CASE,
      intakeId: INTAKE,
      intakeReceivedAt: '2027-03-05T14:00:00Z',
      awarenessPartyOrgId: ORG,
      situations: ['diversion'],
      substanceIds: [SYNTH_SUBSTANCE],
      rsdSchedules: ['annex1_narcotic'],
      batchLots: ['SYNTH-L9'],
    }),
  );
  await t.core.events.drain();
  return (await t.store.find('m4RsdIncident', { m1IntakeId: INTAKE }))[0];
}

/** Déroge une échéance par l'API de M0 (motif + signature `approved` sur l'échéance). */
async function waive(t: M4TestBed, deadlineId: UUID, why: string) {
  const ctx = t.as('qp_rsd');
  const sig = await t.signSnapshot(
    ctx,
    { module: 'm0', type: 'deadline', id: deadlineId },
    { deadlineId, why },
    'approved',
  );
  return t.core.transactions.run(ctx, (tctx) => t.biz.deadlines.waive(tctx, deadlineId, why, sig));
}

describe('Fonctionnalité: Incidents de substances désignées', () => {
  it('@REQ-M4-040 @REQ-M4-041 Scénario: Vol déclaré à la police en 24 h et au ministre en 72 h', async () => {
    const t = createM4TestBed('2027-03-06T03:40:00Z');
    // Étant donné un incident RSD avec knowledge_at "2027-03-05T22:30:00-05:00"
    const inc = await incident(t, '2027-03-06T03:30:00Z');
    expect(inc.number).toMatch(/^BIO-RSDINC-2027-\d{4}$/);
    // Quand il est qualifié de "theft"
    await t.rsd.qualify(t.as('qp_rsd'), inc.id as UUID, { type: 'theft' });
    // Alors l'échéance "M4_RSD_THEFT_POLICE_24H" a due_at "2027-03-06T22:30:00-05:00"
    const police = await deadline(t, inc.id as UUID, 'M4_RSD_THEFT_POLICE_24H');
    expect(Date.parse(police!.dueAt)).toBe(Date.parse('2027-03-06T22:30:00-05:00'));
    // Et l'échéance "M4_RSD_THEFT_MINISTER_72H" a due_at "2027-03-08T22:30:00-05:00"
    const minister = await deadline(t, inc.id as UUID, 'M4_RSD_THEFT_MINISTER_72H');
    expect(Date.parse(minister!.dueAt)).toBe(Date.parse('2027-03-08T22:30:00-05:00'));
  });

  it('@REQ-M4-042 @REQ-M4-047 Scénario: Incident non qualifié traité prudemment', async () => {
    const t = createM4TestBed('2027-03-06T15:00:00Z');
    // Étant donné un écart d'inventaire créé sans qualification
    const inc = await incident(t, '2027-03-06T14:30:00Z');
    expect(inc.type).toBe('undetermined');
    // Alors les échéances … sont programmées
    const rules = inc.deadlines.map((d) => d.rule).sort();
    expect(rules).toEqual(
      ['M4_RSD_LOSS_MINISTER_72H', 'M4_RSD_THEFT_MINISTER_72H', 'M4_RSD_THEFT_POLICE_24H'].sort(),
    );
    // Et elles sont annulées avec justification si l'incident est qualifié « explained_loss » sous le seuil
    const qp = t.as('qp_rsd');
    const qa = t.as('qa');
    const data = {
      scope: 'count:SYNTH-DIN',
      maxPercent: 5,
      justificationDocVersionId: DOC.final,
      validFrom: '2027-01-01',
    };
    const c1 = await t.rsd.thresholdChallenge(qp, { id: THRESHOLD, ...data }, 'authored');
    await t.rsd.createThreshold(qp, THRESHOLD, { ...data, esign: t.proof(qp, c1) });
    const c2 = await t.rsd.thresholdChallenge(qa, { id: THRESHOLD, approve: true }, 'approved');
    await t.rsd.approveThreshold(qa, THRESHOLD, t.proof(qa, c2));
    await t.rsd.qualify(qp, inc.id as UUID, {
      type: 'explained_loss',
      explanation: 'Casse au dénombrement (synthétique).',
      thresholdId: THRESHOLD,
      operationQtyUnits: 1000,
    });
    const toWaive = await t.rsd.deadlinesToWaive(inc.id as UUID);
    expect(toWaive).toHaveLength(3);
    for (const d of toWaive) await waive(t, d.id as UUID, 'perte explicable sous le seuil');
    const after = await t.rsd.get(qp, inc.id as UUID);
    expect(after.deadlines.every((d) => d.status === 'waived')).toBe(true);
    await t.rsd.record(qp, inc.id as UUID);
    expect((await t.rsd.get(qp, inc.id as UUID)).status).toBe('recorded');
  });

  it("@REQ-M4-046 Scénario: Perte qualifiée d'explicable au-delà du seuil refusée", async () => {
    const t = createM4TestBed('2027-03-06T15:00:00Z');
    const qp = t.as('qp_rsd');
    const qa = t.as('qa');
    // Étant donné un seuil de 0,5 % pour la réception du DIN "02XXXXXX"
    const data = {
      scope: 'reception:02XXXXXX',
      maxPercent: 0.5,
      justificationDocVersionId: DOC.final,
      validFrom: '2027-01-01',
    };
    const c1 = await t.rsd.thresholdChallenge(qp, { id: THRESHOLD, ...data }, 'authored');
    await t.rsd.createThreshold(qp, THRESHOLD, { ...data, esign: t.proof(qp, c1) });
    const c2 = await t.rsd.thresholdChallenge(qa, { id: THRESHOLD, approve: true }, 'approved');
    await t.rsd.approveThreshold(qa, THRESHOLD, t.proof(qa, c2));
    // Quand une perte de 1,2 % est qualifiée de "explained_loss"
    const inc = await incident(t, '2027-03-06T14:30:00Z');
    const qualify = (thresholdId: UUID) =>
      t.rsd.qualify(qp, inc.id as UUID, {
        type: 'explained_loss',
        explanation: 'Perte à la réception (synthétique).',
        thresholdId,
        operationQtyUnits: 1000, // 12 unités sur 1 000 = 1,2 %
      });
    // Alors la réponse est 422 "M4_EXPLAINED_LOSS_OVER_THRESHOLD"
    const err = await qualify(THRESHOLD).catch((e: BiovigilError) => e);
    expect((err as BiovigilError).details?.reason).toBe('M4_EXPLAINED_LOSS_OVER_THRESHOLD');
    expect((err as BiovigilError).details?.percent).toBe(1.2);
    // Et sans seuil documenté (QO-64), toute perte qualifiée d'explicable est refusée
    expect(await reason(qualify('019acb00-0000-7000-9000-0000004b0999' as UUID))).toBe(
      'M4_EXPLAINED_LOSS_OVER_THRESHOLD',
    );
  });

  it('@REQ-M4-040 @REQ-M4-043 Scénario: Jour 0 à la découverte par le mandataire, jamais postérieur à la création', async () => {
    const t = createM4TestBed('2027-03-06T15:00:00Z');
    // Étant donné un mandataire qui a découvert le vol 3 heures avant que Biomed en soit avisée
    const inc = await incident(t, '2027-03-06T14:30:00Z', {
      agentDiscoveredAt: '2027-03-06T11:30:00Z',
      type: 'theft',
    });
    // Alors le jour 0 est l'instant de la découverte par le mandataire (QO-34)
    const police = inc.deadlines.find((d) => d.rule === 'M4_RSD_THEFT_POLICE_24H');
    expect(Date.parse(police!.dueAt)).toBe(Date.parse('2027-03-07T11:30:00Z'));
    // Et un knowledge_at futur est refusé avec 400 "M4_KNOWLEDGE_AFTER_CREATION"
    const err = await incident(t, '2027-03-06T16:00:00Z').catch((e: BiovigilError) => e);
    expect((err as BiovigilError).httpStatus).toBe(400);
    expect((err as BiovigilError).details?.reason).toBe('M4_KNOWLEDGE_AFTER_CREATION');
    // Saisie antérieure de plus d'une heure : motif exigé.
    expect(await reason(incident(t, '2027-03-05T15:00:00Z'))).toBe('M4_BACKDATED_REASON_REQUIRED');
  });

  it('@REQ-M4-040 @REQ-M4-041 @REQ-M4-048 Scénario: Jalon D4 — vol de stupéfiant signalé dans un cas M1 : incident RSD, police 24 h, ministre 72 h (INT-05)', async () => {
    const t = createM4TestBed('2027-03-05T14:10:00Z');
    // Étant donné un cas M1 fictif … reçu le "2027-03-05T09:00:00-05:00"
    // Quand M1 publie "icsr.case.special_situation_flagged"
    const row = await alertFromM1(t);
    // Alors un incident RSD "detected" de type "undetermined" est créé avec knowledge_at …
    expect(row).toMatchObject({
      status: 'detected',
      type: 'undetermined',
      knowledgeAt: '2027-03-05T14:00:00.000Z',
      m1CaseId: CASE,
      facilityLicenceId: SYNTH_FACILITY_LICENCE,
    });
    // Et "supply.rsd_incident.detected" est publié, sans PII
    const evts = t.core.events.published('supply.rsd_incident.detected');
    expect(evts).toHaveLength(1);
    expect(Object.keys(evts[0]!.payload as object).sort()).toEqual(
      ['facilityLicenceId', 'incidentId', 'knowledgeAt', 'type'].sort(),
    );
    // Et les échéances police 24 h et ministre 72 h courent dès la création
    const id = row!.id;
    const police = await deadline(t, id, 'M4_RSD_THEFT_POLICE_24H');
    const minister = await deadline(t, id, 'M4_RSD_THEFT_MINISTER_72H');
    expect(Date.parse(police!.dueAt)).toBe(Date.parse('2027-03-06T14:00:00Z'));
    expect(Date.parse(minister!.dueAt)).toBe(Date.parse('2027-03-08T14:00:00Z'));
    // Quand le qp_rsd le qualifie de vol, consigne le rapport de police puis la déclaration au portail
    const qp = t.as('qp_rsd');
    t.clock.set('2027-03-05T20:00:00Z');
    await t.rsd.qualify(qp, id, { type: 'theft' });
    await t.rsd.policeReport(qp, id, {
      policeService: 'Service de police fictif',
      policeFileNumber: 'SYNTH-2027-001',
      reportedAt: '2027-03-05T19:30:00Z',
    });
    t.clock.set('2027-03-06T16:00:00Z');
    const reported = await t.rsd.hcReport(qp, id, {
      hcChannel: 'portal',
      hcReference: 'SSCP-SYNTH-42',
      reportedAt: '2027-03-06T15:45:00Z',
      documentVersionId: DOC.final,
    });
    // Alors les échéances sont respectées
    expect(reported.status).toBe('hc_reported');
    expect(await deadline(t, id, 'M4_RSD_THEFT_POLICE_24H')).toMatchObject({
      status: 'met',
      metAt: '2027-03-05T19:30:00.000Z',
    });
    expect(await deadline(t, id, 'M4_RSD_THEFT_MINISTER_72H')).toMatchObject({
      status: 'met',
      metAt: '2027-03-06T15:45:00.000Z',
    });
    // Aucune PII dans les événements M4.
    expect(JSON.stringify(t.core.events.published('supply.rsd_incident.reported'))).not.toMatch(
      /patient/i,
    );
    // Et l'alerte relivrée ne crée pas de second incident
    await t.core.events.redeliver(
      t.core.events.published('icsr.case.special_situation_flagged')[0]!.id,
    );
    expect(await t.store.find('m4RsdIncident', { m1IntakeId: INTAKE })).toHaveLength(1);
  });

  it('@REQ-M4-045 @REQ-M4-044 Scénario: Transaction douteuse déclarée par M6 (mode paquet) à la conformité nationale', async () => {
    const submissions = new RecordingSubmissionPort();
    const t = createM4TestBed('2027-03-06T15:00:00Z', { submissions });
    const inc = await incident(t, '2027-03-06T14:30:00Z');
    const qp = t.as('qp_rsd');
    // Étant donné un incident qualifié "suspicious_transaction"
    await t.rsd.qualify(qp, inc.id as UUID, { type: 'suspicious_transaction' });
    // Quand la déclaration est demandée à M6 par courriel
    await t.rsd.hcReport(qp, inc.id as UUID, {
      hcChannel: 'pdf_email',
      documentVersionId: DOC.final,
    });
    // Alors la demande vise "HC_OCS" avec l'échéance, respectée à l'envoi consigné
    const d = await deadline(t, inc.id as UUID, 'M4_RSD_SUSPICIOUS_TX_72H');
    expect(submissions.requests[0]).toMatchObject({
      authority: 'HC_OCS',
      channelHint: 'email',
      deadlineId: d!.id,
    });
    const sub = (await t.store.get('m4RsdIncident', inc.id as UUID))!.submissionId as UUID;
    await sentByM6(t, sub, '2027-03-06T18:00:00Z');
    expect((await deadline(t, inc.id as UUID, 'M4_RSD_SUSPICIOUS_TX_72H'))!.status).toBe('met');
  });

  it('@REQ-M4-040 Scénario: Alerte M1 hors de tout stock de Biomed (not_applicable)', async () => {
    const t = createM4TestBed('2027-03-05T14:10:00Z');
    // Étant donné un incident créé depuis une alerte M1 pour un vol chez un pharmacien
    const row = await alertFromM1(t);
    const qp = t.as('qp_rsd');
    const why = 'Vol chez un pharmacien : aucun stock de Biomed ni de son mandataire.';
    // Quand le qp_rsd le qualifie "not_applicable" avec une justification signée
    const challenge = await t.rsd.challenge(qp, row!.id, 'not_applicable', why);
    const out = await t.rsd.qualify(qp, row!.id, {
      type: 'undetermined',
      notApplicable: { justification: why, esign: t.proof(qp, challenge) },
    });
    // Alors l'incident est "not_applicable", le lien vers le cas M1 est conservé
    expect(out.status).toBe('not_applicable');
    expect((await t.store.get('m4RsdIncident', row!.id))!.m1CaseId).toBe(CASE);
    // Et ses échéances sont à déroger (signature `approved` du qp_rsd par M0)
    const toWaive = await t.rsd.deadlinesToWaive(row!.id);
    expect(toWaive.length).toBe(3);
    for (const d of toWaive) await waive(t, d.id as UUID, why);
    expect((await t.rsd.get(qp, row!.id)).deadlines.every((d) => d.status === 'waived')).toBe(true);
  });
});
