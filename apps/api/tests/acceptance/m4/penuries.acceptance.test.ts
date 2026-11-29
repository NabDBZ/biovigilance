// Tests d'acceptation M4 (spec §13) — pénuries et cessations (lot M4-13). Titres identiques à
// `penuries.feature`. Données 100 % synthétiques.
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { DOC } from '../../../src/m4-recalls/test-support/fixtures.js';
import {
  SYNTH_PRESENTATION,
  createM4TestBed,
  type M4TestBed,
} from '../../../src/m4-recalls/test-support/setup.js';

const EVIDENCE = '019acb00-0000-7000-9000-0000004c1001' as UUID;
/** Fin de journée HE (EST) d'une date d'hiver. */
const eodEst = (day: string) => Date.parse(`${day}T23:59:59-05:00`);
const eodEdt = (day: string) => Date.parse(`${day}T23:59:59-04:00`);

function shortage(t: M4TestBed, anticipatedStartDate?: string) {
  return t.shortages.confirm(t.as('regulatory_affairs'), {
    productPresentationId: SYNTH_PRESENTATION,
    signalAt: '2027-01-15T14:00:00Z',
    determinedAt: '2027-01-20T14:00:00Z',
    ...(anticipatedStartDate ? { anticipatedStartDate } : {}),
    reasonFr: 'Retard de fabrication chez le concédant (synthétique).',
    reasonEn: 'Manufacturing delay at the licensor (synthetic).',
  });
}

