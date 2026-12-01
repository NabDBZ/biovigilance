/**
 * Lot M0-40 : index de recherche sur PostgreSQL (FR/EN, `unaccent`, ACL, facettes) et suite de
 * contrat `SearchService` de `@biovigil/testing`. Données synthétiques seulement.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AuthzService, RequestContext, UUID } from '@biovigil/contracts';
import { searchServiceContract } from '@biovigil/testing/contract-tests/business';
import {
  PrismaSearchService,
  Reindexer,
  accessLevel,
  decodeOffset,
  encodeOffset,
  entitySearchInput,
  importItemSearchInput,
  indexableText,
  parseSearchQueryString,
  prefixTsQuery,
  safeSnippet,
  snippetSegments,
  toQueryString,
} from '../src/index.js';
import { actorAuthz, contextOf, createMigratedDb, hasDatabase, type ScratchDb } from './helpers.js';

describe('recherche (sans base)', () => {
  it('préfixes : mots seulement, syntaxe avancée exclue', () => {
    expect(prefixTsQuery('SYNTH')).toBe('SYNTH:*');
    expect(prefixTsQuery("synthé l'hôpital")).toBe('synthé:* & hôpital:*');
    expect(prefixTsQuery("a:* | b & !c')")).toBeNull();
    expect(prefixTsQuery("x' | ab:*")).toBe('ab:*');
    expect(prefixTsQuery('"rapport annuel"')).toBeNull();
    expect(prefixTsQuery('rapport -annuel')).toBeNull();
    expect(prefixTsQuery('rapport OR synthèse')).toBeNull();
  });

  it('extrait sûr : HTML échappé, termes en <b>', () => {
    expect(safeSnippet('a <script> \u0002terme\u0003 & b')).toBe(
      'a &lt;script&gt; <b>terme</b> &amp; b',
    );
    expect(snippetSegments('x <b>y &amp; z</b> w')).toEqual([
      { text: 'x ', mark: false },
      { text: 'y & z', mark: true },
      { text: ' w', mark: false },
    ]);
  });

  it('curseur opaque et chaîne de requête', () => {
    expect(decodeOffset(encodeOffset(40))).toBe(40);
    expect(() => decodeOffset('bad')).toThrow();
    const { query, page } = parseSearchQueryString({
      q: 'pnf',
      dins: '99000001,99000002',
      limit: '5',
    });
    expect(query).toEqual({ q: 'pnf', dins: ['99000001', '99000002'] });
    expect(page).toEqual({ limit: 5 });
    expect(toQueryString({ q: 'a b', types: ['sop', 'pnf'] })).toBe('q=a+b&types=sop%2Cpnf');
  });

  it('REQ-M0-060 : le texte indexé exclut les chemins PII', () => {
    const text = indexableText(
      { reporter: { name: 'CANARI-PII-0001' }, narrative: 'Céphalée légère', dose: 36 },
      ['reporter.name'],
    );
    expect(text).not.toContain('CANARI');
    expect(text).toContain('Céphalée');
    const input = entitySearchInput(
      {
        module: 'm1',
        type: 'icsr_case',
        piiPaths: ['patient'],
        urlPath: (id) => `/m1/cases/${id}`,
        searchable: true,
      },
      {
        id: randomUUID() as UUID,
        title: 'Cas synthétique',
        data: { patient: { initials: 'CANARI-PII-0002' }, summary: 'Résumé' },
        confidentiality: 'confidential',
        requiredPermission: 'm1.case.read',
      },
    );
    expect(input?.body).toBe('Résumé');
    const item = importItemSearchInput({
      id: randomUUID() as UUID,
      batchId: randomUUID() as UUID,
      fileName: 'ancien.pdf',
      extractedText: 'Né le 1980-01-01, patient synthétique',
      piiSuspected: true,
      confirmed: false,
      confidentiality: 'restricted_pii',
      status: 'extracted',
      createdAt: new Date('2027-01-01T00:00:00Z'),
    });
    expect(item.body).toBe('');
  });

  it('niveau d’accès : métadonnées sans extrait, jamais pour restricted_pii', async () => {
    const authz: Pick<AuthzService, 'can'> = {
      can: async (_ctx, _p, r) => r?.attributes?.view === 'metadata',
    };
    const ctx = contextOf([]);
    expect(
      await accessLevel(authz, ctx, {
        requiredPermission: 'core.document.read',
        confidentiality: 'internal',
        signed: false,
      }),
    ).toBe('metadata');
    expect(
      await accessLevel(authz, ctx, {
        requiredPermission: 'core.document.read',
        confidentiality: 'restricted_pii',
        signed: false,
      }),
    ).toBe('none');
  });
});

describe.skipIf(!hasDatabase)('M0-40 : index PostgreSQL', () => {
  let db: ScratchDb;
  let search: PrismaSearchService;
  const reader = contextOf(['core.search.use', 'core.document.read', 'm4.recall.read']);
  const docs: UUID[] = [];

  beforeAll(async () => {
    db = await createMigratedDb('idx');
    search = new PrismaSearchService({ db: db.prisma, authz: actorAuthz });
    const rows: [string, string, 'fr' | 'en', string, string][] = [
      [
        'PNF de pharmacovigilance',
        'Les réactions indésirables graves sont déclarées.',
        'fr',
        'sop',
        'signed',
      ],
      [
        'Pharmacovigilance SOP',
        'Serious adverse reactions are reported within 15 days.',
        'en',
        'sop',
        'draft',
      ],
      ['Rapport annuel', 'Synthèse des déclarations de l’hôpital.', 'fr', 'report', 'signed'],
    ];
    for (const [title, body, language, docType, status] of rows) {
      const id = randomUUID() as UUID;
      docs.push(id);
      await search.index(reader, {
        source: { module: 'm0', type: 'document', id },
        title,
        body,
        language,
        docType,
        status,
        dins: ['99000001'],
        confidentiality: 'internal',
        requiredPermission: 'core.document.read',
        occurredAt: `2027-0${docs.length}-01T12:00:00Z`,
        urlPath: `/documents/${id}`,
      });
    }
  }, 180_000);

  afterAll(async () => {
    await db?.drop();
  });

  it('REQ-M0-043 : français avec accents et pluriels (« reaction indesirable » trouve « réactions indésirables »)', async () => {
    const r = await search.search(reader, { q: 'reaction indesirable', language: 'fr' });
    expect(r.items.map((h) => h.source.id)).toEqual([docs[0]]);
    expect(r.items[0]?.snippet).toContain('<b>');
    const hop = await search.search(reader, { q: 'hopital' });
    expect(hop.items.map((h) => h.source.id)).toEqual([docs[2]]);
  });

  it('REQ-M0-043 : recherche par préfixe, sans égard à la casse ni aux accents (« SYNTH », « synthé »)', async () => {
    for (const q of ['SYNTH', 'synth', 'SYNTHÈ', 'synthe', 'Synthèse']) {
      const r = await search.search(reader, { q });
      expect(
        r.items.map((h) => h.source.id),
        q,
      ).toEqual([docs[2]]);
    }
    // Préfixe de chaque mot (ET) ; un mot entier reste trouvé comme avant.
    expect(
      (await search.search(reader, { q: 'pharmaco PNF' })).items.map((h) => h.source.id),
    ).toEqual([docs[0]]);
    expect((await search.search(reader, { q: 'SOP' })).items.map((h) => h.source.id)).toEqual([
      docs[1],
    ]);
    // La syntaxe avancée garde les mots entiers : pas de préfixe.
    expect((await search.search(reader, { q: '"synth"' })).total).toBe(0);
  });

  it('anglais (racinisation) et recherche « auto » sur les deux langues', async () => {
    const en = await search.search(reader, { q: 'report', language: 'en' });
    expect(en.items.map((h) => h.source.id)).toEqual([docs[1]]);
    const both = await search.search(reader, { q: 'pharmacovigilance' });
    expect(both.items.map((h) => h.source.id).sort()).toEqual([docs[0], docs[1]].sort());
    expect(both.total).toBe(2);
    expect(both.facets.language).toEqual(
      expect.arrayContaining([
        { value: 'fr', count: 1 },
        { value: 'en', count: 1 },
      ]),
    );
  });

  it('filtres, pagination et tri par date', async () => {
    const p1 = await search.search(reader, { dins: ['99000001'], sort: 'date_asc' }, { limit: 2 });
    expect(p1.items.map((h) => h.source.id)).toEqual([docs[0], docs[1]]);
    expect(p1.nextCursor).toBeDefined();
    const p2 = await search.search(
      reader,
      { dins: ['99000001'], sort: 'date_asc' },
      { limit: 2, cursor: p1.nextCursor! },
    );
    expect(p2.items.map((h) => h.source.id)).toEqual([docs[2]]);
    expect(p2.nextCursor).toBeUndefined();
    const signed = await search.search(reader, { status: ['signed'], types: ['report'] });
    expect(signed.items.map((h) => h.source.id)).toEqual([docs[2]]);
  });

  it('REQ-M0-043 : un document sans accès n’est jamais renvoyé, ni compté dans les facettes', async () => {
    const other = contextOf(['core.search.use']);
    const r = await search.search(other, { q: 'pharmacovigilance' });
    expect(r.items).toEqual([]);
    expect(r.total).toBe(0);
    expect(r.facets.module).toEqual([]);
  });

  it('recherches sauvegardées partagées : visibles de tous, supprimables par leur auteur seul', async () => {
    const owner = contextOf(['core.search.use']);
    const colleague = contextOf(['core.search.use']);
    const { id } = await search.saveSearch(
      owner,
      'PNF signées',
      { q: 'pnf', status: ['signed'] },
      true,
    );
    const priv = await search.saveSearch(owner, 'Brouillons', { status: ['draft'] });
    const seen = await search.listSavedSearches(colleague);
    expect(seen.map((s) => s.id)).toContain(id);
    expect(seen.map((s) => s.id)).not.toContain(priv.id);
    await expect(search.deleteSavedSearch(colleague, id)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await search.deleteSavedSearch(owner, id);
    expect((await search.listSavedSearches(colleague)).map((s) => s.id)).not.toContain(id);
  });

  it('réindexation par lots idempotente', async () => {
    const ids = Array.from({ length: 5 }, () => randomUUID() as UUID);
    const reindexer = new Reindexer(search, 2);
    const report = await reindexer.run(reader, {
      name: 'synthetique',
      page: async (cursor, limit) => {
        const start = cursor ? Number(cursor) : 0;
        const slice = ids.slice(start, start + limit);
        return {
          entries: slice.map((id) => ({
            source: { module: 'm0' as const, type: 'document', id },
            title: `Réindexé ${id.slice(0, 4)}`,
            body: 'Texte réindexé zygomatique.',
            language: 'fr' as const,
            confidentiality: 'internal' as const,
            requiredPermission: 'core.document.read',
            urlPath: `/documents/${id}`,
          })),
          ...(start + limit < ids.length ? { next: String(start + limit) } : {}),
        };
      },
    });
    expect(report).toMatchObject({ indexed: 5, pages: 3 });
    await reindexer.run(reader, {
      name: 'synthetique-2',
      page: async () => ({
        entries: ids.map((id) => ({ remove: { module: 'm0', type: 'document', id } })),
      }),
    });
    expect((await search.search(reader, { q: 'zygomatique' })).items).toEqual([]);
  });
});

describe.skipIf(!hasDatabase)('contrat sur PostgreSQL', () => {
  let db: ScratchDb;
  let search: PrismaSearchService;
  beforeAll(async () => {
    db = await createMigratedDb('ctr');
    search = new PrismaSearchService({ db: db.prisma, authz: actorAuthz, groupsTtlMs: 0 });
  }, 180_000);
  afterAll(async () => {
    await db?.drop();
  });

  searchServiceContract('PrismaSearchService', async () => {
    await db.prisma.$executeRawUnsafe('TRUNCATE search_entries');
    const reader: RequestContext = contextOf(['core.search.use', 'core.document.read']);
    return { search, reader, restricted: contextOf(['core.search.use']) };
  });
});
