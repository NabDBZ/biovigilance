// M6-03 — profil de l'entreprise, contacts, dossiers, demandes de numéro de dossier (HTTP).
// REQ-M6-015, REQ-M6-016, REQ-M6-017 (I08). Données synthétiques.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startM6TestApp, type M6TestApp } from '../../src/m6-submissions/test-support/http.js';
import { createM6TestBed, type M6TestBed } from '../../src/m6-submissions/test-support/setup.js';

const RA = JSON.stringify({ id: randomUUID(), roles: ['regulatory_affairs'] });
const AUDITOR = JSON.stringify({ id: randomUUID(), roles: ['read_only_auditor'] });
const SPECIALIST = JSON.stringify({ id: randomUUID(), roles: ['pv_specialist'] });

describe('M6-03 — profil, contacts, dossiers', () => {
  let t: M6TestBed;
  let app: M6TestApp;
  beforeAll(async () => {
    t = createM6TestBed('2026-12-04T15:00:00Z', {
      options: { organizationId: '019acb00-0000-7000-9000-00000000b10e' },
    });
    app = await startM6TestApp(t);
  });
  afterAll(async () => app?.close());

  const call = (method: string, path: string, actor: string, body?: unknown) =>
    fetch(`${app.url}/api/v1/m6${path}`, {
      method,
      headers: {
        'x-test-actor': actor,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

  it('@REQ-M6-015 profil : numéro de compagnie REP et contacts ; masqués pour l’auditeur ; audit sans coordonnées', async () => {
    expect((await call('GET', '/company-profile', RA)).status).toBe(404);
    const put = await call('PUT', '/company-profile', RA, {
      hcCompanyId: '123456',
      reason: 'Numéro reçu par le modèle CO',
    });
    expect(put.status).toBe(200);
    const created = await call('POST', '/company-profile/contacts', RA, {
      role: 'regulatory_primary',
      authority: 'HC_MHPD',
      fullName: 'Contact Synthétique',
      email: 'contact.synth@example.test',
      validFrom: '2026-12-01T05:00:00.000Z',
      reason: 'Nouveau contact',
    });
    expect(created.status).toBe(201);
    const contact = (await created.json()) as { id: string; masked: boolean };
    expect(contact.masked).toBe(false);

    const asAuditor = (await (await call('GET', '/company-profile', AUDITOR)).json()) as {
      hcCompanyId: string;
      contacts: { fullName: string; masked: boolean }[];
    };
    expect(asAuditor.hcCompanyId).toBe('123456');
    expect(asAuditor.contacts[0]).toMatchObject({ fullName: '•••', masked: true });

    expect(
      (
        await call('PATCH', `/company-profile/contacts/${contact.id}`, SPECIALIST, {
          phone: '555-0100',
          reason: 'x',
        })
      ).status,
    ).toBe(403);
    const del = await call('DELETE', `/company-profile/contacts/${contact.id}`, RA, {
      reason: 'Départ',
    });
    expect(del.status).toBe(204);
    const after = (await (await call('GET', '/company-profile', RA)).json()) as {
      contacts: unknown[];
    };
    expect(after.contacts).toHaveLength(0);
    const entries = t.core.audit.all().filter((e) => e.entityId === contact.id);
    expect(entries.map((e) => e.action)).toEqual(['create', 'soft_delete']);
    expect(
      JSON.stringify(entries, (_k, v: unknown) => (typeof v === 'bigint' ? String(v) : v)),
    ).not.toContain('contact.synth@example.test');
    expect(t.core.events.published().map((e) => e.name)).toContain('submission.contact.changed');
  });

  it('@REQ-M6-017 dossier : format I08 contrôlé, doublon refusé, conversion non-eCTD → eCTD', async () => {
    const bad = await call('POST', '/dossiers', RA, {
      dossierCode: 'x123',
      format: 'non_ectd',
      kind: 'human_drug',
      reason: 'r',
    });
    expect(bad.status).toBe(400);
    const p = await call('POST', '/dossiers', RA, {
      dossierCode: 'p123456',
      format: 'non_ectd',
      kind: 'human_drug',
      reason: 'Numéro reçu',
    });
    expect(p.status).toBe(201);
    const pd = (await p.json()) as { id: string };
    const dup = await call('POST', '/dossiers', RA, {
      dossierCode: 'p123456',
      format: 'non_ectd',
      kind: 'human_drug',
      reason: 'r',
    });
    expect(dup.status).toBe(409);
    const e = await call('POST', '/dossiers', RA, {
      dossierCode: 'e123456',
      format: 'ectd',
      kind: 'human_drug',
      convertedFromId: pd.id,
      reason: 'Conversion eCTD',
    });
    expect(e.status).toBe(201);
    const list = (await (await call('GET', '/dossiers', AUDITOR)).json()) as { items: unknown[] };
    expect(list.items).toHaveLength(2);
  });

  it('@REQ-M6-016 demande de numéro : refusée à plus de 8 semaines ; tâche et échéance M6_DOSSIER_ID_WINDOW ; attribution', async () => {
    const early = await call('POST', '/dossier-id-requests', RA, {
      plannedFilingDate: '2027-02-15',
    });
    expect(early.status).toBe(400);
    expect(
      ((await early.json()) as { error: { details: { reason: string } } }).error.details.reason,
    ).toBe('DOSSIER_ID_REQUEST_TOO_EARLY');
    const ok = await call('POST', '/dossier-id-requests', RA, { plannedFilingDate: '2027-01-20' });
    expect(ok.status).toBe(201);
    const body = (await ok.json()) as {
      request: { id: string; status: string };
      deadlineId: string;
      taskId: string;
    };
    expect(body.request.status).toBe('draft');
    const entity = {
      module: 'm6' as const,
      type: 'dossier_id_request',
      id: body.request.id as never,
    };
    const [deadline] = await t.biz.deadlines.listForEntity(entity);
    if (!deadline) throw new Error('échéance absente');
    expect(deadline.id).toBe(body.deadlineId);
    // `offset_before` : échéance à J-10 du dépôt prévu (fin de journée HE).
    expect(deadline.rule).toBe('M6_DOSSIER_ID_WINDOW');
    expect(deadline.dueAt.slice(0, 10) <= '2027-01-11').toBe(true);
    const d = (await (
      await call('POST', '/dossiers', RA, {
        dossierCode: 'p765432',
        format: 'non_ectd',
        kind: 'human_drug',
        reason: 'Numéro reçu de Santé Canada',
      })
    ).json()) as { id: string };
    const assigned = await call('POST', `/dossier-id-requests/${body.request.id}/assign`, RA, {
      dossierId: d.id,
      reason: 'Réponse de Santé Canada',
    });
    expect(assigned.status).toBe(200);
    expect(((await assigned.json()) as { status: string }).status).toBe('assigned');
    expect((await t.biz.deadlines.listForEntity(entity))[0]?.status).toBe('met');
  });
});
