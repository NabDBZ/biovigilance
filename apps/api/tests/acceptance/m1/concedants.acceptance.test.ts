// Échanges avec les concédants (lot M1-29) : `concedants.feature`. Données 100 % synthétiques.
import type { RequestContext, UUID } from '@biovigil/contracts';
import { SEED_IDS } from '@biovigil/testing';
import { describe, expect, it } from 'vitest';
import { PartnerService, parsePartnerList } from '../../../src/m1-icsr/partners/partner.service.js';
import { InMemoryPartnerStore } from '../../../src/m1-icsr/partners/store.js';
import { caseWithSections } from '../../../src/m1-icsr/test-support/cases.js';
import { createM1TestBed } from '../../../src/m1-icsr/test-support/setup.js';

const PARTNER = SEED_IDS.partnerIndia;
const DOC = '019acb00-0000-7000-9000-0000000e8001';

const terms = (over: Record<string, unknown> = {}) => ({
  agreementDocumentId: DOC,
  effectiveFrom: '2027-01-01T00:00:00.000Z',
  productIds: [],
  inboundSeriousDays: 2,
  inboundNonSeriousDays: 30,
  outboundSeriousDays: 2,
  outboundNonSeriousDays: 30,
  dayType: 'calendar',
  exchangeFormat: 'e2b_r3',
  literatureOwner: 'biomed',
  foreignCasesScope: 'SYNTH cas étrangers graves et imprévus',
  reconciliationFrequency: 'monthly',
  hcSubmitter: 'biomed',
  ...over,
});

function bed(csv = 'partner_case_no\n') {
  const t = createM1TestBed();
  const reports: string[] = [];
  const svc = new PartnerService(t.platform, t.repo, t.cases, {
    store: new InMemoryPartnerStore(),
    directory: {
      organizationOf: async (id) => (id === PARTNER ? SEED_IDS.orgPartnerIndia : undefined),
    },
    transferGuard: t.core.transferGuard,
    files: { read: async () => new TextEncoder().encode(csv) },
    reports: {
      async deposit(_c, i) {
        reports.push(new TextDecoder().decode(i.bytes));
        return { documentVersionId: '019acb00-0000-7000-9000-0000000e8002' as UUID };
      },
    },
  });
  return { t, svc, reports };
}

async function sign(
  t: ReturnType<typeof createM1TestBed>,
  ctx: RequestContext,
  challengeId: string,
) {
  const idToken = t.biz.oidc.issueIdToken({
    sub: ctx.actor.id,
    nonce: t.biz.esign.nonceOf(challengeId as never) ?? '',
  });
  return { challengeId: challengeId as UUID, idToken };
}

async function putTerms(
  t: ReturnType<typeof createM1TestBed>,
  svc: PartnerService,
  over: Record<string, unknown> = {},
) {
  const pvHead = t.as('pv_head');
  const body = terms(over);
  const ch = await svc.termsChallenge(pvHead, PARTNER, { terms: body });
  return svc.putTerms(pvHead, PARTNER, {
    terms: body,
    esign: await sign(t, pvHead, ch.challengeId),
  });
}

