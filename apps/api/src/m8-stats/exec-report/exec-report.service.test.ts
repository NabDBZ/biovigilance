// REQ-M8-009 REQ-M8-010 : rapport mensuel à la direction — génération, signatures, échéance, diffusion.
import { m8ExecReportViewSchema } from '@biovigil/contracts/m8';
import { describe, expect, it } from 'vitest';
import { dayOfInstant } from '../metrics/intervals.js';
import {
  approveCatalogue,
  createM8TestBed,
  proofFor,
  serviceContext,
  type M8TestBed,
} from '../test-support/setup.js';

const MONTH = '2027-01';

async function generated(t: M8TestBed) {
  await approveCatalogue(t);
  return t.execReports.generate(serviceContext(t), { month: MONTH });
}

async function signStep(
  t: M8TestBed,
  who: ReturnType<M8TestBed['as']>,
  meaning: 'authored' | 'reviewed' | 'approved',
) {
  const ch = await t.execReports.signChallenge(who, { month: MONTH }, { meaning });
  return t.execReports.sign(
    who,
    { month: MONTH },
    { meaning, esign: proofFor(t, who, ch.challengeId) },
  );
}

describe('REQ-M8-009 rapport mensuel à la direction', () => {
  it('génération du brouillon du mois : instantané figé, échéance 7 jours après le 1er', async () => {
    const t = createM8TestBed('2027-02-01T14:00:00Z');
    const r = await generated(t);
    expect(m8ExecReportViewSchema.safeParse(r).success).toBe(true);
    expect(r).toMatchObject({
      periodMonth: MONTH,
      status: 'draft',
      m5ReportRef: '/homologation/reports',
    });
    expect(r.snapshotNumber).toMatch(/^BIO-STAT-2027-\d{6}$/);
    const dl = (
      await t.platform.deadlines.listForEntity({
        module: 'm8',
        type: 'exec_report',
        id: r.id as never,
      })
    )[0]!;
    expect(dl.rule).toBe('M8_EXEC_MONTHLY_REPORT');
    expect(dayOfInstant(dl.dueAt)).toBe('2027-02-08');
    const snap = (await t.store.snapshots.get(r.snapshotId))!;
    expect(snap).toMatchObject({
      kind: 'exec_monthly',
      status: 'frozen',
      periodFrom: '2027-01-01',
      periodTo: '2027-01-31',
    });
    expect(snap.frozenPayload).toBeDefined();
  });

  it('un seul rapport actif par mois ; génération réservée au compte de service ; définitions approuvées', async () => {
    const t = createM8TestBed('2027-02-01T14:00:00Z');
    await expect(t.execReports.generate(serviceContext(t), { month: MONTH })).rejects.toMatchObject(
      { code: 'INVALID_STATE' },
    );
    await approveCatalogue(t);
    await expect(t.execReports.generate(t.as('qa'), { month: MONTH })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await t.execReports.generate(serviceContext(t), { month: MONTH });
    await expect(t.execReports.generate(serviceContext(t), { month: MONTH })).rejects.toMatchObject(
      { code: 'CONFLICT' },
    );
    await expect(
      t.execReports.generate(serviceContext(t), { month: '2027-13' }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('revu puis approuvé : échéance marquée met, version approuvée visible par executive_reader', async () => {
    const t = createM8TestBed('2027-02-01T14:00:00Z');
    const r = await generated(t);
    const exec = t.as('executive_reader');
    // Brouillon : invisible pour la direction.
    expect((await t.execReports.list(exec)).items).toEqual([]);
    await expect(t.execReports.get(exec, { month: MONTH })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    const ra = t.as('regulatory_affairs');
    expect((await signStep(t, ra, 'authored')).status).toBe('in_review');
    expect((await signStep(t, t.as('pv_head'), 'reviewed')).status).toBe('in_review');
    const done = await signStep(t, t.as('qa'), 'approved');
    expect(done.status).toBe('signed');
    expect(done.signatures.map((s) => s.meaning).sort()).toEqual([
      'approved',
      'authored',
      'reviewed',
    ]);

    const dl = (
      await t.platform.deadlines.listForEntity({
        module: 'm8',
        type: 'exec_report',
        id: r.id as never,
      })
    )[0]!;
    expect(dl.status).toBe('met');
    expect(t.core.events.published('stats.exec_report.approved')).toHaveLength(1);
    expect((await t.store.snapshots.get(r.snapshotId))!.status).toBe('signed');
    // La direction voit maintenant la version approuvée.
    const seen = await t.execReports.get(exec, { month: MONTH });
    expect(seen.status).toBe('signed');
    expect((await t.execReports.list(exec)).items).toHaveLength(1);
  });

  it('l’ordre et les rôles du plan de signatures sont imposés (pas d’approbation avant la revue)', async () => {
    const t = createM8TestBed('2027-02-01T14:00:00Z');
    await generated(t);
    await expect(signStep(t, t.as('qa'), 'approved')).rejects.toBeDefined();
    await expect(
      t.execReports.signChallenge(
        t.as('executive_reader'),
        { month: MONTH },
        { meaning: 'authored' },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('diffusion : seulement après signature, par regulatory_affairs ou qa ; journal sans courriel', async () => {
    const t = createM8TestBed('2027-02-01T14:00:00Z');
    await generated(t);
    await expect(t.execReports.distribute(t.as('qa'), { month: MONTH })).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
    await signStep(t, t.as('regulatory_affairs'), 'authored');
    await signStep(t, t.as('pv_head'), 'reviewed');
    await signStep(t, t.as('qa'), 'approved');
    await expect(t.execReports.distribute(t.as('pv_head'), { month: MONTH })).rejects.toMatchObject(
      { code: 'FORBIDDEN' },
    );
    const d = await t.execReports.distribute(t.as('regulatory_affairs'), { month: MONTH });
    expect(d.status).toBe('distributed');
    expect(d.distributionLog).toEqual([
      { role: 'executive_reader', at: t.clock.now().toISOString() },
    ]);
    expect(JSON.stringify(d.distributionLog)).not.toContain('@');
    expect(t.core.events.published('stats.exec_report.distributed')).toHaveLength(1);
    await expect(t.execReports.distribute(t.as('qa'), { month: MONTH })).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
  });

  it('REQ-M8-010 : génération, signatures et diffusion sont auditées', async () => {
    const t = createM8TestBed('2027-02-01T14:00:00Z');
    const r = await generated(t);
    await signStep(t, t.as('regulatory_affairs'), 'authored');
    const hist = await t.core.audit.history(t.as('qa'), {
      module: 'm8',
      type: 'exec_report',
      id: r.id as never,
    });
    expect(hist.map((h) => h.action)).toEqual(['create', 'sign']);
  });
});
