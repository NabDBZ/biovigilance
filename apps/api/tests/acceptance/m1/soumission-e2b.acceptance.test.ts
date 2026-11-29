// Tests d'acceptation M1 (spec §13) — génération, envoi, ACK, rapprochement (lot M1-27).
// Titres identiques à `soumission-e2b.feature`. Bac à sable : simulateur M6 local (AS2 signé,
// MDN, ACK E2B), aucune transmission réelle ; données 100 % synthétiques.
import type { UUID } from '@biovigil/contracts';
import { loadHcProfileConfig } from '@biovigil/e2b';
import { NodeDevAs2Transport, generateTestIdentity } from '@biovigil/gateway';
import { startM6Simulator, type M6Simulator } from '@biovigil/m6-simulator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  caseWithSections,
  confirmTriage,
  fullSections,
  signVersion,
  toTriage,
} from '../../../src/m1-icsr/test-support/cases.js';
import {
  asM6Bed,
  createD2TestBed,
  type D2TestBed,
} from '../../../src/m1-icsr/submission/test-support/bed.js';
import { startM6TestApp, type M6TestApp } from '../../../src/m6-submissions/test-support/http.js';

const biomed = generateTestIdentity('BIOMED-SYNTH');
const simId = generateTestIdentity('BIOVIGIL-M6-SIMULATOR');
const caseRef = (id: string) => ({ module: 'm1' as const, type: 'icsr_case', id: id as UUID });
const OFFICIAL = '2027-03-05T14:00:05.000Z';

/** Cas grave canadien mené jusqu'à l'approbation (version verrouillée, `submission_pending`). */
async function approvedCase(t: D2TestBed) {
  const st = await caseWithSections(t, fullSections(), {
    channel: 'web_form',
    receivedAt: '2027-03-04T14:00:00Z',
  });
  const id = st.case.id;
  await toTriage(t, id);
  await confirmTriage(t, id);
  await t.cases.transition(t.as('medical_reviewer'), id, 1, 'medical_review');
  await signVersion(t, t.as('medical_reviewer'), id, 1, 'reviewed');
  const approved = await signVersion(t, t.as('pv_head'), id, 1, 'approved');
  expect(approved).toMatchObject({ locked: true, status: 'submission_pending' });
  return id;
}

/** Signature `submitted` (défi + jeton OIDC frais avec MFA) et demande de soumission. */
async function signAndSubmit(t: D2TestBed, messageId: UUID) {
  const pvHead = t.as('pv_head');
  const challenge = await t.submission.submitChallenge(pvHead, messageId);
  const idToken = t.biz.oidc.issueIdToken({
    sub: pvHead.actor.id,
    nonce: t.biz.esign.nonceOf(challenge.challengeId) ?? '',
  });
  return t.submission.submit(pvHead, messageId, {
    esign: { challengeId: challenge.challengeId, idToken },
  });
}

