// M1-14 : changement de version MedDRA — échéance M1_MEDDRA_UPVERSION, rapport d'impact,
// activation signée par pv_head, recodage des versions brouillon. REQ-M1-020 (QO-09).
import { describe, expect, it } from 'vitest';
import { caseWithSections } from '../../test-support/cases.js';
import {
  createMeddraTestBed,
  meddraSections,
  type MeddraTestBed,
} from '../../test-support/meddra.js';
import { SYNTH_MEDDRA_CODES as C } from '../fixtures/synthetic.js';
import { meddraVersionRef } from '../meddra.service.js';
import { MEDDRA_UPVERSION_RULE, compareMeddraVersions } from './upversion.service.js';
import type { VersionSections } from '../../store/model.js';
import { codedTermsOf, replaceCodedTerm } from './usage.js';

async function openCase(t: MeddraTestBed) {
  const st = await caseWithSections(t, meddraSections('29.1'), {
    receivedAt: new Date(t.clock.now().getTime() - 3_600_000).toISOString() as never,
  });
  t.tracked.caseIds.push(st.case.id);
  return st;
}

describe('M1-14 changement de version MedDRA', () => {
  it('compare les versions', () => {
    expect(compareMeddraVersions('29.1', '30.0')).toBeLessThan(0);
    expect(compareMeddraVersions('30.0', '29.1')).toBeGreaterThan(0);
    expect(compareMeddraVersions('29.1', '29.1')).toBe(0);
  });

  it('le chargement ouvre l’échéance M1_MEDDRA_UPVERSION (publication + 60 j, rappel J-15) ; l’activation la respecte', async () => {
    const t = createMeddraTestBed('2026-09-10T15:00:00Z');
    await t.loadSynthetic('29.1');
    const [d] = await t.platform.deadlines.listForEntity(meddraVersionRef('29.1'));
    expect(d).toMatchObject({
      rule: MEDDRA_UPVERSION_RULE,
      day0: '2026-09-01',
      dueAt: '2026-11-01T03:59:59Z',
      status: 'open',
    });
    const r = await t.activateSigned('29.1');
    expect(r.previousVersion).toBeUndefined();
    expect(r.view).toMatchObject({ version: '29.1', active: true });
    expect((await t.platform.deadlines.listForEntity(meddraVersionRef('29.1')))[0]?.status).toBe(
      'met',
    );
    expect(await t.meddra.activeVersion()).toBe('29.1');
    const events = t.core.events
      .published()
      .filter((e) => e.name === 'icsr.meddra_version.activated');
    expect(events.map((e) => e.payload)).toEqual([{ version: '29.1' }]);
  });

  it('une version plus ancienne que l’active n’ouvre pas d’échéance et ne peut pas être activée', async () => {
    const t = createMeddraTestBed('2027-03-10T15:00:00Z');
    await t.loadSynthetic('30.0');
    await t.activateSigned('30.0');
    await t.loadSynthetic('29.1');
    expect(await t.platform.deadlines.listForEntity(meddraVersionRef('29.1'))).toEqual([]);
    await expect(t.upversion.activationChallenge(t.as('pv_head'), '29.1')).rejects.toMatchObject({
      i18nKey: 'm1.errors.meddra_version_downgrade',
    });
    await expect(t.upversion.activationChallenge(t.as('pv_head'), '30.0')).rejects.toMatchObject({
      i18nKey: 'm1.errors.meddra_version_already_active',
    });
  });

  it('seul pv_head active, avec une signature dont l’instantané correspond à la version', async () => {
    const t = createMeddraTestBed('2027-03-10T15:00:00Z');
    await t.loadSynthetic('29.1');
    await t.loadSynthetic('30.0');
    await expect(
      t.upversion.activationChallenge(t.as('admin_system'), '30.0'),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    // Défi signé pour 29.1, présenté pour 30.0 : refusé (lien indissociable avec la cible).
    const ctx = t.as('pv_head');
    const challenge = await t.upversion.activationChallenge(ctx, '29.1');
    const idToken = t.biz.oidc.issueIdToken({
      sub: ctx.actor.id,
      nonce: t.biz.esign.nonceOf(challenge.challengeId) ?? '',
    });
    await expect(
      t.upversion.activate(ctx, '30.0', { challengeId: challenge.challengeId, idToken }),
    ).rejects.toMatchObject({ code: 'HASH_MISMATCH' });
    expect(await t.meddraStore.activeVersion()).toBeUndefined();
  });

  it('rapport d’impact : LLT des cas ouverts devenus non courants, RSI à revoir ; l’ancienne reste active jusqu’à la signature', async () => {
    const t = createMeddraTestBed('2026-09-10T15:00:00Z');
    await t.loadSynthetic('29.1');
    await t.activateSigned('29.1');
    const st = await openCase(t);
    t.clock.set(new Date('2027-03-10T15:00:00Z'));
    await t.loadSynthetic('30.0');
    expect(await t.meddra.activeVersion()).toBe('29.1');
    const [d] = await t.platform.deadlines.listForEntity(meddraVersionRef('30.0'));
    expect(d).toMatchObject({ day0: '2027-03-01', status: 'open' });
    const report = await t.upversion.impact(t.as('pv_specialist'), '30.0');
    expect(report.previousVersion).toBe('29.1');
    expect(report.newlyNonCurrentLltCodes).toEqual([C.lltFeelingDrowsy]);
    expect(report.items).toEqual([
      {
        caseId: st.case.id,
        caseNumber: st.case.caseNumber,
        versionNo: 1,
        locked: false,
        path: 'E.i:1',
        lltCode: C.lltFeelingDrowsy,
        fromVersion: '29.1',
        status: 'non_current',
        ptCodeBefore: C.ptDrowsiness,
        ptCodeAfter: C.ptDrowsiness,
      },
    ]);
    expect(report.counts).toEqual({
      nonCurrentLltCount: 1,
      affectedOpenCaseCount: 1,
      affectedRsiCount: 0,
    });
    const r = await t.activateSigned('30.0');
    expect(r).toMatchObject({ version: '30.0', previousVersion: '29.1', impact: report.counts });
    expect((await t.meddraStore.getVersion('29.1'))?.active).toBe(false);
    const audit = t.core.audit.all().filter((e) => e.action === 'status_change');
    expect(audit.some((e) => e.reason === 'meddra_superseded_by:30.0')).toBe(true);
  });

  it('recodage d’une version brouillon : LLT courants recodés, LLT non courant signalé', async () => {
    const t = createMeddraTestBed('2027-03-10T15:00:00Z');
    await t.loadSynthetic('29.1');
    await t.activateSigned('29.1');
    const st = await openCase(t);
    await t.loadSynthetic('30.0');
    await t.activateSigned('30.0');
    const r = await t.upversion.recodeOpenVersion(t.as('pv_specialist'), st.case.id);
    expect(r).toEqual({
      caseId: st.case.id,
      versionNo: 1,
      fromVersion: '29.1',
      toVersion: '29.1',
      recoded: ['E.i:2', 'G.k.7:1.1'],
      manual: [{ path: 'E.i:1', lltCode: C.lltFeelingDrowsy, status: 'non_current' }],
    });
    const after = await t.cases.state(st.case.id);
    expect(after.sections.reactions.map((x) => x.meddraVersion)).toEqual(['29.1', '30.0']);
    // Le verbatim du déclarant n'est jamais modifié (REQ-M1-021).
    expect(after.sections.reactions[0]?.verbatim).toBe('SYNTH somnolence importante');
    // Le codeur recode le LLT non courant, puis la version de cas bascule.
    const coded = await t.meddra.code(C.lltDaytimeSleepiness);
    await t.core.transactions.run(t.as('pv_specialist'), async (tctx) => {
      const s = await t.cases.state(st.case.id);
      await t.cases.saveDerived(tctx, s, replaceCodedTerm(s.sections, 'E.i:1', coded), {});
    });
    const again = await t.upversion.recodeOpenVersion(t.as('pv_specialist'), st.case.id);
    expect(again).toMatchObject({ toVersion: '30.0', recoded: [], manual: [] });
    expect((await t.cases.state(st.case.id)).version.meddraVersion).toBe('30.0');
    await expect(t.upversion.recodeOpenVersion(t.as('employee'), st.case.id)).rejects.toMatchObject(
      {
        code: 'FORBIDDEN',
      },
    );
  });

  it('chemins des termes codés (sans PII)', () => {
    const s = {
      reactions: [],
      products: [{ seq: 2, indications: [{ term: { meddraVersion: '29.1', lltCode: 1 } }] }],
      patient: {
        medicalHistory: [{ term: { meddraVersion: '29.1', lltCode: 2 } }],
        pastDrugs: [
          {
            indication: { meddraVersion: '29.1', lltCode: 3 },
            reaction: { meddraVersion: '29.1', lltCode: 4 },
          },
        ],
        deathCauses: [{ kind: 'reported', term: { meddraVersion: '29.1', lltCode: 5 } }],
      },
      narrative: { narrativeEn: 'x', senderDiagnosis: [{ meddraVersion: '29.1', lltCode: 6 }] },
    } as unknown as VersionSections;
    const paths = codedTermsOf(s).map((u) => u.path);
    expect(paths).toEqual([
      'G.k.7:2.1',
      'D.7:1',
      'D.8:1:indication',
      'D.8:1:reaction',
      'D.9:1',
      'H.3:1',
    ]);
    let out = s;
    for (const p of paths) out = replaceCodedTerm(out, p, { meddraVersion: '30.0', lltCode: 9 });
    expect(
      codedTermsOf(out).every((u) => u.term.meddraVersion === '30.0' && u.term.lltCode === 9),
    ).toBe(true);
  });
});
