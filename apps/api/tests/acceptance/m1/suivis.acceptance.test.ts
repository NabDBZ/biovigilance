// Suivis (lot M1-25) : `suivis.feature`. Données 100 % synthétiques.
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import {
  FollowUpService,
  followUpPriority,
} from '../../../src/m1-icsr/followup/followup.service.js';
import { InMemoryFollowUpStore } from '../../../src/m1-icsr/followup/store.js';
import {
  caseWithSections,
  signVersion,
  toMedicalReview,
} from '../../../src/m1-icsr/test-support/cases.js';
import { createM1TestBed, type M1TestBed } from '../../../src/m1-icsr/test-support/setup.js';

async function acknowledgedCase(t: M1TestBed, over: { serious: boolean; unexpected: boolean }) {
  const st = await caseWithSections(t);
  await toMedicalReview(t, st.case.id);
  await signVersion(t, t.as('medical_reviewer'), st.case.id, 1, 'reviewed');
  await signVersion(t, t.as('pv_head'), st.case.id, 1, 'approved');
  const system = t.core.context({ actor: { kind: 'system', roles: [] } });
  await t.cases.systemTransition(system, st.case.id, 'submitted', 'M6 sent');
  await t.cases.systemTransition(system, st.case.id, 'acknowledged', 'ACK AA/CA');
  await t.core.transactions.run(system, async (tctx) => {
    const c = await t.cases.requireCase(st.case.id);
    await t.repo.updateCase(tctx, {
      ...c,
      isSerious: over.serious,
      isUnexpectedAnySuspect: over.unexpected,
    });
  });
  return st.case.id;
}

function bed() {
  const t = createM1TestBed();
  const deposits: { filename: string; text: string }[] = [];
  const svc = new FollowUpService(t.platform, t.cases, new InMemoryFollowUpStore(), {
    async deposit(_ctx, i) {
      deposits.push({ filename: i.filename, text: new TextDecoder().decode(i.bytes) });
      return { documentVersionId: '019acb00-0000-7000-9000-0000000e9001' as UUID };
    },
  });
  return { t, svc, deposits };
}

const body = (over: Record<string, unknown> = {}) => ({
  channel: 'email',
  templateKey: 'standard',
  questionCodes: ['outcome', 'lot_number'],
  language: 'fr',
  ...over,
});

