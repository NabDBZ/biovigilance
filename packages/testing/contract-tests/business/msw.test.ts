/**
 * Gestionnaires MSW des routes métier de M0 : validation des entrées, contrôle d'accès de la
 * route, erreurs normalisées, sorties conformes aux schémas de réponse du catalogue.
 */
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  errorResponseSchema,
  m0Api,
  type JsonValue,
  type RequestContext,
  type UUID,
} from '@biovigil/contracts';
import { createInMemoryCore, type InMemoryCore } from '../../src/core/create-core.js';
import {
  BUSINESS_EXTRA_OPERATIONS,
  BUSINESS_ROUTE_TAGS,
  businessRoutes,
  createBusinessHandlers,
  createInMemoryBusiness,
  m0Ref,
  nonceFromReauthUrl,
  type InMemoryBusiness,
} from '../../src/business.js';
import { CONTRACT_DEADLINE_RULES } from './index.js';

const BASE = 'http://biovigil.example.test/api/v1/m0';
const ALICE = '0190a000-0000-7000-8000-00000000b001' as UUID;
const BOB = '0190a000-0000-7000-8000-00000000b002' as UUID;
const CAROL = '0190a000-0000-7000-8000-00000000b003' as UUID;

let core: InMemoryCore;
let svc: InMemoryBusiness;
let current: RequestContext;
const server = setupServer();

const as = (id: UUID, roles: string[] = ['pv_head']) => core.context({ actor: { id, roles } });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
beforeEach(() => {
  core = createInMemoryCore();
  core.clock.set('2027-06-09T14:00:00Z');
  svc = createInMemoryBusiness({ core, rules: CONTRACT_DEADLINE_RULES });
  current = as(ALICE, ['regulatory_affairs']);
  server.resetHandlers(
    ...createBusinessHandlers(svc, {
      context: () => current,
      holidays: [
        {
          id: '0190a000-0000-7000-8000-0000000000f1' as UUID,
          calendar: 'QC',
          date: '2027-06-24',
          nameFr: 'Jour férié synthétique',
          nameEn: 'Synthetic holiday',
          sourceUrl: 'https://example.test/holidays',
        },
      ],
    }),
  );
});

async function call(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  return {
    status: res.status,
    json: text ? (JSON.parse(text) as Record<string, unknown>) : undefined,
  };
}

async function upload(name: string): Promise<UUID> {
  const form = new FormData();
  form.set('file', new Blob([`%PDF-1.4 ${name}`], { type: 'application/pdf' }), name);
  const res = await fetch(`${BASE}/files`, { method: 'POST', body: form });
  expect(res.status).toBe(201);
  return ((await res.json()) as { fileId: UUID }).fileId;
}

async function signVersion(vid: UUID, user: UUID, roles: string[], meaning: string) {
  current = as(user, roles);
  const ch = await call('POST', '/esign/challenges', {
    target: { kind: 'document_version', documentVersionId: vid },
    meaning,
  });
  expect(ch.status).toBe(201);
  const challenge = ch.json as { challengeId: string; reauthUrl: string };
  const idToken = svc.oidc.issueIdToken({
    sub: user,
    nonce: nonceFromReauthUrl(challenge.reauthUrl),
  });
  const signed = await call('POST', '/esign/signatures', {
    challengeId: challenge.challengeId,
    idToken,
  });
  expect(signed.status).toBe(201);
  return signed.json as { id: UUID };
}

