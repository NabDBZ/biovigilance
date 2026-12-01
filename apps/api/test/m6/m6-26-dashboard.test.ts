// M6-26 — tableau de bord : valeurs vérifiées sur des données synthétiques. REQ-M6-008, REQ-M6-010.
import type { UUID } from '@biovigil/contracts';
import { m6DashboardSchema } from '@biovigil/contracts/m6';
import { describe, expect, it } from 'vitest';
import {
  DashboardService,
  median,
  monthOf,
} from '../../src/m6-submissions/dashboard/dashboard.service.js';
import type { SubmissionRow, TransmissionRow } from '../../src/m6-submissions/store/model.js';
import { createM6TestBed } from '../../src/m6-submissions/test-support/setup.js';

const id = (n: number) => `0192f0aa-0000-7000-8000-${n.toString(16).padStart(12, '0')}` as UUID;
const at = (s: string) => new Date(s);

function submission(n: number, authority: SubmissionRow['authority']): SubmissionRow {
  return {
    id: id(n),
    authority,
    channel: 'CESG_AS2',
    payloadDocumentVersionIds: [],
    status: 'sent',
    sourceModule: 'm2',
    sourceRef: `m2:synth:${n}`,
    createdAt: at('2027-01-01T00:00:00Z'),
  };
}

function transmission(n: number, s: number, over: Partial<TransmissionRow>): TransmissionRow {
  return {
    id: id(n),
    submissionId: id(s),
    channel: 'CESG_AS2',
    environment: 'production',
    mode: 'direct',
    attempt: 1,
    idempotencyKey: `k${n}`,
    status: 'accepted',
    queuedAt: at('2027-01-10T15:00:00Z'),
    initiatedById: id(900),
    ...over,
  } as TransmissionRow;
}

describe('M6-26 — tableau de bord', () => {
  it('médiane et mois (heure de l’Est)', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(monthOf(at('2027-02-01T03:00:00Z'))).toBe('2027-01'); // 22 h HE le 31 janvier
  });

  it('@REQ-M6-008 indicateurs calculés sur des transmissions synthétiques', async () => {
    const t = createM6TestBed('2027-02-15T15:00:00Z');
    const rows: [SubmissionRow, TransmissionRow][] = [
      [
        submission(1, 'HC_MHPD'),
        transmission(11, 1, {
          sentAt: at('2027-01-10T15:00:00Z'),
          hcOfficialReceiptAt: at('2027-01-10T15:10:00Z'),
        }),
      ],
      [
        submission(2, 'HC_MHPD'),
        transmission(12, 2, {
          status: 'hc_validation_failed',
          sentAt: at('2027-01-12T15:00:00Z'),
          hcOfficialReceiptAt: at('2027-01-12T15:30:00Z'),
        }),
      ],
      [
        submission(3, 'HC_PDD'),
        transmission(13, 3, {
          status: 'sent_awaiting_mdn',
          queuedAt: at('2027-02-10T15:00:00Z'),
          sentAt: at('2027-02-10T15:00:00Z'),
        }),
      ],
      [
        submission(4, 'HC_OCS'),
        transmission(14, 4, {
          channel: 'portal',
          mode: 'package',
          status: 'manual_pending',
          queuedAt: at('2027-02-11T15:00:00Z'),
        }),
      ],
      [
        submission(5, 'HC_OCS'),
        transmission(15, 5, { status: 'cancelled', queuedAt: at('2027-02-11T15:00:00Z') }),
      ],
    ];
    await t.platform.transactions.run(t.system(), async (tctx) => {
      for (const [s, tr] of rows) {
        await t.store.insertSubmission(tctx, s);
        await t.store.insertTransmission(tctx, tr);
      }
      await t.store.saveOutage(tctx, {
        id: id(50),
        channel: 'email',
        startedAt: at('2027-02-14T10:00:00Z'),
        source: 'user',
        declaredById: id(900),
        description: 'Panne synthétique',
      });
    });
    const out = m6DashboardSchema.parse(
      await new DashboardService(t.platform, t.store).dashboard(t.as('read_only_auditor'), {
        from: '2027-01-01',
        to: '2027-02-28',
      }),
    );
    expect(out.transmissionsByAuthorityMonth).toEqual([
      { authority: 'HC_MHPD', month: '2027-01', count: 2 },
      { authority: 'HC_OCS', month: '2027-02', count: 1 },
      { authority: 'HC_PDD', month: '2027-02', count: 1 },
    ]);
    // (10 min + 30 min) → médiane 20 min ; 1 rejet sur 2 réceptions.
    expect(out.medianSendToHcReceiptMinutes).toBe(20);
    expect(out.hcValidationRejectionRate).toBe(0.5);
    // MDN attendu depuis 5 jours : en retard ; un envoi manuel sans preuve ; une panne ouverte.
    expect(out.overdueAcknowledgements).toBe(1);
    expect(out.manualSendsWithoutProof).toBe(1);
    expect(out.channelsDown).toBe(1);
    expect(out.certificatesExpiringWithin60Days).toBe(0);
    // Période sans donnée : médiane nulle, taux à 0.
    const empty = await new DashboardService(t.platform, t.store).dashboard(
      t.as('read_only_auditor'),
      { from: '2026-01-01', to: '2026-01-31' },
    );
    expect(empty.medianSendToHcReceiptMinutes).toBeNull();
    expect(empty.transmissionsByAuthorityMonth).toEqual([]);
  });
});
