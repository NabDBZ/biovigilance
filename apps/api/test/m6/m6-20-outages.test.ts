// M6-20 — pannes et repli : déclaration, tâche de repli immédiate si une échéance amont tombe dans
// moins de 24 h (`M6_FALLBACK_SWITCH`), bascule liée, jamais de renvoi après MDN. REQ-M6-011,
// REQ-M6-024.
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { queueOffCesg } from '../../src/m6-submissions/test-support/fixtures.js';
import { createM6TestBed, type M6TestBed } from '../../src/m6-submissions/test-support/setup.js';

async function bed() {
  const t = createM6TestBed('2026-12-04T15:00:00Z');
  await t.enrollments.seedDefaults(t.system());
  return t;
}

async function upstream(t: M6TestBed, hours: number): Promise<UUID> {
  const at = new Date(t.clock.now().getTime() + hours * 3600_000);
  const d = await t.platform.transactions.run(t.system(), (tctx) =>
    t.biz.deadlines.forModule('m4').schedule(tctx, {
      rule: 'M4_RECALL_HC_INITIAL_24H',
      entity: { module: 'm4', type: 'recall', id: '0192f0aa-0000-7000-8000-000000000001' as UUID },
      day0: new Date(at.getTime() - 24 * 3600_000).toLocaleDateString('en-CA', {
        timeZone: 'America/Toronto',
      }),
      day0At: new Date(at.getTime() - 24 * 3600_000).toISOString(),
    }),
  );
  return d.id;
}

describe('M6-20 — pannes et repli', () => {
  it('@REQ-M6-011 panne : tâche de repli immédiate si l’échéance amont est dans moins de 24 h', async () => {
    const t = await bed();
    const near = await queueOffCesg(t, {
      authority: 'HC_OCS',
      channel: 'email',
      signerRoles: ['qp_rsd'],
      deadlineId: await upstream(t, 10),
    });
    const far = await queueOffCesg(t, {
      authority: 'HC_OCS',
      channel: 'email',
      signerRoles: ['qp_rsd'],
      deadlineId: await upstream(t, 200),
    });
    const outage = await t.outages.declare(t.as('pv_head'), {
      channel: 'email',
      description: 'Boîte partagée indisponible (essai synthétique)',
    });
    expect(outage.threatenedSubmissionIds).toEqual([near.submissionId]);
    expect(outage.threatenedSubmissionIds).not.toContain(far.submissionId);
    const ds = await t.biz.deadlines.listForEntity({
      module: 'm6',
      type: 'submission',
      id: near.submissionId,
    });
    const d = ds.find((x) => x.rule === 'M6_FALLBACK_SWITCH');
    expect(d?.rule).toBe('M6_FALLBACK_SWITCH');
    // Une seule tâche par soumission : une seconde passe n'en crée pas.
    expect(await t.outages.checkThreatened(t.system())).toEqual([]);
    const list = await t.outages.list(t.as('pv_head'), { open: true });
    expect(list).toHaveLength(1);
    const closed = await t.outages.close(t.as('pv_head'), outage.id as UUID, {
      reason: 'Rétablie',
    });
    expect(closed.endedAt).toBeDefined();
    await expect(
      t.outages.close(t.as('pv_head'), outage.id as UUID, { reason: 'Encore' }),
    ).rejects.toMatchObject({ details: { reason: 'OUTAGE_INVALID_STATE' } });
    expect(await t.outages.list(t.as('pv_head'), { open: true })).toHaveLength(0);
  });

  it('@REQ-M6-024 repli : nouvelle transmission liée à l’ancienne et à la panne', async () => {
    const t = await bed();
    const q = await queueOffCesg(t, {
      authority: 'HC_ROEB',
      channel: 'email',
      signerRoles: ['qp_rsd'],
    });
    const outage = await t.outages.declare(t.as('pv_head'), {
      channel: 'email',
      description: 'Panne de courriel (essai)',
    });
    await expect(
      t.outages.startFallback(t.as('pv_head'), q.transmissionId, {
        channel: 'email',
        reason: 'même canal',
      }),
    ).rejects.toMatchObject({ details: { reason: 'FALLBACK_CHANNEL_INVALID' } });
    const fb = await t.outages.startFallback(t.as('pv_head'), q.transmissionId, {
      channel: 'fax',
      reason: 'Panne du courriel, échéance proche',
    });
    expect(fb).toMatchObject({
      channel: 'fax',
      fallbackOfId: q.transmissionId,
      outageId: outage.id,
      status: 'queued',
    });
    expect((await t.store.getTransmission(q.transmissionId))?.status).toBe('cancelled');
  });

  it('@REQ-M6-011 aucun repli après le MDN (pas de renvoi)', async () => {
    const t = await bed();
    const q = await queueOffCesg(t, {
      authority: 'HC_ROEB',
      channel: 'email',
      signerRoles: ['qp_rsd'],
    });
    const row = (await t.store.getTransmission(q.transmissionId))!;
    await t.platform.transactions.run(t.system(), (tctx) =>
      t.store.updateTransmission(tctx, { ...row, status: 'mdn_received' }),
    );
    await expect(
      t.outages.startFallback(t.as('pv_head'), q.transmissionId, { channel: 'fax', reason: 'x' }),
    ).rejects.toMatchObject({ details: { reason: 'RESEND_NOT_ALLOWED' } });
  });
});