describe('Fonctionnalité: Pénuries et cessations', () => {
  it("@REQ-M4-021 @REQ-M4-022 Scénario: Choix de la règle selon l'horizon de la pénurie prévue", async () => {
    const t = createM4TestBed('2027-01-15T16:00:00Z');
    // Étant donné un signal du "2027-01-15" avec une rupture projetée le "2027-09-01"
    const s = await shortage(t, '2027-09-01');
    // Alors la règle "M4_SHORTAGE_ANTICIPATED_GT6M" s'applique avec due_at le "2027-03-01"
    expect(s.rule).toBe('anticipated_gt_6m');
    const gt = s.deadlines.find((d) => d.rule === 'M4_SHORTAGE_ANTICIPATED_GT6M');
    expect(Date.parse(gt!.dueAt)).toBe(eodEst('2027-03-01'));
    // Mais si la rupture projetée est le "2027-06-01" : 5 jours depuis le signal (jour 0, QO-45)
    const s2 = await shortage(t, '2027-06-01');
    const le = s2.deadlines.find((d) => d.rule === 'M4_SHORTAGE_ANTICIPATED_LE6M_5D');
    expect(Date.parse(le!.dueAt)).toBe(eodEst('2027-01-20'));
  });

  it('@REQ-M4-024 @REQ-M4-025 @REQ-M4-020 @REQ-M4-031 @REQ-M4-032 Scénario: Mises à jour et fin dans les 2 jours', async () => {
    const t = createM4TestBed('2027-01-15T16:00:00Z');
    const ra = t.as('regulatory_affairs');
    // Étant donné une pénurie affichée
    const s = await shortage(t, '2027-06-01');
    await t.shortages.posting(ra, s.id as UUID, {
      hpsReportId: 'HPS-SYNTH-1',
      postedAt: '2027-01-15T15:30:00Z',
      postingEvidenceId: EVIDENCE,
    });
    const payload = await t.shortages.hpsPayload(ra, s.id as UUID, 'en');
    expect(payload.fields.map((f) => f.code).join('')).toBe('abcdefghijkl');
    expect(payload.fields.find((f) => f.code === 'l')!.value).toContain('synthetic');
    // Quand un changement de date de fin est constaté le "2027-05-03"
    t.clock.set('2027-05-03T16:00:00Z');
    const u = await t.shortages.addUpdate(ra, s.id as UUID, {
      changeType: 'end_date_changed',
      changeIdentifiedAt: '2027-05-03T15:00:00Z',
      estimatedEndDate: '2027-09-30',
    });
    // Alors une échéance "M4_SHORTAGE_UPDATE_2D" est créée pour le "2027-05-05"
    const [d] = await t.platform.deadlines.listForEntity({
      module: 'm4',
      type: 'shortage_update',
      id: u.id,
    });
    expect(d!.rule).toBe('M4_SHORTAGE_UPDATE_2D');
    expect(Date.parse(d!.dueAt)).toBe(eodEdt('2027-05-05'));
    // Et sa preuve d'affichage la respecte
    await t.shortages.postUpdate(ra, s.id as UUID, u.id, {
      postedAt: '2027-05-03T15:50:00Z',
      postingEvidenceId: EVIDENCE,
    });
    const after = await t.shortages.get(ra, s.id as UUID);
    expect(after.estimatedEndDate).toBe('2027-09-30');
    expect(after.deadlines.every((x) => x.status === 'met')).toBe(true);
  });

  it("@REQ-M4-027 @REQ-M4-028 Scénario: Cessation décidée moins de 12 mois à l'avance", async () => {
    const t = createM4TestBed('2027-02-10T16:00:00Z');
    const ra = t.as('regulatory_affairs');
    // Étant donné une décision de cessation le "2027-02-10" pour le "2027-08-31"
    const body = {
      productPresentationId: SYNTH_PRESENTATION,
      decisionAt: '2027-02-10T15:00:00Z',
      discontinuationDate: '2027-08-31',
      reasonFr: 'Décision commerciale (synthétique).',
      reasonEn: 'Business decision (synthetic).',
    };
    const challenge = await t.shortages.discontinuationChallenge(ra, body);
    const d = await t.shortages.decideDiscontinuation(ra, {
      ...body,
      esign: t.proof(ra, challenge),
    });
    expect(d.number).toMatch(/^BIO-CES-2027-/);
    const deadlines = await t.platform.deadlines.listForEntity({
      module: 'm4',
      type: 'discontinuation',
      id: d.id,
    });
    // Alors l'échéance "M4_DISCONTINUATION_LE12M_5D" est le "2027-02-15"
    const le = deadlines.find((x) => x.rule === 'M4_DISCONTINUATION_LE12M_5D');
    expect(Date.parse(le!.dueAt)).toBe(eodEst('2027-02-15'));
    // Et l'échéance "M4_DISCONTINUATION_MINISTER_30D" est le "2027-09-30"
    const mi = deadlines.find((x) => x.rule === 'M4_DISCONTINUATION_MINISTER_30D');
    expect(Date.parse(mi!.dueAt)).toBe(eodEdt('2027-09-30'));
    void DOC;
  });

  it('@REQ-M4-029 Scénario: Absence de vente pendant 12 mois', async () => {
    const t = createM4TestBed('2027-01-15T16:00:00Z');
    // Étant donné un DIN dont la dernière vente importée est le "2026-12-15"
    const w = await t.core.transactions.run(t.as('regulatory_affairs'), (tctx) =>
      t.shortages.watchNoSale(tctx, SYNTH_PRESENTATION, '2026-12-15'),
    );
    // Alors une alerte préventive est créée le "2027-10-15"
    expect(w.alertAt).toBe('2027-10-15');
    // Et l'échéance "M4_NO_SALE_12M_MINISTER_30D" est le "2028-01-14"
    const [watch] = await t.shortages.noSaleWatch(t.as('regulatory_affairs'));
    expect(watch!.deadline!.rule).toBe('M4_NO_SALE_12M_MINISTER_30D');
    expect(Date.parse(watch!.deadline!.dueAt)).toBe(eodEst('2028-01-14'));
  });

  it('@REQ-M4-033 Scénario: Demande de la RAMQ sur les stocks : réponse en 24 h', async () => {
    const t = createM4TestBed('2027-03-01T16:00:00Z');
    const r = await t.shortages.authorityRequest(t.as('regulatory_affairs'), {
      authority: 'MSSS_RAMQ',
      basis: 'A-29.01_60.0.6',
      receivedAt: '2027-03-01T15:00:00Z',
    });
    const d = r.deadlines.find((x) => x.rule === 'M4_RAMQ_STOCK_INFO_24H');
    expect(Date.parse(d!.dueAt)).toBe(Date.parse('2027-03-02T15:00:00Z'));
  });
});
