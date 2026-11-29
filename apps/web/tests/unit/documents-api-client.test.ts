import {
  createBusinessHandlers,
  createInMemoryBusiness,
  createInMemoryCore,
} from '@biovigil/testing';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// Client typé de l'API documentaire (lot M0-35) contre les gestionnaires MSW de @biovigil/testing.
const BASE = 'http://api.exemple.test';
vi.stubEnv('NEXT_PUBLIC_API_BASE_URL', `${BASE}/`);

const { ApiError, apiBaseUrl, documentsApi } = await import(
  '../../app/[locale]/(core)/documents/_lib/api-client'
);

const core = createInMemoryCore();
const biz = createInMemoryBusiness({ core });
const author = core.context({ actor: { roles: ['pv_specialist'] } });
const server = setupServer(
  // Contenu d'une version (route provisoire, hors catalogue).
  http.get(`${BASE}/api/v1/m0/document-versions/:id/content`, ({ params }) =>
    HttpResponse.json({
      tiptapJson: biz.documents.versionContent(params.id as never),
      revision: biz.documents.versionRevision(params.id as never),
    }),
  ),
  ...createBusinessHandlers(biz, { baseUrl: BASE, context: () => author }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('client de l’API documentaire', () => {
  it('URL de base configurable (NEXT_PUBLIC_API_BASE_URL, sans barre finale)', () => {
    expect(apiBaseUrl()).toBe(BASE);
  });

  it('création, liste filtrée, contenu, enregistrement puis CONFLICT sur révision périmée', async () => {
    const doc = await documentsApi.createDocument({
      type: 'sop',
      title: 'Procédure synthétique (client)',
      module: 'm0',
      language: 'fr',
      classificationCode: 'CORE-SOP',
      source: { kind: 'blank' },
    });
    expect(doc.currentVersion.status).toBe('draft');

    const page = await documentsApi.listDocuments({ types: ['sop'], status: ['draft'] });
    expect(page.items.map((d) => d.id)).toContain(doc.id);
    expect((await documentsApi.listDocuments({ types: ['policy'] })).items).toHaveLength(0);

    const content = await documentsApi.getVersionContent(doc.currentVersion.id);
    expect(content.revision).toBe(0);
    const saved = await documentsApi.updateVersionContent(
      doc.currentVersion.id,
      { type: 'doc', content: [] },
      content.revision,
    );
    expect(saved.revision).toBe(1);
    const stale = documentsApi.updateVersionContent(
      doc.currentVersion.id,
      { type: 'doc', content: [] },
      0,
    );
    await expect(stale).rejects.toBeInstanceOf(ApiError);
    await expect(stale).rejects.toMatchObject({ code: 'CONFLICT', status: 409 });

    const inReview = await documentsApi.submitForReview(doc.currentVersion.id);
    expect(inReview.status).toBe('in_review');
    expect(inReview.hashSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('entrée invalide refusée avant l’envoi (schéma du contrat)', async () => {
    await expect(
      documentsApi.createDocument({
        type: 'sop',
        title: '',
        module: 'm0',
        language: 'fr',
        classificationCode: 'X',
        source: { kind: 'blank' },
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('réponse non conforme au contrat : erreur CONTRACT', async () => {
    server.use(http.get(`${BASE}/api/v1/m0/templates`, () => HttpResponse.json([{ bad: true }])));
    await expect(documentsApi.listTemplates()).rejects.toMatchObject({ code: 'CONTRACT' });
  });

  it('service injoignable : erreur NETWORK', async () => {
    server.use(http.get(`${BASE}/api/v1/m0/templates`, () => HttpResponse.error()));
    await expect(documentsApi.listTemplates()).rejects.toMatchObject({ code: 'NETWORK' });
  });

  it('document inconnu : NOT_FOUND', async () => {
    await expect(
      documentsApi.getDocument('0190a000-0000-7000-8000-0000000fffff'),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
  });
});
