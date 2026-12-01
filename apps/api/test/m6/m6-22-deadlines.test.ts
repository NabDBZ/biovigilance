// M6-22 — règles d'échéance techniques : `M6_CUTOFF_RISK` planifiée à partir de l'échéance amont
// (16 h HE), respectée par le jour réputé de réception ; réévaluation aux rappels et escalades ;
// limites de 17 h et jours fériés ; `M6_PORTAL_PROOF` et `M6_SHORTAGES_PASSWORD`.
// REQ-M6-009, REQ-M6-032.
import { createHash } from 'node:crypto';
import type { UUID } from '@biovigil/contracts';
import { deemedReceiptDate } from '@biovigil/gateway';
import { InMemoryHolidayProvider } from '@biovigil/deadlines';
import { describe, expect, it } from 'vitest';
import {
  cutoffInstant,
  torontoMidnightOf,
} from '../../src/m6-submissions/deadlines/deadlines.service.js';
import { queueOffCesg } from '../../src/m6-submissions/test-support/fixtures.js';
import { createM6TestBed, type M6TestBed } from '../../src/m6-submissions/test-support/setup.js';

async function bed(now = '2026-12-04T15:00:00Z') {
  const t = createM6TestBed(now);
  await t.enrollments.seedDefaults(t.system());
  return t;
}

async function upstream(t: M6TestBed, dueAtIso: string): Promise<UUID> {
  const due = new Date(dueAtIso);
  const day0At = new Date(due.getTime() - 24 * 3600_000);
  const d = await t.platform.transactions.run(t.system(), (tctx) =>
    t.biz.deadlines.forModule('m4').schedule(tctx, {
      rule: 'M4_RECALL_HC_INITIAL_24H',
      entity: { module: 'm4', type: 'recall', id: '0192f0aa-0000-7000-8000-000000000002' as UUID },
      day0: day0At.toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }),
      day0At: day0At.toISOString(),
    }),
  );
  return d.id;
}

