// Demandes de Santé Canada (M2-09) : ordre de la loi de Vanessa (escalade), échéance confirmée
// plus proche, lien vers un RSA final, RSSP créé pour la demande, HTTP. Données synthétiques.
import { isBiovigilError, type UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { draftingReport, finalizeReport } from '../test-support/flow.js';
import { startM2TestApp } from '../test-support/http.js';
import { createM2TestBed, SYNTH } from '../test-support/setup.js';

const base = {
  legalBasis: 'LAD 21.1',
  letterAttachmentId: SYNTH.evidence,
  letterDate: '2027-06-30',
  receivedAt: '2027-07-01T14:00:00.000Z',
  scope: 'SYNTH',
};

describe('M2-09 demandes de Santé Canada', () => {
  it('REQ-M2-031 : ordre de la loi de Vanessa : règle propre et escalade dès la réception', async () => {
    const t = createM2TestBed('2027-07-01T15:00:00Z');
    const r = await t.hcRequests.create(t.as('pv_head'), {
      ...base,
      type: 'vanessa_21_1_information',
      dueAt: '2027-08-01T03:59:59.000Z',
    });
    const [dl] = await t.platform.deadlines.listForEntity({
      module: 'm2',
      type: 'm2_hc_request',
      id: r.id as UUID,
    });
    expect(dl?.rule).toBe('M2_HC_VANESSA_ORDER_DUE');
    const q = await t.biz.tasks.myQueue(t.as('pv_head'), { includeRoleQueues: true });
    expect(q.items.map((x) => x.type)).toContain('m2.hc_request.escalation');
  });

  it('échéance confirmée plus proche : planifiée en plus et retenue', async () => {
    const t = createM2TestBed('2027-07-01T15:00:00Z');
    const r = await t.hcRequests.create(t.as('pv_head'), {
      ...base,
      type: 'asr_request',
      legalBasis: 'C.01.018(5)',
    });
    const p = await t.hcRequests.patch(t.as('pv_head'), r.id as UUID, {
      dueAt: '2027-07-15T21:00:00.000Z',
    });
    expect(p.dueIsProvisional).toBe(false);
    expect(p.status).toBe('due_date_set');
    expect(p.deadlineId).not.toBe(r.deadlineId);
    const all = await t.platform.deadlines.listForEntity({
      module: 'm2',
      type: 'm2_hc_request',
      id: r.id as UUID,
    });
    expect(all).toHaveLength(2);
  });

  it('lie un RSA final (soumission en attente) ; RSSP réservé aux demandes irsr', async () => {
    const t = createM2TestBed();
    const id = await draftingReport(t);
    await finalizeReport(t, id);
    const r = await t.hcRequests.create(t.as('regulatory_affairs'), {
      ...base,
      type: 'asr_request',
      legalBasis: 'C.01.018(5)',
      receivedAt: '2027-06-15T14:00:00.000Z',
      substanceId: SYNTH.methylphenidate,
    });
    const linked = await t.hcRequests.linkReport(t.as('regulatory_affairs'), r.id as UUID, {
      reportId: id,
    });
    expect(linked.status).toBe('in_progress');
    expect((await t.store.get('report', id))?.status).toBe('submission_pending');
    const err = await t.hcRequests
      .createIrsr(t.as('pv_specialist'), {
        type: 'irsr',
        hcRequestId: r.id,
        substanceId: SYNTH.methylphenidate,
        presentationIds: [SYNTH.din99999901],
        periodStart: '2026-01-01',
        periodEnd: '2026-12-31',
        format: 'non_standard',
      })
      .catch((e: unknown) => e);
    expect(isBiovigilError(err) && err.i18nKey).toBe('m2.errors.hc_request_not_irsr');
  });

  it('HTTP : enregistre un RSSP sur demande et le liste', async () => {
    const t = createM2TestBed('2027-04-01T15:00:00Z');
    const app = await startM2TestApp(t);
    try {
      const c = await app.call(
        'POST',
        '/api/v1/m2/hc-requests',
        { roles: ['pv_specialist'] },
        {
          ...base,
          type: 'irsr_request',
          legalBasis: 'C.01.019',
          receivedAt: '2027-04-01T14:00:00.000Z',
          dueAt: '2027-05-15T21:00:00.000Z',
          substanceId: SYNTH.tapentadol,
        },
      );
      expect(c.status).toBe(201);
      expect(c.body['shortNoticeWarning']).toBe(false);
      const rep = await app.call(
        'POST',
        '/api/v1/m2/reports',
        { roles: ['pv_specialist'] },
        {
          type: 'irsr',
          hcRequestId: c.body['id'],
          substanceId: SYNTH.tapentadol,
          presentationIds: [SYNTH.din99999902],
          periodStart: '2026-01-01',
          periodEnd: '2026-12-31',
          format: 'non_standard',
        },
      );
      expect(rep.status).toBe(201);
      expect(String(rep.body['number'])).toMatch(/^BIO-IRSR-2027-/);
      const list = await app.call('GET', '/api/v1/m2/hc-requests?type=irsr_request', {
        roles: ['qp_rsd'],
      });
      expect((list.body['items'] as { status: string }[])[0]?.status).toBe('in_progress');
    } finally {
      await app.close();
    }
  });
});
