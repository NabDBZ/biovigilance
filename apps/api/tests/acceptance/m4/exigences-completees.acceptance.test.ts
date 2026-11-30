// Tests d'acceptation M4 — exigences complétées (lot M4-26). Titres identiques à
// `exigences-completees.feature`. Données 100 % synthétiques.
import type { BiovigilError, UUID } from '@biovigil/contracts';
import { homologationAuthorizationStatusChanged } from '@biovigil/contracts/m5';
import { describe, expect, it } from 'vitest';
import { RecordingSubmissionPort } from '../../../src/m4-recalls/common/submissions.js';
import {
  SYNTH_FACILITY_LICENCE,
  SYNTH_PRESENTATION,
  createM4TestBed,
} from '../../../src/m4-recalls/test-support/setup.js';

const DOC = '019acb00-0000-7000-9000-000000430099' as UUID;

describe('Fonctionnalité: Exigences complétées de M4', () => {
  it("@REQ-M4-026 Scénario: Une pénurie issue d'une cessation suit le régime de la cessation", async () => {
    const t = createM4TestBed('2027-02-10T16:00:00Z');
    const ra = t.as('regulatory_affairs');
    const body = {
      productPresentationId: SYNTH_PRESENTATION,
      decisionAt: '2027-02-10T15:00:00Z',
      discontinuationDate: '2027-08-31',
      reasonFr: 'Décision commerciale (synthétique).',
      reasonEn: 'Business decision (synthetic).',
    };
    const ch = await t.shortages.discontinuationChallenge(ra, body);
    const d = await t.shortages.decideDiscontinuation(ra, { ...body, esign: t.proof(ra, ch) });
    const err = (await t.shortages
      .confirm(ra, {
        productPresentationId: SYNTH_PRESENTATION,
        determinedAt: '2027-02-10T15:30:00Z',
        anticipatedStartDate: '2027-09-01',
      })
      .catch((e: unknown) => e)) as BiovigilError;
    expect(err.code).toBe('VALIDATION');
    expect(err.details).toMatchObject({
      reason: 'M4_SHORTAGE_IS_DISCONTINUATION',
      discontinuationId: d.id,
    });
  });

  it('@REQ-M4-034 Scénario: Avis du ministre consignés avec leurs effets, sans échéance', async () => {
    const t = createM4TestBed('2027-03-01T16:00:00Z');
    const ra = t.as('regulatory_affairs');
    const notice = {
      authority: 'MSSS_RAMQ' as const,
      basis: 'A-29.01_60.0.5' as const,
      receivedAt: '2027-03-01T15:00:00Z',
      dueAt: '2027-06-30T21:00:00Z',
    };
    const missing = (await t.shortages
      .authorityRequest(ra, notice)
      .catch((e: unknown) => e)) as BiovigilError;
    expect(missing.details).toMatchObject({ reason: 'M4_MISSING_FIELD', field: 'effects' });
    const r = await t.shortages.authorityRequest(ra, {
      ...notice,
      effects: 'Approvisionner tout pharmacien qui en fait la demande (synthétique).',
    });
    expect(r.deadlines).toEqual([]);
    expect(r.dueAt).toBe('2027-06-30T21:00:00.000Z');
    const audit = t.core.audit.all().at(-1)!;
    expect(audit.after).toMatchObject({ noticeEndsAt: r.dueAt });
    // Un avis n'appelle pas de réponse.
    const respond = (await t.shortages
      .respondToAuthority(ra, r.id as UUID, { documentVersionId: DOC })
      .catch((e: unknown) => e)) as BiovigilError;
    expect(respond.details).toMatchObject({ reason: 'M4_INVALID_TRANSITION' });
  });

  it('@REQ-M4-035 Scénario: Avis à la RAMQ et aux clients pour une pénurie', async () => {
    const submissions = new RecordingSubmissionPort();
    const t = createM4TestBed('2027-03-01T16:00:00Z', { submissions });
    const ra = t.as('regulatory_affairs');
    const s = await t.shortages.confirm(ra, {
      productPresentationId: SYNTH_PRESENTATION,
      identifiedAt: '2027-03-01T15:00:00Z',
      actualStartDate: '2027-03-01',
    });
    const body = { entityType: 'shortage', entityId: s.id, documentVersionId: DOC };
    const out = await t.notices.notify(ra, body);
    expect(out.taskIds).toHaveLength(2);
    expect(submissions.requests.at(-1)).toMatchObject({
      authority: 'RAMQ',
      channelHint: 'email',
      sourceRef: `m4:shortage:${s.id}:ramq_notice`,
    });
    const again = await t.notices.notify(ra, body);
    expect(again).toMatchObject({ replayed: true, taskIds: [] });
    // Permission du dossier : la qualité ne gère pas les pénuries.
    const denied = (await t.notices.notify(t.as('qp_rsd'), body).catch((e: unknown) => e)) as {
      code: string;
    };
    expect(denied.code).toBe('FORBIDDEN');
  });

  it('@REQ-M4-053 Scénario: Rapport final RSD à la fin de la licence', async () => {
    const t = createM4TestBed('2027-05-01T16:00:00Z');
    await t.core.transactions.run(t.as('regulatory_affairs'), (tctx) =>
      t.core.events.forModule('m5').publish(tctx, homologationAuthorizationStatusChanged, {
        authorizationId: SYNTH_FACILITY_LICENCE,
        from: 'active',
        to: 'expired',
        at: '2027-04-30T04:00:00Z',
      }),
    );
    await t.core.events.drain();
    const deadlines = await t.platform.deadlines.listForEntity({
      module: 'm4',
      type: 'rsd_count',
      id: SYNTH_FACILITY_LICENCE,
    });
    const d = deadlines.find((x) => x.rule === 'M4_RSD_FINAL_REPORT_3M');
    expect(d?.status).toBe('open');
    expect(d!.dueAt.slice(0, 7)).toBe('2027-07');
    const err = (await t.monthly
      .generate(t.as('qp_rsd'), '2027-04', {
        facilityLicenceId: SYNTH_FACILITY_LICENCE,
        isFinal: true,
      })
      .catch((e: unknown) => e)) as BiovigilError;
    expect(err.details).toMatchObject({ reason: 'M4_FINAL_REPORT_COUNT_REQUIRED' });
  });
});
