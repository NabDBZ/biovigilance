// M6-21 — rapprochement quotidien (J-1), revue signée « reviewed », journal des transmissions
// (liste, export CSV et PDF audité). REQ-M6-008, REQ-M6-036.
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { csvCell } from '../../src/m6-submissions/journal/journal.service.js';
import { torontoMidnight } from '../../src/m6-submissions/reconciliation/reconciliation.service.js';
import { esignProof, queueOffCesg } from '../../src/m6-submissions/test-support/fixtures.js';
import { createM6TestBed } from '../../src/m6-submissions/test-support/setup.js';

async function bed(now = '2026-12-05T11:00:00Z') {
  // 06 h HE (UTC-5 en décembre) = 11 h UTC.
  const t = createM6TestBed(now);
  await t.enrollments.seedDefaults(t.system());
  return t;
}

describe('M6-21 — rapprochement et journal', () => {
  it('minuit de l’Est', () => {
    expect(torontoMidnight(new Date('2026-12-05T11:00:00Z')).toISOString()).toBe(
      '2026-12-05T05:00:00.000Z',
    );
  });

  it('@REQ-M6-008 anomalies : envoi manuel sans preuve ; tâches ; passe idempotente', async () => {
    const t = await bed('2026-12-04T15:00:00Z');
    const a = await queueOffCesg(t, {
      authority: 'HC_OCS',
      channel: 'portal',
      signerRoles: ['qp_rsd'],
    });
    await t.transmissions.dispatch(a.transmissionId);
    t.clock.advance(20 * 3600_000); // 2026-12-05 11:00 UTC
    const r = await t.reconciliation.run(t.system());
    expect(r.checkedCount).toBe(1);
    expect(r.anomalies).toEqual([
      { transmissionId: a.transmissionId, code: 'missing_delivery_proof' },
    ]);
    expect((await t.reconciliation.run(t.system())).id).toBe(r.id);
    expect((await t.reconciliation.list(t.as('qa'), { reviewed: false })).map((x) => x.id)).toEqual(
      [r.id],
    );
  });

  it('@REQ-M6-008 revue signée : une seule fois ; échéance respectée', async () => {
    const t = await bed();
    const r = await t.reconciliation.run(t.system());
    const qa = t.as('qa');
    await expect(
      t.reconciliation.review(qa, r.id, { esign: { challengeId: 'x' } }),
    ).rejects.toBeDefined();
    const challenge = await t.reconciliation.reviewChallenge(qa, r.id);
    const done = await t.reconciliation.review(qa, r.id, {
      esign: esignProof(t, qa, challenge),
    });
    expect(done.reviewedAt).toBeDefined();
    expect(done.reviewSignatureId).toBeDefined();
    await expect(t.reconciliation.reviewChallenge(qa, r.id)).rejects.toMatchObject({
      details: { reason: 'RECONCILIATION_ALREADY_REVIEWED' },
    });
    const [d] = await t.biz.deadlines.listForEntity({
      module: 'm6',
      type: 'reconciliation',
      id: r.id as UUID,
    });
    expect(d?.status).toBe('met');
  });

  it('@REQ-M6-036 journal : filtres, export CSV et PDF audités', async () => {
    const t = await bed();
    const a = await queueOffCesg(t, {
      authority: 'HC_ROEB',
      channel: 'email',
      signerRoles: ['qp_rsd'],
    });
    await queueOffCesg(t, { authority: 'HC_OCS', channel: 'email', signerRoles: ['qp_rsd'] });
    const list = await t.journal.list(t.as('read_only_auditor'), { authority: 'HC_ROEB' });
    expect(list.items.map((i) => i.id)).toEqual([a.transmissionId]);
    const q = { from: '2026-01-01T00:00:00Z', to: '2027-01-01T00:00:00Z' };
    const csv = await t.journal.export(t.as('qa'), { ...q, format: 'csv' });
    const lines = Buffer.from(csv.bytes).toString('utf8').trim().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('submissionId,authority');
    const pdf = await t.journal.export(t.as('qa'), { ...q, format: 'pdf' });
    expect(Buffer.from(pdf.bytes).subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.count).toBe(2);
    await expect(
      t.journal.export(t.as('admin_system'), { ...q, format: 'csv' }),
    ).rejects.toBeDefined();
  });

  it('CSV : formules de tableur neutralisées', () => {
    expect(csvCell('=1+1')).toBe("'=1+1");
    expect(csvCell('a,b')).toBe('"a,b"');
  });
});
