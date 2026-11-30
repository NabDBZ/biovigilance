// M6-23 à M6-26 — tableau de suivi `GET /board` : état, échéance, responsable, prochaine action.
// REQ-M6-029, REQ-M6-010.
import { m6BoardSchema } from '@biovigil/contracts/m6';
import { describe, expect, it } from 'vitest';
import {
  nextActionOfSubmission,
  nextActionOfTransmission,
  ownerOfAuthority,
} from '../../src/m6-submissions/dashboard/board.service.js';
import { queueOffCesg } from '../../src/m6-submissions/test-support/fixtures.js';
import { createM6TestBed } from '../../src/m6-submissions/test-support/setup.js';
import type { TransmissionRow } from '../../src/m6-submissions/store/model.js';

const base = {
  id: '01a24191-bd80-7092-97fb-3d3fed193a5e',
  submissionId: '01a24191-bd80-7092-97fb-3d3fed193a5f',
  channel: 'CESG_AS2',
  environment: 'production',
  mode: 'direct',
  attempt: 1,
  idempotencyKey: 'k',
  status: 'queued',
  queuedAt: new Date('2026-12-04T15:00:00Z'),
  initiatedById: '01a24191-bd80-7092-97fb-3d3fed193a60',
} as unknown as TransmissionRow;

describe('M6-23 — tableau de suivi', () => {
  it('@REQ-M6-010 prochaine action d’une transmission selon l’état et le retard', () => {
    const now = new Date('2026-12-04T20:00:00Z');
    const at = (status: string, sentAt?: string) =>
      nextActionOfTransmission(
        { ...base, status, ...(sentAt ? { sentAt: new Date(sentAt) } : {}) } as TransmissionRow,
        now,
      );
    expect(at('sent_awaiting_mdn', '2026-12-04T19:30:00Z')).toBe('wait_mdn');
    expect(at('sent_awaiting_mdn', '2026-12-04T18:00:00Z')).toBe('contact_esg_helpdesk');
    expect(at('gateway_ack', '2026-12-04T19:00:00Z')).toBe('wait_hc_ack');
    expect(at('gateway_ack', '2026-12-04T10:00:00Z')).toBe('contact_cesg');
    expect(at('failed_transport')).toBe('start_fallback');
    expect(at('manual_pending')).toBe('record_proof');
    expect(at('hc_validation_failed')).toBe('prepare_correction');
  });

  it('prochaine action d’une soumission selon son paquet', () => {
    const s = { id: 'x', authority: 'HC_MHPD' } as never;
    const pkg = (status: string, extra = {}) => ({ status, ...extra }) as never;
    expect(nextActionOfSubmission(s, pkg('draft'), false)).toBe('request_dossier_id');
    expect(nextActionOfSubmission(s, pkg('draft', { dossierId: 'd' }), false)).toBe(
      'import_rep_xml',
    );
    expect(nextActionOfSubmission(s, pkg('validated'), false)).toBe('sign');
    expect(nextActionOfSubmission(s, pkg('signed'), false)).toBe('transmit');
    expect(ownerOfAuthority('HC_OCS')).toEqual({ role: 'qp_rsd' });
  });

  it('@REQ-M6-029 GET /board : éléments valides au contrat, échéance de preuve et responsable', async () => {
    const t = createM6TestBed('2026-12-04T15:00:00Z');
    await t.enrollments.seedDefaults(t.system());
    const q = await queueOffCesg(t, {
      authority: 'HC_OCS',
      channel: 'portal',
      signerRoles: ['qp_rsd'],
    });
    await t.transmissions.dispatch(q.transmissionId);
    const board = m6BoardSchema.parse(
      await t.board.board(t.as('qa'), { section: 'transmissions' }),
    );
    expect(board.items).toHaveLength(1);
    expect(board.items[0]).toMatchObject({
      kind: 'transmission',
      status: 'manual_pending',
      owner: { role: 'qp_rsd' },
      nextAction: 'record_proof',
    });
    expect(board.items[0]?.dueAt).not.toBeNull();
    const all = m6BoardSchema.parse(await t.board.board(t.as('qa'), {}));
    expect(all.items.some((i) => i.kind === 'enrollment')).toBe(true);
  });
});
