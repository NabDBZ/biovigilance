// API REST de M4 (Nest + Fastify, garde de M0, filtre d'erreurs) : codes HTTP et motifs métier
// des jalons D3 (409 M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY) et D4 (incident RSD, échéances), contrôle
// d'accès. Données synthétiques.
import type { UUID } from '@biovigil/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DOC, freezeConsignees, letters, newRecall, report } from './test-support/fixtures.js';
import { startM4TestApp, type M4TestApp } from './test-support/http.js';
import {
  SYNTH_FACILITY_LICENCE,
  SYNTH_PRESENTATION,
  SYNTH_SUBSTANCE,
  createM4TestBed,
} from './test-support/setup.js';

describe('API REST de M4', () => {
  const t = createM4TestBed('2027-03-10T19:05:00Z');
  let app: M4TestApp;
  let recallId: UUID;

  beforeAll(async () => {
    app = await startM4TestApp(t);
    ({ recallId } = await newRecall(t, 'I'));
  });
  afterAll(async () => {
    await app?.close();
  });

  it('401 sans session ; 403 sans la permission ; 201 pour une plainte', async () => {
    expect((await app.call('GET', `/api/v1/m4/recalls/${recallId}`, null)).status).toBe(401);
    const forbidden = await app.call('POST', '/api/v1/m4/rsd/incidents', ['regulatory_affairs'], {
      facilityLicenceId: SYNTH_FACILITY_LICENCE,
      knowledgeAt: '2027-03-10T19:00:00Z',
      description: 'x',
      lines: [{ substanceId: SYNTH_SUBSTANCE, qtyUnits: 1 }],
    });
    expect(forbidden.status).toBe(403);
    const created = await app.call('POST', '/api/v1/m4/complaints', ['qa'], {
      receivedAt: '2027-03-10T18:00:00Z',
      channel: 'email',
      reporterType: 'hcp',
      productPresentationId: SYNTH_PRESENTATION,
      category: 'packaging',
      description: 'Étiquette décollée (synthétique).',
      hasAdverseEvent: false,
    });
    expect(created.status).toBe(201);
    expect((created.json as { number: string }).number).toMatch(/^BIO-PQ-/);
  });

  it('@REQ-M4-002 D3 : lancement refusé en 409 M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY', async () => {
    await report(t, recallId, 'initial_24h', DOC.frm0356, '2027-03-10T21:00:00Z');
    await report(t, recallId, 'strategy_72h', DOC.strategy, '2027-03-10T21:10:00Z');
    await letters(t, recallId);
    await freezeConsignees(t, recallId).catch(() => undefined);
    const ch = await app.call(
      'POST',
      `/api/v1/m4/recalls/${recallId}/launch/challenge`,
      ['qa'],
      {},
    );
    expect(ch.status).toBe(200);
    const challenge = ch.json as { challengeId: UUID };
    const res = await app.call('POST', `/api/v1/m4/recalls/${recallId}/launch`, ['qa'], {
      esign: t.proof(t.as('qa'), challenge),
    });
    expect(res.status).toBe(409);
    expect(JSON.stringify(res.json)).toContain('M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY');
    const get = await app.call('GET', `/api/v1/m4/recalls/${recallId}`, ['read_only_auditor']);
    expect((get.json as { status: string }).status).toBe('hc_notified');
  });

  it('@REQ-M4-040 D4 : incident RSD créé par HTTP avec ses échéances ; knowledge_at futur refusé', async () => {
    const ok = await app.call('POST', '/api/v1/m4/rsd/incidents', ['qp_rsd'], {
      facilityLicenceId: SYNTH_FACILITY_LICENCE,
      knowledgeAt: '2027-03-10T21:00:00Z',
      description: 'Vol à la voûte (synthétique).',
      lines: [{ substanceId: SYNTH_SUBSTANCE, qtyUnits: 30, qtyBase: '300.000000' }],
    });
    expect(ok.status).toBe(201);
    const view = ok.json as { deadlines: { rule: string }[] };
    expect(view.deadlines.map((d) => d.rule)).toContain('M4_RSD_THEFT_POLICE_24H');
    const future = await app.call('POST', '/api/v1/m4/rsd/incidents', ['qp_rsd'], {
      facilityLicenceId: SYNTH_FACILITY_LICENCE,
      knowledgeAt: '2030-01-01T00:00:00Z',
      description: 'x',
      lines: [{ substanceId: SYNTH_SUBSTANCE, qtyUnits: 1 }],
    });
    expect(future.status).toBe(400);
    expect(JSON.stringify(future.json)).toContain('M4_KNOWLEDGE_AFTER_CREATION');
  });
});
