// M5-28 : jalons — conversion des mois, passe avant, écart, gel signé (REQ-M5-027).
// Plan **synthétique** (codes SYN*) ; aucune donnée de Biomed.
import { describe, expect, it } from 'vitest';
import { planMonthToDay } from '../common/dates.js';
import { createM5TestBed, type M5TestBed } from '../test-support/setup.js';
import type { PlanInput } from './milestone.service.js';

const PLAN: PlanInput = {
  scenario: 'C',
  name: 'SYNTH — plan de démonstration',
  day0: '2026-12-01',
  importedFrom: 'synthetic#plan',
  milestones: [
    {
      planCode: 'SYN1',
      name: 'Départ',
      startMonth: 0,
      endMonth: 1,
      critical: true,
      sourceRef: 'synthetic',
    },
    {
      planCode: 'SYN2',
      name: 'Dépôt',
      startMonth: 1,
      endMonth: 4,
      critical: true,
      dependsOn: [{ planCode: 'SYN1' }],
      sourceRef: 'synthetic',
    },
    {
      planCode: 'SYN3',
      name: 'Décision',
      startMonth: 4,
      endMonth: 12.5,
      critical: true,
      dependsOn: [{ planCode: 'SYN2' }],
      sourceRef: 'synthetic',
    },
    {
      planCode: 'SYN4',
      name: '1re expédition',
      startMonth: 12.5,
      endMonth: 18,
      critical: true,
      wave: 'synth_wave',
      dependsOn: [{ planCode: 'SYN3' }, { planCode: 'SYN5', soft: true }],
      sourceRef: 'synthetic',
    },
    { planCode: 'SYN5', name: 'Parallèle', startMonth: 0, endMonth: 6, sourceRef: 'synthetic' },
  ],
};

async function bed(): Promise<{ t: M5TestBed; baselineId: string }> {
  const t = createM5TestBed('2027-01-15T15:00:00Z');
  const { baseline } = await t.milestones.importPlan(t.as('regulatory_affairs'), PLAN);
  return { t, baselineId: baseline.id };
}

describe('M5-28 Jalons', () => {
  it('conversion des mois (P2) : 24,5 → 2028-12-15 ; 16 → 2028-03-31', () => {
    expect(planMonthToDay('2026-12-01', 24.5, 'end')).toBe('2028-12-15');
    expect(planMonthToDay('2026-12-01', 16, 'end')).toBe('2028-03-31');
    expect(planMonthToDay('2026-12-01', 0, 'start')).toBe('2026-12-01');
    expect(planMonthToDay('2026-12-01', 18, 'end')).toBe('2028-05-31');
  });

  it('import idempotent ; dates de référence ; aucune variance au départ', async () => {
    const { t, baselineId } = await bed();
    const again = await t.milestones.importPlan(t.as('regulatory_affairs'), PLAN);
    expect(again.created).toBe(false);
    const ms = await t.milestones.listMilestones(t.as('executive_reader'), baselineId);
    expect(ms.map((m) => m.planCode)).toEqual(['SYN1', 'SYN2', 'SYN5', 'SYN3', 'SYN4']);
    expect(ms.find((m) => m.planCode === 'SYN3')?.baseEndDate).toBe('2027-12-15');
    expect(ms.every((m) => m.varianceDays === 0)).toBe(true);
  });

  it('propagation : un glissement de SYN2 se répercute sur les successeurs et émet slipped', async () => {
    const { t, baselineId } = await bed();
    const slips: string[] = [];
    t.milestones.slipObservers.push(async (_c, s) => {
      slips.push(...s.map((x) => x.planCode));
    });
    const ms = await t.milestones.listMilestones(t.as('regulatory_affairs'), baselineId);
    const syn2 = ms.find((m) => m.planCode === 'SYN2')!;
    const res = await t.milestones.patch(t.as('regulatory_affairs'), syn2.id, {
      forecastEndDate: '2027-05-31',
      reason: 'Retard SYNTH du dossier',
    });
    expect(res.milestone.varianceDays).toBe(61);
    expect(res.milestone.status).toBe('at_risk');
    const syn4 = res.successors.find((m) => m.planCode === 'SYN4')!;
    expect(syn4.forecastEndDate).toBe('2028-07-31');
    expect(syn4.varianceDays).toBe(61);
    expect(slips).toEqual(expect.arrayContaining(['SYN2', 'SYN3', 'SYN4']));
    const cp = await t.milestones.criticalPath(t.as('executive_reader'), 'C', 'synth_wave');
    expect(cp.slackDays).toBe(-61);
    expect(cp.milestoneIds).toHaveLength(4);
    // Lecture seule : executive_reader ne modifie pas.
    await expect(
      t.milestones.patch(t.as('executive_reader'), syn2.id, {
        forecastEndDate: '2027-06-30',
        reason: 'x',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('date réelle : jalon terminé ; jalon critique sans preuve refusé', async () => {
    const { t, baselineId } = await bed();
    const ms = await t.milestones.listMilestones(t.as('regulatory_affairs'), baselineId);
    const syn1 = ms.find((m) => m.planCode === 'SYN1')!;
    await expect(
      t.milestones.patch(t.as('regulatory_affairs'), syn1.id, {
        actualEndDate: '2026-12-20',
        reason: 'fait',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    const r = await t.milestones.patch(t.as('regulatory_affairs'), syn1.id, {
      actualEndDate: '2026-12-20',
      evidenceDocumentId: '019acb00-0000-7000-9000-0000005d0c01',
      reason: 'fait',
    });
    expect(r.milestone.status).toBe('done');
    expect(r.milestone.varianceDays).toBe(-11);
  });

  it('gel signé (approved) ; une seule référence gelée ; nouvelle version', async () => {
    const { t, baselineId } = await bed();
    const ra = t.as('regulatory_affairs');
    const ch = await t.milestones.freezeChallenge(ra, baselineId);
    const idToken = t.biz.oidc.issueIdToken({
      sub: ra.actor.id,
      nonce: t.biz.esign.nonceOf(ch.challengeId) ?? '',
    });
    const frozen = await t.milestones.freeze(ra, baselineId, {
      esign: { challengeId: ch.challengeId, idToken },
    });
    expect(frozen.status).toBe('frozen');
    const v2 = await t.milestones.rebaseline(ra, baselineId, {
      reason: 'Nouvelle référence SYNTH',
    });
    expect(v2.version).toBe(2);
    const ch2 = await t.milestones.freezeChallenge(ra, v2.id);
    const tok2 = t.biz.oidc.issueIdToken({
      sub: ra.actor.id,
      nonce: t.biz.esign.nonceOf(ch2.challengeId) ?? '',
    });
    await t.milestones.freeze(ra, v2.id, {
      esign: { challengeId: ch2.challengeId, idToken: tok2 },
    });
    const all = await t.milestones.listBaselines(ra, 'C');
    expect(all.map((b) => b.status)).toEqual(['superseded', 'frozen']);
  });
});