describe('Suivis (M1-25)', () => {
  it('@REQ-M1-014 Scénario: demande avec lettre FR et EN, priorité 1 et tentative 1 due à J+3', async () => {
    const { t, svc, deposits } = bed();
    const id = await acknowledgedCase(t, { serious: true, unexpected: true });
    const ctx = t.as('pv_specialist');
    const r = await svc.create(ctx, id, body());
    expect(r).toMatchObject({ attemptNo: 1, status: 'planned' });
    expect(r.documentVersionId).toBeTruthy();
    expect(r.letter.text).toContain('Quelle est l’évolution'.replace('’', "'"));
    expect(r.letter.text).toContain('numéro de lot');
    expect(r.letter.text).not.toMatch(/SYNTHCANARY/);
    expect(deposits[0]?.filename).toContain('-fr.txt');
    const day0 = (await t.cases.state(id)).case.day0At;
    const due = new Date(r.dueAt as string).getTime();
    expect(due).toBeGreaterThan(Date.parse(day0) + 2 * 86400_000);
    expect(due).toBeLessThan(Date.parse(day0) + 4 * 86400_000);
    expect((await svc.list(ctx, id)).priority).toBe(1);
    // Lettre anglaise du même gabarit.
    await svc.update(ctx, r.id, { status: 'sent', at: '2027-03-04T15:00:00Z' });
    await svc.update(ctx, r.id, { status: 'no_answer', at: '2027-03-04T15:00:00Z' });
    const en = await svc.create(ctx, id, body({ language: 'en' }));
    expect(en.letter.text).toContain('Request for additional information');
    expect(en.attemptNo).toBe(2);
    expect(followUpPriority({ isSerious: true, isUnexpectedAnySuspect: false })).toBe(2);
    expect(followUpPriority({ isSerious: false, isUnexpectedAnySuspect: true })).toBe(3);
    expect(followUpPriority({ isSerious: false, isUnexpectedAnySuspect: false })).toBeUndefined();
  });

  it('@REQ-M1-014 Scénario: relances J+14 et J+28, tâche de décision, arrêt justifié', async () => {
    const { t, svc } = bed();
    const id = await acknowledgedCase(t, { serious: true, unexpected: false });
    const ctx = t.as('pv_specialist');
    const dues: string[] = [];
    for (let n = 1; n <= 3; n++) {
      const a = await svc.create(ctx, id, body());
      dues.push(a.dueAt as string);
      await expect(svc.create(ctx, id, body())).rejects.toMatchObject({ code: 'CONFLICT' });
      await svc.update(ctx, a.id, { status: 'sent', at: '2027-03-04T15:00:00Z' });
      await svc.update(ctx, a.id, { status: 'no_answer', at: '2027-03-04T15:00:00Z' });
    }
    expect(dues[0]! < dues[1]! && dues[1]! < dues[2]!).toBe(true);
    await expect(svc.create(ctx, id, body())).rejects.toMatchObject({ code: 'INVALID_STATE' });
    const tasks = await t.biz.tasks.myQueue(t.as('pv_specialist'), {
      page: { limit: 20 },
    } as never);
    expect(JSON.stringify(tasks)).toContain('m1.followup_attempt_due');
    const [last] = (await svc.list(ctx, id)).items.slice(-1);
    // L'arrêt exige un motif.
    await expect(
      svc.update(ctx, last!.id, { status: 'closed', at: '2027-03-04T15:00:00Z' }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    const closed = await svc.update(ctx, last!.id, {
      status: 'closed',
      at: '2027-03-04T15:00:00Z',
      stopReason: 'SYNTH trois tentatives sans réponse, déclarant injoignable',
    });
    expect(closed).toMatchObject({ status: 'closed' });
    expect(closed.stopReason).toContain('injoignable');
    await expect(svc.create(ctx, id, body())).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });

  it('@REQ-M1-014 Scénario: un cas non grave et prévu ne fait pas l’objet d’un suivi actif', async () => {
    const { t, svc } = bed();
    const id = await acknowledgedCase(t, { serious: false, unexpected: false });
    await expect(svc.create(t.as('pv_specialist'), id, body())).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
  });

  it('@REQ-M1-014 @REQ-M1-015 Scénario: renseignement reçu — suivi important (nouveau jour 0) ou amendement (aucun)', async () => {
    const { t, svc } = bed();
    const ctx = t.as('pv_specialist');
    const id = await acknowledgedCase(t, { serious: true, unexpected: true });
    const a = await svc.create(ctx, id, body());
    await svc.update(ctx, a.id, { status: 'sent', at: '2027-03-04T15:00:00Z' });
    const got = await svc.recordReceived(ctx, a.id, {
      significantNewInfo: true,
      receivedAt: '2027-03-04T14:30:00Z',
      changeSummary: 'SYNTH décès du patient signalé',
    });
    expect(got).toMatchObject({ versionNo: 2, kind: 'followup' });
    const v2 = await t.cases.state(id, 2);
    expect(v2.version.day0At).toBe('2027-03-04T14:30:00.000Z');
    expect((await svc.list(ctx, id)).items[0]?.status).toBe('answered');
    // Correction sans information nouvelle : amendement.
    const id2 = await acknowledgedCase(t, { serious: true, unexpected: true });
    const b = await svc.create(ctx, id2, body());
    const am = await svc.recordReceived(ctx, b.id, {
      significantNewInfo: false,
      receivedAt: '2027-03-04T14:30:00Z',
      changeSummary: 'SYNTH correction du numéro de lot',
    });
    expect(am.kind).toBe('amendment');
    expect((await t.cases.state(id2, 2)).version.day0At).toBeUndefined();
  });

  it('@REQ-M1-027 Scénario: le suivi d’un produit abandonné se planifie comme tout autre cas', async () => {
    const { t, svc } = bed();
    const id = await acknowledgedCase(t, { serious: true, unexpected: true });
    // La date de fin de vente ne conditionne ni le suivi ni son échéance (déclaration jusqu'au bout).
    const r = await svc.create(t.as('pv_specialist'), id, body({ templateKey: 'death' }));
    expect(r.status).toBe('planned');
    expect(r.letter.title).toContain('issue fatale');
  });
});