describe('gestionnaires MSW (routes métier M0)', () => {
  it('couvrent toutes les routes des étiquettes métier (+ fichiers, gels), chacune implémentée', () => {
    const routes = businessRoutes();
    expect(routes.length).toBeGreaterThan(55);
    expect(new Set(routes.map((r) => r.tags?.[0]))).toEqual(
      new Set([...BUSINESS_ROUTE_TAGS, 'files', 'retention']),
    );
    for (const op of BUSINESS_EXTRA_OPERATIONS) {
      expect(routes.map((r) => r.operationId)).toContain(op);
    }
    expect(createBusinessHandlers(svc)).toHaveLength(routes.length);
  });

  it('documents : création, consultation, contenu, liste, erreurs normalisées', async () => {
    const created = await call('POST', '/documents', {
      type: 'sop',
      title: 'PNF synthétique',
      module: 'm0',
      language: 'fr',
      classificationCode: 'TEST',
      links: [{ entity: { module: 'm1', type: 'icsr_case', id: BOB }, role: 'subject' }],
      source: { kind: 'blank' },
    });
    expect(created.status).toBe(201);
    const doc = m0Api.M0_ROUTES.find(
      (r) => r.operationId === 'createDocument',
    )?.responses[0]?.schema?.parse(created.json) as { id: string; currentVersion: { id: string } };
    expect((await call('GET', `/documents/${doc.id}`)).status).toBe(200);
    const vid = doc.currentVersion.id;
    expect(
      (
        await call('PUT', `/document-versions/${vid}/content`, {
          tiptapJson: { type: 'doc', content: [] },
          revision: 0,
        })
      ).json,
    ).toEqual({ revision: 1 });
    const conflict = await call(
      'PUT',
      `/document-versions/${vid}/content`,
      { tiptapJson: {}, revision: 0 },
      { 'x-correlation-id': 'corr-1' },
    );
    expect(conflict.status).toBe(409);
    expect(errorResponseSchema.parse(conflict.json).error).toMatchObject({
      code: 'CONFLICT',
      correlationId: 'corr-1',
    });
    const list = await call(
      'GET',
      `/documents?entityModule=m1&entityType=icsr_case&entityId=${BOB}&type=sop`,
    );
    expect((list.json?.items as unknown[]).length).toBe(1);
    expect(((await call('GET', '/documents?status=signed')).json?.items as unknown[]).length).toBe(
      0,
    );
    const bad = await call('POST', '/documents', { type: 'nope' });
    expect(bad.status).toBe(400);
    expect(errorResponseSchema.parse(bad.json).error.code).toBe('VALIDATION');
    expect((await call('GET', '/documents/pas-un-uuid')).status).toBe(400);
    const malformed = await fetch(`${BASE}/documents`, {
      method: 'POST',
      body: '{',
      headers: { 'content-type': 'application/json' },
    });
    expect(malformed.status).toBe(400);
    // Audit et événements passent par le cœur.
    expect((await core.audit.verifyChain()).ok).toBe(true);
    expect(core.events.published('core.document.created')).toHaveLength(1);
  });

  it('cycle complet : revue, signatures (défi + jeton), export, paquet, commentaires, gel', async () => {
    const author = current;
    const d = await svc.documents.create(author, {
      type: 'report',
      title: 'Rapport',
      module: 'm2',
      language: 'en',
      classificationCode: 'TEST',
      source: { kind: 'generated', tiptapJson: { type: 'doc', content: [{ type: 'paragraph' }] } },
    });
    const vid = d.currentVersion.id;
    const comment = await call('POST', `/document-versions/${vid}/comments`, {
      body: 'Préciser la période.',
    });
    expect(comment.status).toBe(201);
    const cid = (comment.json as { id: string }).id;
    expect(
      (
        await call('PATCH', `/document-versions/${vid}/comments/${cid}`, {
          body: 'Préciser la période.',
          resolved: true,
        })
      ).json,
    ).toMatchObject({ resolvedBy: ALICE });
    expect(
      ((await call('GET', `/document-versions/${vid}/comments`)).json as unknown as unknown[])
        .length,
    ).toBe(1);
    expect(
      (await call('PATCH', `/document-versions/${vid}/comments/${BOB}`, { body: 'x' })).status,
    ).toBe(404);
    expect((await call('POST', `/document-versions/${vid}/submit-for-review`)).status).toBe(200);
    const reviewed = await signVersion(vid, BOB, ['pv_head'], 'reviewed');
    expect((await call('GET', `/esign/signatures/${reviewed.id}/verify`)).json).toMatchObject({
      valid: true,
      hashMatches: true,
      auditChainOk: true,
    });
    await signVersion(vid, CAROL, ['qa'], 'approved');
    current = author;
    const doc = (await call('GET', `/documents/${d.id}`)).json as {
      currentVersion: { status: string; renditions: unknown[] };
    };
    expect(doc.currentVersion.status).toBe('signed');
    expect(doc.currentVersion.renditions).toHaveLength(1);
    expect(
      (await call('POST', `/document-versions/${vid}/comments`, { body: 'Trop tard' })).status,
    ).toBe(423);
    const pdf = await call('POST', `/document-versions/${vid}/exports`, { format: 'pdfa' });
    expect(pdf.status).toBe(200);
    expect(Object.keys(pdf.json ?? {}).sort()).toEqual(['fileId', 'sha256']);
    const url = await call('GET', `/files/${(pdf.json as { fileId: string }).fileId}/download-url`);
    expect(url.json).toMatchObject({ url: expect.any(String) as string });
    expect(
      (await call('POST', `/document-versions/${vid}/exports`, { format: 'docx', language: 'fr' }))
        .status,
    ).toBe(200);
    const pkg = await call('POST', '/packages', {
      name: 'paquet',
      items: [{ versionId: vid, format: 'pdfa' }],
    });
    expect(pkg.status).toBe(201);
    const v2 = await call('POST', `/documents/${d.id}/versions`, {
      kind: 'major',
      changeReason: 'Mise à jour',
    });
    expect(v2.status).toBe(201);
    const v2id = (v2.json as { id: string }).id;
    expect((v2.json as { version: string }).version).toBe('2.0');
    expect((await call('GET', `/document-versions/compare?from=${vid}&to=${v2id}`)).status).toBe(
      200,
    );
    expect((await call('POST', `/document-versions/${v2id}/submit-for-review`)).status).toBe(200);
    expect(
      (await call('POST', `/document-versions/${v2id}/reject`, { reason: 'Incomplet' })).json,
    ).toMatchObject({ status: 'draft' });
    const link = { entity: { module: 'm2', type: 'asr', id: BOB }, role: 'reference' };
    expect((await call('POST', `/documents/${d.id}/links`, link)).status).toBe(204);
    expect(
      (
        await call('DELETE', `/documents/${d.id}/links`, {
          entity: link.entity,
          reason: 'Erreur',
        })
      ).status,
    ).toBe(204);
    // Compte de service seulement.
    expect(
      (
        await call('POST', `/document-versions/${vid}/mark-submitted`, {
          submissionId: BOB,
          signatureId: BOB,
        })
      ).status,
    ).toBe(403);
    current = as(CAROL, ['qa']);
    expect(
      (
        await call('POST', `/document-versions/${vid}/retire`, {
          reason: 'Retrait',
          signatureId: BOB,
        })
      ).status,
    ).toBe(400);
    const hold = await call('POST', '/legal-holds', {
      scope: { documentIds: [d.id] },
      reason: 'Litige synthétique',
    });
    expect(hold.status).toBe(201);
    const holdId = (hold.json as { id: string }).id;
    expect((await call('GET', `/documents/${d.id}`)).json).toMatchObject({ legalHold: true });
    expect(
      (await call('POST', `/legal-holds/${holdId}/release`, { reason: 'Litige clos' })).json,
    ).toMatchObject({ releasedBy: CAROL });
  });

  it('gabarits et champs fusionnés', async () => {
    current = as(ALICE, ['qa']);
    const tpl = await call('POST', '/templates', {
      type: 'template',
      title: 'Gabarit',
      module: 'm0',
      language: 'fr',
      classificationCode: 'TPL',
      source: { kind: 'blank' },
    });
    expect(tpl.status).toBe(201);
    const notTpl = await call('POST', '/templates', {
      type: 'sop',
      title: 'X',
      module: 'm0',
      language: 'fr',
      classificationCode: 'TPL',
      source: { kind: 'blank' },
    });
    expect(notTpl.status).toBe(400);
    expect(((await call('GET', '/templates')).json as unknown as unknown[]).length).toBe(1);
    expect((await call('GET', '/merge-fields?namespace=product')).json).toEqual([]);
  });

  it('fichiers et imports', async () => {
    const f1 = await upload('archive-1.pdf');
    const f2 = await upload('archive-2.pdf');
    const batch = await call('POST', '/imports', { sourceDescription: 'Archives' });
    expect(batch.status).toBe(201);
    const batchId = (batch.json as { batchId: string }).batchId;
    const files = await call('POST', `/imports/${batchId}/files`, { fileIds: [f1] });
    const itemId = (files.json as { itemIds: string[] }).itemIds[0] as string;
    expect((await call('GET', `/import-items/${itemId}`)).json).toMatchObject({
      status: 'needs_review',
      fileId: f1,
      originalFilename: 'archive-1.pdf',
    });
    expect(
      (await call('POST', `/import-items/${itemId}/exclude`, { reason: 'Doublon' })).status,
    ).toBe(204);
    expect((await call('POST', `/imports/${batchId}/close`)).status).toBe(200);
    const b2 = (await call('POST', '/imports', { sourceDescription: 'Lot 2' })).json as {
      batchId: string;
    };
    const i2 = (
      (await call('POST', `/imports/${b2.batchId}/files`, { fileIds: [f2] })).json as {
        itemIds: string[];
      }
    ).itemIds[0];
    const confirmed = await call('POST', `/import-items/${i2}/confirm`, {
      type: 'legacy',
      title: 'Ancien',
      language: 'fr',
      classificationCode: 'LEGACY',
      links: [],
      originalStatus: 'signed',
      confidentiality: 'internal',
    });
    expect(confirmed.status).toBe(200);
    expect((await call('POST', `/imports/${b2.batchId}/files`, { fileIds: [BOB] })).status).toBe(
      404,
    );
  });

  it('recherche et recherches sauvegardées', async () => {
    await svc.search.index(current, {
      source: { module: 'm0', type: 'document', id: BOB },
      title: 'PNF',
      body: 'Pharmacovigilance synthétique',
      language: 'fr',
      dins: ['99000001'],
      confidentiality: 'internal',
      requiredPermission: 'core.document.read',
      urlPath: '/documents/x',
    });
    const r = await call('GET', '/search?q=pharmacovigilance&dins=99000001&limit=10');
    expect((r.json?.items as unknown[]).length).toBe(1);
    const saved = await call('POST', '/saved-searches', {
      name: 'PV',
      query: { q: 'pv' },
      shared: false,
    });
    const sid = (saved.json as { id: string }).id;
    expect(((await call('GET', '/saved-searches')).json as unknown as unknown[]).length).toBe(1);
    expect((await call('DELETE', `/saved-searches/${sid}`)).status).toBe(204);
    expect((await call('DELETE', `/saved-searches/${sid}`)).status).toBe(404);
  });

  it('échéances : aperçu, liste, consultation, dérogation signée, règles, jours fériés', async () => {
    const preview = await call('POST', '/deadline-rules/preview', {
      rule: 'M1_CONTRACT_TEST_15D',
      day0: '2027-06-09',
    });
    expect(preview.json).toMatchObject({ dueAt: '2027-06-25T03:59:59Z' });
    expect(
      (await call('POST', '/deadline-rules/preview', { rule: 'M1_NOPE', day0: '2027-06-09' }))
        .status,
    ).toBe(400);
    const dl = await core.transaction(current, (tctx) =>
      svc.deadlines.forModule('m1').schedule(tctx, {
        rule: 'M1_CONTRACT_TEST_15D',
        entity: { module: 'm1', type: 'icsr_case', id: BOB },
        day0: '2027-06-09',
      }),
    );
    expect(
      ((await call('GET', '/deadlines?status=open&limit=5')).json?.items as unknown[]).length,
    ).toBe(1);
    expect((await call('GET', `/deadlines/${dl.id}`)).json).toMatchObject({ id: dl.id });
    current = as(CAROL, ['qa']);
    const c = await svc.esign.createChallenge(current, {
      target: {
        kind: 'entity_snapshot',
        entity: m0Ref('deadline', dl.id),
        snapshot: { ...dl } as unknown as JsonValue,
      },
      meaning: 'approved',
    });
    const sig = await svc.esign.sign(current, {
      challengeId: c.challengeId,
      idToken: svc.oidc.issueIdToken({ sub: CAROL, nonce: nonceFromReauthUrl(c.reauthUrl) }),
    });
    expect(
      (
        await call('POST', `/deadlines/${dl.id}/waive`, {
          justification: 'Justifiée',
          signatureId: BOB,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call('POST', `/deadlines/${dl.id}/waive`, {
          justification: 'Justifiée',
          signatureId: sig.id,
        })
      ).json,
    ).toMatchObject({ status: 'waived' });
    expect(((await call('GET', '/deadline-rules')).json as unknown as unknown[]).length).toBe(2);
    expect(
      ((await call('GET', '/holidays?calendar=QC&year=2027')).json as unknown as unknown[]).length,
    ).toBe(1);
    expect(((await call('GET', '/holidays?calendar=ON')).json as unknown as unknown[]).length).toBe(
      0,
    );
    expect(
      (
        await call('POST', '/holidays', {
          calendar: 'QC',
          date: '2028-06-24',
          nameFr: 'F',
          nameEn: 'H',
          sourceUrl: 'https://example.test/h',
        })
      ).status,
    ).toBe(202);
  });

  it('tâches et notifications', async () => {
    current = as(ALICE, ['pv_specialist']);
    const t = await svc.tasks.create(current, {
      type: 'm1.case.triage',
      entity: { module: 'm1', type: 'icsr_case', id: BOB },
      assigneeRole: 'pv_specialist',
      dueAt: '2027-06-01T00:00:00Z',
    });
    expect(
      (
        (await call('GET', '/tasks/my?includeRoleQueues=true&status=open&module=m1')).json
          ?.items as unknown[]
      ).length,
    ).toBe(1);
    expect(((await call('GET', '/tasks/overdue')).json?.items as unknown[]).length).toBe(1);
    expect((await call('GET', `/tasks/${t.id}`)).status).toBe(200);
    expect((await call('POST', `/tasks/${t.id}/claim`, {})).json).toMatchObject({
      status: 'in_progress',
    });
    expect((await call('POST', `/tasks/${t.id}/block`, { reason: 'Attente' })).json).toMatchObject({
      status: 'blocked',
    });
    expect((await call('POST', `/tasks/${t.id}/assign`, { to: { userId: BOB } })).status).toBe(403);
    current = as(CAROL, ['pv_head']);
    expect(
      (await call('POST', `/tasks/${t.id}/assign`, { to: { userId: BOB } })).json,
    ).toMatchObject({ assigneeUserId: BOB });
    expect((await call('POST', `/tasks/${t.id}/complete`, { outcome: 'ok' })).status).toBe(403);
    expect((await call('POST', `/tasks/${t.id}/cancel`, { reason: 'Doublon' })).json).toMatchObject(
      { status: 'cancelled' },
    );
    current = as(ALICE, ['pv_specialist']);
    svc.notifications.registerTemplate({
      code: 'core.test',
      module: 'm0',
      channels: ['in_app', 'email'],
      params: { n: 'count' },
      subjectKey: 's',
      bodyKey: 'b',
    });
    await svc.notifications.notify(current, {
      template: 'core.test',
      to: [{ userId: ALICE }],
      params: { n: { kind: 'count', value: 2 } },
    });
    const inbox = await call('GET', '/notifications?limit=10');
    const ids = (inbox.json?.items as { id: string }[]).map((i) => i.id);
    expect(ids).toHaveLength(1);
    expect((await call('POST', '/notifications/read', { ids })).status).toBe(204);
    expect((await call('GET', '/notification-preferences')).json).toEqual({
      items: [{ templateCode: 'core.test', emailEnabled: true, digest: 'immediate' }],
    });
    expect(
      (
        await call('PUT', '/notification-preferences', {
          items: [{ templateCode: 'core.test', emailEnabled: false, digest: 'daily' }],
        })
      ).json,
    ).toMatchObject({ items: [{ emailEnabled: false }] });
    expect(
      (
        await call('PUT', '/notification-preferences', {
          items: [{ templateCode: 'core.nope', emailEnabled: false, digest: 'daily' }],
        })
      ).status,
    ).toBe(400);
  });

  it('accès refusé selon la permission de la route ; erreur inattendue → 500 sans détail', async () => {
    current = core.context({ actor: { id: ALICE, roles: [], permissions: [] } });
    expect((await call('GET', '/deadline-rules')).status).toBe(403);
    current = as(ALICE);
    const broken = createBusinessHandlers(
      {
        ...svc,
        deadlines: {
          listRules: () => {
            throw new Error('boom');
          },
        } as never,
      },
      { context: () => current, baseUrl: 'http://broken.example.test' },
    );
    server.use(...broken);
    const res = await fetch('http://broken.example.test/api/v1/m0/deadline-rules');
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain('boom');
  });
});