describe('Concédants et partenaires (M1-29)', () => {
  it('@REQ-M1-017 Scénario: conditions d’entente signées, versionnées, signature liée au contenu', async () => {
    const { t, svc } = bed();
    const first = await putTerms(t, svc);
    expect(first.signatureId).toBeTruthy();
    const second = await putTerms(t, svc, {
      effectiveFrom: '2027-03-01T00:00:00.000Z',
      inboundSeriousDays: 3,
    });
    const { items } = await svc.getTerms(t.as('pv_specialist'), PARTNER);
    expect(items).toHaveLength(2);
    expect(items.find((i) => i.id === first.id)?.effectiveTo).toBe('2027-03-01T00:00:00.000Z');
    expect(items.find((i) => i.id === second.id)?.effectiveTo).toBeUndefined();
    // Le DAMM reste Biomed ; seul pv_head signe ; la signature couvre le contenu exact.
    const pvHead = t.as('pv_head');
    const ch = await svc.termsChallenge(pvHead, PARTNER, { terms: terms() });
    await expect(
      svc.putTerms(pvHead, PARTNER, {
        terms: terms({ inboundSeriousDays: 9 }),
        esign: await sign(t, pvHead, ch.challengeId),
      }),
    ).rejects.toMatchObject({ code: 'HASH_MISMATCH' });
    await expect(
      svc.termsChallenge(t.as('pv_specialist'), PARTNER, { terms: terms() }),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('@REQ-M1-017 Scénario: échange entrant — retard calculé contre les délais de l’entente', async () => {
    const { t, svc } = bed();
    await putTerms(t, svc);
    const st = await caseWithSections(t);
    await t.core.transactions.run(t.as('pv_head'), async (tctx) => {
      await t.repo.updateCase(tctx, {
        ...(await t.cases.requireCase(st.case.id)),
        isSerious: true,
      });
    });
    const ex = await svc.createExchange(t.as('pv_specialist'), st.case.id, {
      partnerId: PARTNER,
      direction: 'inbound',
      method: 'e2b',
      partnerCaseNo: 'RUSAN-0001',
      partnerAwareAt: '2027-03-01T15:00:00.000Z',
      exchangedAt: '2027-03-05T15:00:00.000Z',
    });
    // Jours civils : connaissance le 1er mars, échéance fin du 3 mars (HE) ; reçu le 5 mars.
    expect(ex.dueAt).toBe('2027-03-04T04:59:59Z');
    expect(ex.lateDays).toBe(2);
    // Le jour 0 de Biomed reste celui de sa propre connaissance.
    expect((await t.cases.state(st.case.id)).case.day0At).toBe('2027-03-04T14:00:00.000Z');
  });

  it('@REQ-M1-017 Scénario: aucune PII vers le concédant hors Québec sans autorisation de transfert', async () => {
    const { t, svc } = bed();
    await putTerms(t, svc);
    const st = await caseWithSections(t);
    const body = { partnerId: PARTNER, direction: 'outbound', method: 'secure_email' };
    await expect(svc.createExchange(t.as('pv_specialist'), st.case.id, body)).rejects.toMatchObject(
      {
        code: 'TRANSFER_NOT_AUTHORIZED',
      },
    );
    expect((await svc.listExchanges(t.as('pv_specialist'), PARTNER)).items).toHaveLength(0);
    // Partenaire d'organisation inconnue : refus prudent.
    await expect(
      svc.createExchange(t.as('pv_specialist'), st.case.id, {
        ...body,
        partnerId: '019acb00-0000-7000-9000-0000000e8099',
      }),
    ).rejects.toMatchObject({ code: 'TRANSFER_NOT_AUTHORIZED' });
    // Autorisation (EFVP + entente écrite) puis envoi.
    await t.core.transferGuard.authorize(t.as('privacy_officer'), {
      organizationId: SEED_IDS.orgPartnerIndia,
      destinationCountry: 'IN',
      purpose: 'icsr_exchange',
      efvpDocumentId: DOC as UUID,
      agreementDocumentId: DOC as UUID,
    });
    const ok = await svc.createExchange(t.as('pv_specialist'), st.case.id, body);
    expect(ok).toMatchObject({ direction: 'outbound', method: 'secure_email' });
    expect((await svc.listExchanges(t.as('pv_specialist'), PARTNER)).items).toHaveLength(1);
    // Sans garde configurée, aucun envoi sortant.
    const noGuard = new PartnerService(t.platform, t.repo, t.cases, {
      store: new InMemoryPartnerStore(),
      directory: { organizationOf: async () => SEED_IDS.orgPartnerIndia },
    });
    await expect(
      noGuard.createExchange(t.as('pv_specialist'), st.case.id, body),
    ).rejects.toMatchObject({
      code: 'TRANSFER_NOT_AUTHORIZED',
    });
  });

  it('@REQ-M1-017 Scénario: réconciliation périodique, écarts sans PII, rapport signé', async () => {
    const { t, svc, reports } = bed(
      ['partner_case_no,case_number', 'RUSAN-0001,', 'RUSAN-0777,'].join('\n'),
    );
    await putTerms(t, svc);
    const st = await caseWithSections(t);
    const a = await svc.createExchange(t.as('pv_specialist'), st.case.id, {
      partnerId: PARTNER,
      direction: 'inbound',
      method: 'e2b',
      partnerCaseNo: 'RUSAN-0001',
      partnerAwareAt: '2027-03-04T10:00:00.000Z',
      exchangedAt: '2027-03-04T12:00:00.000Z',
    });
    await svc.createExchange(t.as('pv_specialist'), st.case.id, {
      partnerId: PARTNER,
      direction: 'inbound',
      method: 'e2b',
      partnerCaseNo: 'RUSAN-0002',
      partnerAwareAt: '2027-03-04T10:00:00.000Z',
      exchangedAt: '2027-03-04T12:00:00.000Z',
    });
    expect(a.lateDays).toBe(0);
    const ctx = t.as('pv_head');
    const rec = await svc.reconcile(ctx, PARTNER, {
      periodStart: '2027-03-01',
      periodEnd: '2027-03-31',
      partnerListFileId: DOC,
    });
    expect(rec).toMatchObject({ biomedCount: 2, partnerCount: 2, status: 'open' });
    expect(rec.discrepancies).toEqual(
      expect.arrayContaining([
        { partnerCaseNo: 'RUSAN-0777', issue: 'missing_at_biomed' },
        expect.objectContaining({ partnerCaseNo: 'RUSAN-0002', issue: 'missing_at_partner' }),
      ]),
    );
    expect(reports[0]).toContain('missing_at_biomed');
    expect(JSON.stringify(rec)).not.toContain('SYNTHCANARY');
    const ch = await svc.reconciliationChallenge(ctx, rec.id as UUID);
    const signed = await svc.signReconciliation(
      ctx,
      rec.id as UUID,
      await sign(t, ctx, ch.challengeId),
    );
    expect(signed.signed).toBe(true);
    expect((await svc.listReconciliations(ctx, PARTNER)).items[0]?.signed).toBe(true);
    await expect(
      svc.signReconciliation(ctx, rec.id as UUID, await sign(t, ctx, ch.challengeId)),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(parsePartnerList('partner_case_no;case_number\nA;B')).toEqual([
      { partnerCaseNo: 'A', caseNumber: 'B' },
    ]);
  });
});
