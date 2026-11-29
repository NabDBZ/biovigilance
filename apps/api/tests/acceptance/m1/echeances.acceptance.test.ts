// Tests d'acceptation M1 (spec §13) — échéances M1 (lot M1-26). Titres identiques à
// `echeances.feature`. Données 100 % synthétiques.
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import {
  SYNTH_TERMS,
  activeRsi,
  caseWithSections,
  confirmTriage,
  toTriage,
} from '../../../src/m1-icsr/test-support/cases.js';
import {
  SYNTH_LICENSOR_ORG,
  SYNTH_LICENSOR_PARTNER,
  createM1TestBed,
} from '../../../src/m1-icsr/test-support/setup.js';

const caseRef = (id: UUID) => ({ module: 'm1' as const, type: 'icsr_case', id });

describe('Fonctionnalité: Jour 0 et échéance des cas graves canadiens', () => {
  it('@REQ-M1-002 @REQ-M1-005 Scénario: Cas grave canadien reçu par le concédant avant Biomed', async () => {
    const t = createM1TestBed('2027-03-04T15:30:00Z');
    // Étant donné un produit "Bio-Oxycodone" sous licence du partenaire "Concédant-Synth"
    await activeRsi(t, { terms: [{ ptCode: SYNTH_TERMS.somnolence.ptCode }] });
    // Et le partenaire a pris connaissance d'un cas complet le "2027-03-02T15:00:00-05:00"
    // Et Biomed reçoit le cas du partenaire le "2027-03-04T10:00:00-05:00"
    // Quand le spécialiste valide l'intake avec les 4 critères minimaux
    const st = await caseWithSections(t, undefined, {
      channel: 'partner',
      awarenessPartyOrgId: SYNTH_LICENSOR_ORG,
      receivedAt: '2027-03-04T15:00:00Z',
      partnerReceivedAt: '2027-03-02T20:00:00Z',
    });
    // Alors le jour 0 est le "2027-03-02"
    expect(st.case.day0At).toBe('2027-03-02T20:00:00.000Z');
    await t.core.transactions.run(t.as('pv_head'), (tctx) =>
      t.repo.updateCase(tctx, { ...st.case, licensorPartnerId: SYNTH_LICENSOR_PARTNER }),
    );
    await toTriage(t, st.case.id);
    await confirmTriage(t, st.case.id);
    // Et une échéance "M1_HC_SERIOUS_DOMESTIC_ADR_15D" est due le "2027-03-17T23:59:59-04:00"
    const dl = (await t.platform.deadlines.listForEntity(caseRef(st.case.id))).find(
      (d) => d.rule === 'M1_HC_SERIOUS_DOMESTIC_ADR_15D',
    );
    expect(Date.parse(dl!.dueAt)).toBe(Date.parse('2027-03-17T23:59:59-04:00'));
    // Et l'indicateur de ponctualité du partenaire indique 2 jours
    const timeliness = await t.core.transactions.run(t.as('pv_specialist'), async (tctx) => {
      const intake = (await t.repo.listIntakesForCase(st.case.id))[0]!;
      return t.scheduler.recordPartnerInbound(tctx, {
        caseId: st.case.id,
        intakeId: intake.id,
        partnerId: SYNTH_LICENSOR_PARTNER,
        partnerReceivedAt: intake.partnerReceivedAt!,
        receivedAt: intake.receivedAt,
        serious: true,
      });
    });
    expect(timeliness.delayDays).toBe(2);
  });
});

describe('Fonctionnalité: Partenaires et conformité', () => {
  it('@REQ-M1-017 Scénario: Échange sortant en retard vers le concédant', async () => {
    const t = createM1TestBed('2027-04-01T16:00:00Z');
    // Étant donné une entente fixant 2 jours civils pour les cas graves sortants
    await t.core.transactions.run(t.as('pv_head'), (tctx) =>
      t.repo.saveSdeaTerms(tctx, {
        id: '019acb00-0000-7000-9000-0000000ac001' as UUID,
        partnerId: SYNTH_LICENSOR_PARTNER,
        agreementDocumentId: '019acb00-0000-7000-9000-0000000ac002' as UUID,
        effectiveFrom: '2026-01-01T05:00:00.000Z',
        productIds: [],
        inboundSeriousDays: 2,
        inboundNonSeriousDays: 30,
        outboundSeriousDays: 2,
        outboundNonSeriousDays: 30,
        dayType: 'calendar',
        exchangeFormat: 'e2b_r3',
        literatureOwner: 'biomed',
        foreignCasesScope: 'SYNTH',
        reconciliationFrequency: 'monthly',
      }),
    );
    // Et un cas grave sur un produit sous licence avec un jour 0 le "2027-04-01"
    const st = await caseWithSections(t, undefined, { receivedAt: '2027-04-01T15:00:00Z' });
    await t.core.transactions.run(t.as('pv_head'), (tctx) =>
      t.repo.updateCase(tctx, { ...st.case, licensorPartnerId: SYNTH_LICENSOR_PARTNER }),
    );
    await toTriage(t, st.case.id);
    await confirmTriage(t, st.case.id);
    // Quand aucun échange n'est enregistré le "2027-04-03T23:59:59-04:00"
    t.clock.set(new Date(Date.parse('2027-04-03T23:59:59-04:00') + 1000));
    await t.biz.deadlines.tick();
    // Alors l'échéance "M1_PARTNER_OUTBOUND_SERIOUS" passe à "missed"
    const dl = (await t.platform.deadlines.listForEntity(caseRef(st.case.id))).find(
      (d) => d.rule === 'M1_PARTNER_OUTBOUND_SERIOUS',
    );
    expect(dl?.status).toBe('missed');
    expect(Date.parse(dl!.dueAt)).toBe(Date.parse('2027-04-03T23:59:59-04:00'));
  });
});
