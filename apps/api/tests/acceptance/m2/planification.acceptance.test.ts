// Tests d'acceptation M2 (spec §13) — planificateur des RSA (lot M2-04). Titres identiques à
// `planification.feature`. Données 100 % synthétiques.
import { corePresentationDinStatusChanged, type UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { PrismaM2Store } from '../../../src/m2-safety/store/prisma-store.js';
import { approveSchedule, scheduleFor } from '../../../src/m2-safety/test-support/fixtures.js';
import { createM2TestBed, SYNTH } from '../../../src/m2-safety/test-support/setup.js';

const ref = (id: string) => ({ module: 'm2' as const, type: 'm2_periodic_report', id: id as UUID });

describe('Fonctionnalité: Calendrier des RSA', () => {
  it('@REQ-M2-009 Scénario: Échéance de finalisation à 70 jours de la DLP', async () => {
    const t = createM2TestBed('2027-01-15T15:00:00Z');
    const s = await scheduleFor(t);
    await approveSchedule(t, s.id as UUID);
    // Étant donné un RSA dont la DLP est le "2027-06-14"
    const [r] = await t.store.find('report', { periodEnd: '2027-06-14' });
    expect(r?.status).toBe('scheduled');
    // Quand les données sont gelées (le travailleur passe après la DLP)
    t.clock.set(new Date('2027-06-15T04:00:00Z'));
    const tick = await t.scheduler.tick(t.system());
    expect(tick.locked).toBe(1);
    // Alors une échéance "M2_HC_ASR_FINALIZE_70D" est créée pour le "2027-08-23"
    const deadlines = await t.platform.deadlines.listForEntity(ref(r!.id));
    const fin = deadlines.find((d) => d.rule === 'M2_HC_ASR_FINALIZE_70D');
    expect(fin?.day0).toBe('2027-06-14');
    expect(Date.parse(fin!.dueAt)).toBe(Date.parse('2027-08-23T23:59:59-04:00'));
    expect(deadlines.find((d) => d.rule === 'M2_HC_ASR_DLP')?.status).toBe('met');
  });
});

describe('Fonctionnalité: PGR et communications', () => {
  it('@REQ-M2-012 Scénario: Conservation de 25 ans', async () => {
    // Étant donné un RSA créé le "2027-08-01"
    const t = createM2TestBed('2027-08-01T14:00:00Z');
    const s = await scheduleFor(t, { firstSale: '2027-06-15' });
    await approveSchedule(t, s.id as UUID);
    const [r] = await t.store.find('report', { scheduleId: s.id });
    // Alors "retentionUntil" vaut "2052-08-01"
    expect(r?.retentionUntil).toBe('2052-08-01');
    // Et toute tentative de suppression physique échoue : aucun dépôt n'offre de suppression
    // physique (la base la refuse par déclencheur, test `packages/db/test/m2`).
    expect('delete' in t.store).toBe(false);
    expect('delete' in PrismaM2Store.prototype).toBe(false);
  });

  it('@REQ-M2-010 Scénario: Produit dormant', async () => {
    const t = createM2TestBed('2027-01-15T15:00:00Z');
    const s = await scheduleFor(t);
    await approveSchedule(t, s.id as UUID);
    const before = await t.store.find('report', { scheduleId: s.id });
    // Étant donné un DIN passé au statut "dormant"
    await t.core.transaction(t.system(), (tctx) =>
      t.core.events.forModule('m0').publish(tctx, corePresentationDinStatusChanged, {
        presentationId: SYNTH.din99999901,
        din: '99999901',
        from: 'marketed',
        to: 'dormant',
      }),
    );
    await t.core.flush();
    // Quand le calendrier est recalculé (un an plus tard)
    t.clock.set(new Date('2028-01-15T15:00:00Z'));
    await t.scheduler.tick(t.system());
    // Alors les RSA suivants restent planifiés
    const after = await t.store.find('report', { scheduleId: s.id });
    expect(after.length).toBeGreaterThan(before.length);
    expect(after.some((r) => r.periodEnd === '2028-06-14' && r.status === 'scheduled')).toBe(true);
  });
});
