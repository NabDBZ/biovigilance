// Tests d'acceptation M1 — changement de version MedDRA (lot M1-14, spec §13).
// Titre identique à `meddra-upversion.feature`. Jeu SYNTHETIC — NOT MedDRA (codes 19999xxx).
import { describe, expect, it } from 'vitest';
import { SYNTH_MEDDRA_CODES as C } from '../../../src/m1-icsr/meddra/fixtures/synthetic.js';
import { meddraVersionRef } from '../../../src/m1-icsr/meddra/meddra.service.js';
import {
  activeRsi,
  caseWithSections,
  signVersion,
  toMedicalReview,
} from '../../../src/m1-icsr/test-support/cases.js';
import {
  createMeddraTestBed,
  meddraSections,
  type MeddraTestBed,
} from '../../../src/m1-icsr/test-support/meddra.js';

async function trackedCase(t: MeddraTestBed) {
  const st = await caseWithSections(t, meddraSections('29.1'), {
    receivedAt: new Date(t.clock.now().getTime() - 3_600_000).toISOString() as never,
  });
  t.tracked.caseIds.push(st.case.id);
  return st;
}

describe('Fonctionnalité: Partenaires et conformité', () => {
  it('@REQ-M1-020 Scénario: Changement de version MedDRA', async () => {
    const t = createMeddraTestBed('2026-09-10T15:00:00Z');
    // Étant donné la version "29.1" active et la version "30.0" chargée
    await t.loadSynthetic('29.1');
    await t.activateSigned('29.1');
    const locked = await trackedCase(t);
    await toMedicalReview(t, locked.case.id);
    await signVersion(t, t.as('medical_reviewer'), locked.case.id, 1, 'reviewed');
    await signVersion(t, t.as('pv_head'), locked.case.id, 1, 'approved');
    const open = await trackedCase(t);
    await activeRsi(t, { terms: [{ ptCode: C.ptDrowsiness }] });
    t.clock.set(new Date('2027-03-10T15:00:00Z'));
    await t.loadSynthetic('30.0');
    expect(await t.meddra.activeVersion()).toBe('29.1');

    // Quand le responsable PV active "30.0" avec une signature électronique
    const r = await t.activateSigned('30.0');
    expect(r.view.activatedSignatureId).toBeDefined();
    expect((await t.platform.deadlines.listForEntity(meddraVersionRef('30.0')))[0]?.status).toBe(
      'met',
    );

    // Alors les nouveaux codages utilisent "30.0"
    expect(await t.meddra.activeVersion()).toBe('30.0');
    expect((await t.meddra.code(C.lltSleepiness)).meddraVersion).toBe('30.0');
    const [hit] = await t.meddra.search(t.as('pv_specialist'), { q: 'daytime sleepiness' });
    expect(hit).toMatchObject({ version: '30.0', lltCode: C.lltDaytimeSleepiness });

    // Et les versions verrouillées conservent "29.1"
    const lockedState = await t.cases.state(locked.case.id, 1);
    expect(lockedState.version.lockedAt).toBeDefined();
    expect(lockedState.version.meddraVersion).toBe('29.1');
    expect(lockedState.sections.reactions.every((x) => x.meddraVersion === '29.1')).toBe(true);
    await expect(
      t.upversion.recodeOpenVersion(t.as('pv_specialist'), locked.case.id),
    ).rejects.toMatchObject({ code: 'LOCKED' });

    // Et un rapport liste les LLT devenus non courants dans les cas ouverts
    expect(r.impact).toEqual({
      nonCurrentLltCount: 1,
      affectedOpenCaseCount: 2,
      affectedRsiCount: 1,
    });
    expect(r.report.items.filter((i) => !i.locked)).toEqual([
      expect.objectContaining({
        caseNumber: open.case.caseNumber,
        path: 'E.i:1',
        lltCode: C.lltFeelingDrowsy,
        status: 'non_current',
      }),
    ]);
    const ev = t.core.audit
      .all()
      .findLast((e) => e.reason === 'meddra_version_activated' && e.action === 'status_change');
    expect((ev?.metadata as { nonCurrentLltCodes: number[] }).nonCurrentLltCodes).toEqual([
      C.lltFeelingDrowsy,
    ]);
    expect(t.core.events.published().some((e) => e.name === 'icsr.meddra_version.activated')).toBe(
      true,
    );
  });
});
