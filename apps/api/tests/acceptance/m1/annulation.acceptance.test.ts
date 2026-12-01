// Annulation et correction (lot M1-28) : `annulation.feature`. Bac à sable M6 local, données
// synthétiques.
import type { UUID } from '@biovigil/contracts';
import { NodeDevAs2Transport, generateTestIdentity } from '@biovigil/gateway';
import { startM6Simulator, type M6Simulator } from '@biovigil/m6-simulator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NullificationService } from '../../../src/m1-icsr/nullification/nullification.service.js';
import {
  asM6Bed,
  createD2TestBed,
  type D2TestBed,
} from '../../../src/m1-icsr/submission/test-support/bed.js';
import {
  caseWithSections,
  confirmTriage,
  fullSections,
  signVersion,
  toTriage,
} from '../../../src/m1-icsr/test-support/cases.js';
import { startM6TestApp, type M6TestApp } from '../../../src/m6-submissions/test-support/http.js';

const biomed = generateTestIdentity('BIOMED-SYNTH');
const simId = generateTestIdentity('BIOVIGIL-M6-SIMULATOR');
const OFFICIAL = '2027-03-05T14:00:05.000Z';

describe('Annulation et correction (M1-28)', () => {
  let sim: M6Simulator;
  let app: M6TestApp;
  let t: D2TestBed;
  let nullification: NullificationService;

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
    nullification = new NullificationService(t.platform, t.cases, t.submission);
  });
  afterAll(async () => {
    await sim?.close();
    await app?.close();
  });

  async function newCase(): Promise<UUID> {
    const st = await caseWithSections(t, fullSections(), {
      channel: 'web_form',
      receivedAt: '2027-03-04T14:00:00Z',
    });
    const id = st.case.id;
    await toTriage(t, id);
    await confirmTriage(t, id);
    await t.cases.transition(t.as('medical_reviewer'), id, 1, 'medical_review');
    await signVersion(t, t.as('medical_reviewer'), id, 1, 'reviewed');
    await signVersion(t, t.as('pv_head'), id, 1, 'approved');
    return id;
  }

  async function signSubmit(messageId: UUID) {
    const pvHead = t.as('pv_head');
    const ch = await t.submission.submitChallenge(pvHead, messageId);
    const idToken = t.biz.oidc.issueIdToken({
      sub: pvHead.actor.id,
      nonce: t.biz.esign.nonceOf(ch.challengeId) ?? '',
    });
    await t.submission.submit(pvHead, messageId, {
      esign: { challengeId: ch.challengeId, idToken },
    });
    for (const c of await t.m6.transmissions.listDispatchable()) {
      await t.m6.transmissions.dispatch(c.transmissionId);
    }
    await sim.idle();
    await t.deliver();
  }

  /** Cas accepté par Santé Canada (ACK AA). */
  async function acknowledgedCase(): Promise<UUID> {
    const id = await newCase();
    sim.setScenario({ cvp: { ackCode: 'AA' }, e2bAckAt: OFFICIAL });
    t.clock.set('2027-03-05T14:05:00Z');
    const msg = await t.submission.generate(t.as('pv_specialist'), id, 1, { destination: 'HC_CV' });
    await signSubmit(msg.id);
    expect((await t.cases.state(id)).case.status).toBe('acknowledged');
    return id;
  }

  const nullifyBody = async (
    id: UUID,
    ctx = t.as('pv_head'),
    over: { reasonCode?: 'duplicate' | 'erroneous' | 'other'; masterCaseId?: UUID } = {},
  ) => {
    const base = { reasonCode: 'duplicate' as 'duplicate' | 'erroneous' | 'other', ...over };
    const ch = await nullification.signChallenge(ctx, id, {
      reasonCode: base.reasonCode,
      ...(base.masterCaseId ? { masterCaseId: base.masterCaseId } : {}),
    });
    const idToken = t.biz.oidc.issueIdToken({
      sub: ctx.actor.id,
      nonce: t.biz.esign.nonceOf(ch.challengeId) ?? '',
    });
    return {
      reason: 'SYNTH doublon confirmé du cas principal',
      ...base,
      esign: { challengeId: ch.challengeId, idToken },
    };
  };

  it('@REQ-M1-016 @REQ-M1-040 Scénario: un doublon confirmé est annulé par une version nullification signée', async () => {
    const id = await acknowledgedCase();
    const master = await acknowledgedCase();
    const res = await nullification.nullify(
      t.as('pv_head'),
      id,
      await nullifyBody(id, t.as('pv_head'), { masterCaseId: master }),
    );
    expect(res.versionNo).toBe(2);
    expect(res.messageId).toBeTruthy();
    const st = await t.cases.state(id);
    expect(st.case.status).toBe('nullification_pending');
    expect(st.version).toMatchObject({ kind: 'nullification', status: 'locked' });
    expect(st.version.approvalSignatureId).toBe(res.signatureId);
    expect(st.version.nullificationReason).toContain('doublon');
    // Le cas principal reste intact (fusion : aucun changement).
    expect((await t.cases.state(master)).case.status).toBe('acknowledged');

    const msg = await t.submission.view(t.as('pv_head'), res.messageId as UUID);
    expect(msg).toMatchObject({ status: 'valid', reportKind: 'nullification' });
    sim.setScenario({ cvp: { ackCode: 'AA' }, e2bAckAt: '2027-03-05T14:10:05.000Z' });
    t.clock.set('2027-03-05T14:15:00Z');
    await signSubmit(msg.id);
    expect(sim.received.at(-1)!.payload.toString('utf8')).toContain('MCCI_IN200100UV01');
    expect((await t.cases.state(id)).case.status).toBe('nullified');
    const names = t.core.events.published().map((e) => e.name);
    expect(names).toEqual(
      expect.arrayContaining(['icsr.case.nullification_requested', 'icsr.case.nullified']),
    );
  });

  it('@REQ-M1-016 Scénario: annulation refusée (cas principal absent, mauvais rôle, mauvais état)', async () => {
    const id = await acknowledgedCase();
    await expect(
      nullification.nullify(t.as('pv_head'), id, await nullifyBody(id)),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    const body = await nullifyBody(id, t.as('pv_head'), { reasonCode: 'erroneous' });
    await expect(nullification.nullify(t.as('pv_specialist'), id, body)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    // Un défi calculé pour un autre motif ne couvre pas l'annulation.
    const other = await nullifyBody(id, t.as('pv_head'), { reasonCode: 'erroneous' });
    await expect(
      nullification.nullify(t.as('pv_head'), id, { ...other, reasonCode: 'other' }),
    ).rejects.toMatchObject({ code: 'HASH_MISMATCH' });
    expect((await t.cases.state(id)).case.status).toBe('acknowledged');
    // Un cas non accepté ne s'annule pas.
    const draft = await newCase();
    await expect(
      nullification.signChallenge(t.as('pv_head'), draft, { reasonCode: 'erroneous' }),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });

  it('@REQ-M1-015 @REQ-M1-040 Scénario: un amendement n’ouvre pas de nouveau jour 0', async () => {
    const id = await acknowledgedCase();
    const day0 = (await t.cases.state(id)).case.day0At;
    const st = await t.cases.createVersion(t.as('pv_specialist'), id, {
      kind: 'amendment',
      significantNewInfo: false,
      latestInfoAt: '2027-03-06T10:00:00Z',
      changeSummary: 'SYNTH correction issue du contrôle qualité interne',
    });
    expect(st.version).toMatchObject({ kind: 'amendment', significantNewInfo: false });
    expect(st.version.day0At).toBeUndefined();
    expect(st.case.day0At).toBe(day0);
  });
});