describe('Fonctionnalité: Génération E2B, envoi par M6, ACK et rapprochement', () => {
  let sim: M6Simulator;
  let app: M6TestApp;
  let t: D2TestBed;

  beforeAll(async () => {
    sim = await startM6Simulator({ identity: simId, partnerCertPem: biomed.certPem, delayMs: 1 });
    const transport = new NodeDevAs2Transport({
      as2Id: 'BIOMED-SYNTH',
      identity: biomed,
      partners: { 'HC-CVP-SIM': simId.certPem },
    });
    t = createD2TestBed('2027-03-04T15:00:00Z', {
      transport,
      sandboxSend: true,
      m6Options: {
        sandbox: {
          enabled: true,
          endpoints: { CVP_AS2: { url: sim.cvpUrl, as2From: 'BIOMED-SYNTH', as2To: 'HC-CVP-SIM' } },
        },
      },
    });
    await t.m6.enrollments.seedDefaults(t.system());
    app = await startM6TestApp(asM6Bed(t), transport);
    sim.setInboundUrl(`${app.url}/api/v1/m6/inbound/as2`);
  });
  afterAll(async () => {
    await sim?.close();
    await app?.close();
  });

  /** Envoi bac à sable : file M6 → AS2 → MDN → ACK → abonnements de M1. */
  async function transmit(code: 'AA' | 'AE' | 'AR', caseId: UUID) {
    sim.setScenario({ cvp: { ackCode: code }, e2bAckAt: OFFICIAL });
    // Le message part le lendemain ; l'ACK officiel précède de peu son traitement.
    t.clock.set('2027-03-05T14:05:00Z');
    const msg = await t.submission.generate(t.as('pv_specialist'), caseId, 1, {
      destination: 'HC_CV',
    });
    expect(msg.status).toBe('valid');
    const submitted = await signAndSubmit(t, msg.id);
    for (const c of await t.m6.transmissions.listDispatchable()) {
      expect(await t.m6.transmissions.dispatch(c.transmissionId)).toMatchObject({ kind: 'sent' });
    }
    await sim.idle();
    await t.deliver();
    expect(t.core.events.deadLetters()).toEqual([]);
    return { msg, submitted };
  }

  it('@REQ-M1-002 @REQ-M1-019 @REQ-M1-037 @REQ-M1-039 Scénario: ACK AA — échéance respectée à la réception officielle', async () => {
    const caseId = await approvedCase(t);
    const [deadline] = await t.scheduler.openHcDeadlines(caseId);
    expect(deadline).toMatchObject({ rule: 'M1_HC_SERIOUS_DOMESTIC_ADR_15D', status: 'open' });

    const { msg, submitted } = await transmit('AA', caseId);
    // XML R3 valide (XSD de test + règles ICH et Santé Canada), C.1.1 au format Biomed.
    expect(msg).toMatchObject({ format: 'R3', xsdValid: true, errorCount: 0 });
    const xml = sim.received.at(-1)!.payload.toString('utf8');
    expect(xml).toContain('MCCI_IN200100UV01');
    expect(xml).toContain(msg.batchNumber);
    expect(xml).not.toContain('SYNTHCANARY'); // aucune PII du déclarant (MSK, QO-07)
    // INT-02 : soumission demandée avec l'échéance ; INT-04 : signature `submitted` de M1.
    expect(submitted.deadlineId).toBe(deadline!.id);
    const submission = await t.m6Store.getSubmission(submitted.submissionId);
    expect(submission).toMatchObject({ status: 'acknowledged', deadlineId: deadline!.id });
    const pkg = (await t.m6Store.listPackages(submitted.submissionId)).at(-1)!;
    expect(pkg.signatureId).toBe(submitted.signatureId);

    // ACK AA rapproché : message accepté, cas reconnu, échéance `met` à la réception officielle.
    const view = await t.submission.view(t.as('pv_head'), msg.id);
    expect(view.status).toBe('ack_accepted');
    expect(view.acks).toHaveLength(1);
    expect(view.acks[0]).toMatchObject({ batchCode: 'AA', reconciled: true });
    expect((await t.cases.state(caseId)).case.status).toBe('acknowledged');
    const after = (await t.platform.deadlines.listForEntity(caseRef(caseId))).find(
      (d) => d.id === deadline!.id,
    )!;
    expect(after.status).toBe('met');
    expect(after.metAt).toBe(OFFICIAL);
    const names = t.core.events.published().map((e) => e.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'icsr.message.generated',
        'icsr.message.validated',
        'icsr.message.submission_requested',
        'icsr.case.submitted',
        'icsr.message.acknowledged',
      ]),
    );
    // Aucune PII ni contenu E2B dans les charges utiles.
    const payloads = JSON.stringify(t.core.events.published().map((e) => e.payload));
    expect(payloads).not.toContain('SYNTHCANARY');
    expect(payloads).not.toContain('MCCI_IN200100UV01');
    // Rejouer l'événement d'ACK ne change rien (idempotence).
    await t.deliver();
    expect((await t.submission.view(t.as('pv_head'), msg.id)).acks).toHaveLength(1);
  });

  for (const code of ['AE', 'AR'] as const) {
    it(`@REQ-M1-039 Scénario: ACK AE ou AR — tâche critique et nouvel envoi (${code})`, async () => {
      const caseId = await approvedCase(t);
      const [deadline] = await t.scheduler.openHcDeadlines(caseId);
      const { msg } = await transmit(code, caseId);
      const view = await t.submission.view(t.as('pv_head'), msg.id);
      expect(view.status).toBe(code === 'AE' ? 'ack_error' : 'ack_rejected');
      expect((await t.cases.state(caseId)).case.status).toBe('submission_rejected');
      const ds = await t.platform.deadlines.listForEntity(caseRef(caseId));
      expect(ds.find((d) => d.id === deadline!.id)!.status).toBe('open');
      const resubmit = ds.find((d) => d.rule === 'M1_HC_ACK_REJECT_RESUBMIT_1BD')!;
      expect(resubmit.status).toBe('open');
      expect(resubmit.dueAt <= deadline!.dueAt).toBe(true);
      const tasks = await t.biz.tasks.myQueue(t.as('pv_head'), { page: { limit: 50 } } as never);
      expect(JSON.stringify(tasks)).toContain('m1.message_ack_rejected');
      // Correction : un nouveau message remplace l'ancien.
      const next = await t.submission.generate(t.as('pv_specialist'), caseId, 1, {
        destination: 'HC_CV',
      });
      expect(next.status).toBe('valid');
      expect((await t.submission.view(t.as('pv_head'), msg.id)).status).toBe('superseded');
    });
  }

  it('@REQ-M1-019 Scénario: Message invalide — aucune soumission', async () => {
    const bad = createD2TestBed('2027-03-04T15:00:00Z', {
      submission: { hcProfile: loadHcProfileConfig({ HC_CV_FORMAT: 'R2' }) },
    });
    const caseId = await approvedCase(bad);
    const msg = await bad.submission.generate(bad.as('pv_specialist'), caseId, 1, {
      destination: 'HC_CV',
    });
    expect(msg).toMatchObject({ status: 'validation_failed', format: 'R2' });
    expect(msg.xmlSha256).toBeUndefined();
    expect(msg.ruleResults.map((r) => r.ruleId)).toContain('HC-002');
    await expect(bad.submission.submitChallenge(bad.as('pv_head'), msg.id)).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
  });
});