describe('M6-22 — règles d’échéance', () => {
  it('heure limite : 16 h HE le jour de l’échéance amont (heure d’hiver et d’été)', () => {
    expect(cutoffInstant('2026-12-05T04:00:00Z').toISOString()).toBe('2026-12-04T21:00:00.000Z');
    expect(cutoffInstant('2026-07-10T20:00:00Z').toISOString()).toBe('2026-07-10T20:00:00.000Z');
    expect(torontoMidnightOf('2026-07-10').toISOString()).toBe('2026-07-10T04:00:00.000Z');
    expect(torontoMidnightOf('2026-12-10').toISOString()).toBe('2026-12-10T05:00:00.000Z');
  });

  it('@REQ-M6-009 jour réputé de réception : limite de 17 h, fin de semaine, jour férié', () => {
    const holidays = new InMemoryHolidayProvider([
      { calendar: 'CA_FED', date: '2026-12-25', approvedBy: 'test' },
      { calendar: 'ON', date: '2026-12-28', approvedBy: 'test' },
    ] as never);
    // Vendredi 4 déc. 16 h 59 HE : le jour même ; 17 h 00 : lundi 7 déc.
    expect(deemedReceiptDate(new Date('2026-12-04T21:59:00Z'), holidays)).toBe('2026-12-04');
    expect(deemedReceiptDate(new Date('2026-12-04T22:00:00Z'), holidays)).toBe('2026-12-07');
    // Samedi : lundi. Jeudi 24 déc. 17 h 01 : 25 (férié) et 26-27 (fin de semaine), 28 (férié ON) → 29.
    expect(deemedReceiptDate(new Date('2026-12-05T15:00:00Z'), holidays)).toBe('2026-12-07');
    expect(deemedReceiptDate(new Date('2026-12-24T22:01:00Z'), holidays)).toBe('2026-12-29');
  });

  it('@REQ-M6-009 M6_CUTOFF_RISK planifiée à la demande ; respectée si reçue avant l’échéance amont', async () => {
    const t = await bed();
    const deadlineId = await upstream(t, '2026-12-05T04:00:00Z'); // 23 h HE le 4 déc.
    const q = await queueOffCesg(t, {
      authority: 'HC_OCS',
      channel: 'email',
      signerRoles: ['qp_rsd'],
      deadlineId,
    });
    const entity = { module: 'm6' as const, type: 'submission', id: q.submissionId };
    const [d] = await t.biz.deadlines.listForEntity(entity);
    expect(d).toMatchObject({ rule: 'M6_CUTOFF_RISK', status: 'open' });
    expect(Date.parse(d?.dueAt ?? '')).toBe(Date.parse('2026-12-04T21:00:00Z')); // 16 h HE
    const s = (await t.store.getSubmission(q.submissionId))!;
    // Jour réputé après l'échéance amont : non respectée ; jour même : respectée.
    await t.platform.transactions.run(t.system(), (tctx) =>
      t.deadlineService.onReceipt(tctx, s, '2026-12-07'),
    );
    expect((await t.biz.deadlines.listForEntity(entity))[0]?.status).toBe('open');
    await t.platform.transactions.run(t.system(), (tctx) =>
      t.deadlineService.onReceipt(tctx, s, '2026-12-04'),
    );
    expect((await t.biz.deadlines.listForEntity(entity))[0]?.status).toBe('met');
  });

  it('@REQ-M6-009 rappel ou escalade amont : tâche d’alerte si pas en file, une par niveau', async () => {
    const t = await bed();
    const deadlineId = await upstream(t, '2026-12-05T04:00:00Z');
    // Soumission demandée, paquet non signé : pas en file.
    await t.submissions.request(t.service('m4'), {
      sourceModule: 'm4',
      sourceRef: 'm4:synth:cutoff',
      authority: 'HC_OCS',
      channelHint: 'email',
      documentVersionIds: [
        await t.documents.add({
          bytes: new TextEncoder().encode('%PDF-1.7 SYNTH'),
          filename: 'a.pdf',
          mime: 'application/pdf',
        }),
      ],
      deadlineId,
    });
    const run = (level: string) =>
      t.platform.transactions.run(t.system(), (tctx) =>
        t.deadlineService.reevaluateCutoff(tctx, deadlineId, level),
      );
    expect(await run('reminder:P-1D')).toHaveLength(1);
    expect(await run('reminder:P-1D')).toHaveLength(0);
    expect(await run('escalated:1')).toHaveLength(1);
  });

  it('@REQ-M6-029 M6_PORTAL_PROOF respectée au dépôt de la preuve', async () => {
    const t = await bed();
    const q = await queueOffCesg(t, {
      authority: 'HC_OCS',
      channel: 'portal',
      signerRoles: ['qp_rsd'],
    });
    await t.transmissions.dispatch(q.transmissionId);
    const entity = { module: 'm6' as const, type: 'transmission', id: q.transmissionId };
    expect((await t.biz.deadlines.listForEntity(entity))[0]).toMatchObject({
      rule: 'M6_PORTAL_PROOF',
      status: 'open',
    });
    const bytes = new TextEncoder().encode('%PDF-1.7 SYNTH confirmation');
    const f = await t.core.storage.put(t.system(), {
      bytes,
      mime: 'application/pdf',
      filename: 'c.pdf',
    });
    await t.manual.record(q.signer, q.transmissionId, {
      sentAt: t.clock.now().toISOString(),
      proofs: [
        {
          kind: 'portal_confirmation_pdf',
          file: { fileId: f.fileId, sha256: createHash('sha256').update(bytes).digest('hex') },
          confirmationNumber: 'CSPS-2026-000777',
        },
      ],
      ackFiles: [],
    });
    expect((await t.biz.deadlines.listForEntity(entity))[0]?.status).toBe('met');
  });

  it('@REQ-M6-032 mot de passe des pénuries : 90 jours depuis la réinitialisation consignée', async () => {
    const t = await bed();
    const reset = new Date('2026-12-01T15:00:00Z');
    await t.deadlineService.recordShortagesPasswordReset(t.as('regulatory_affairs'), {
      resetAt: reset,
    });
    const enrollment = (await t.store.getEnrollment('shortages_site', undefined))!;
    const list = await t.biz.deadlines.listForEntity({
      module: 'm6',
      type: 'external_enrollment',
      id: enrollment.id,
    });
    expect(list).toHaveLength(1);
    expect(list[0]?.rule).toBe('M6_SHORTAGES_PASSWORD');
    expect(Date.parse(list[0]!.dueAt)).toBeGreaterThan(Date.parse('2027-02-27T00:00:00Z'));
    expect(Date.parse(list[0]!.dueAt)).toBeLessThan(Date.parse('2027-03-02T05:00:00Z'));
  });
});
