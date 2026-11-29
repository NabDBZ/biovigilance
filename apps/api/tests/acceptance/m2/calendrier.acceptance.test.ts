// Tests d'acceptation M2 (spec §13) — calendrier des RSA (lot M2-03). Titres identiques à
// `calendrier.feature`. Données 100 % synthétiques.
import { isBiovigilError, type UUID } from '@biovigil/contracts';
import { addMonthsToDate, dueCalendarDays } from '@biovigil/contracts/m2';
import { describe, expect, it } from 'vitest';
import { approveSchedule, scheduleFor } from '../../../src/m2-safety/test-support/fixtures.js';
import { createM2TestBed, SYNTH } from '../../../src/m2-safety/test-support/setup.js';

describe('Fonctionnalité: Calendrier des RSA', () => {
  it('@REQ-M2-001 @REQ-M2-002 Scénario: Première période depuis la première vente, puis périodes sans écart', async () => {
    const t = createM2TestBed('2027-01-15T15:00:00Z');
    // Étant donné la substance "méthylphénidate" avec une IBD au "1998-06-15"
    // Et une première vente au Canada du DIN "99999901" le "2027-02-01"
    const s = await scheduleFor(t, { ibd: '1998-06-15', firstSale: '2027-02-01' });
    // Quand je génère le calendrier sur 3 périodes
    const { periods, gaps } = await t.reference.periods(t.as('pv_specialist'), s.id as UUID, {
      count: '3',
    });
    // Alors les périodes sont …
    expect(periods.map((p) => `${p.start} → ${p.end}`)).toEqual([
      '2027-02-01 → 2027-06-14',
      '2027-06-15 → 2028-06-14',
      '2028-06-15 → 2029-06-14',
    ]);
    // Et aucune période ne dépasse 12 mois
    for (const p of periods) {
      expect(p.end <= dueCalendarDays(addMonthsToDate(p.start, 12), -1)).toBe(true);
    }
    // Et le contrôle d'écart ne signale aucun écart
    expect(gaps).toEqual([]);
  });

  it("@REQ-M2-002 Scénario: Calendrier refusé en cas d'écart", async () => {
    const t = createM2TestBed('2027-07-01T15:00:00Z');
    // Étant donné un calendrier existant dont la dernière période se termine le "2028-06-14"
    await scheduleFor(t, { firstSale: '2027-06-15' });
    // Quand je crée un nouveau calendrier commençant le "2028-07-01" pour la même substance
    const err = await t.reference
      .createSchedule(t.as('pv_specialist'), {
        substanceId: SYNTH.methylphenidate,
        presentationIds: [SYNTH.din99999901],
        anchor: 'custom',
        anchorDate: '2028-07-01',
        firstPeriodStart: '2028-07-01',
        periodMonths: 12,
        defaultFormat: 'pbrer',
        justification: 'SYNTH : alignement sur une autre juridiction',
      })
      .catch((e: unknown) => e);
    // Alors la création est refusée avec le code "GAP_DETECTED"
    expect(isBiovigilError(err) && err.details?.['reason']).toBe('GAP_DETECTED');
    expect(isBiovigilError(err) && err.code).toBe('VALIDATION');
  });

  it('@REQ-M2-002 @REQ-M2-015 Scénario: Approbation signée du calendrier par le pv_head', async () => {
    const t = createM2TestBed('2027-01-15T15:00:00Z');
    // Étant donné un calendrier proposé pour la substance "méthylphénidate"
    const s = await scheduleFor(t);
    // Quand le "pv_head" l'approuve avec sa signature électronique
    const approved = await approveSchedule(t, s.id as UUID);
    // Alors l'approbation est datée et liée à la signature
    expect(approved.approvedAt).toBe('2027-01-15T15:00:00.000Z');
    expect(approved.approvedSignatureId).toBeTruthy();
    // Et un événement d'audit "sign" est enregistré
    const events = await t.core.audit.query(
      t.as('pv_head'),
      {
        entity: { module: 'm2', type: 'm2_reporting_schedule', id: s.id as UUID },
      },
      {},
    );
    expect(events.items.some((e) => e.action === 'sign')).toBe(true);
  });
});
