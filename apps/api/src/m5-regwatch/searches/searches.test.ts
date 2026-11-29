// M5-08 : registre des recherches — recherche manuelle avec preuves WORM, hachage revérifié à la
// lecture, filtres, liens, échéance `M5_FACT_REVALIDATION_90D`. Données synthétiques. REQ-M5-027.
import { describe, expect, it } from 'vitest';
import { createM5TestBed } from '../test-support/setup.js';
import { searchSourceOf } from './search.service.js';

const FACT = '019acb00-0000-7000-9000-00000000fac1';

async function bed() {
  const t = createM5TestBed('2027-03-01T15:00:00Z');
  const ra = t.as('regulatory_affairs');
  const file = await t.platform.storage.put(ra, {
    bytes: new TextEncoder().encode('%PDF-1.7 capture SYNTH'),
    mime: 'application/pdf',
    filename: 'capture-synth.pdf',
  });
  const s = await t.searches.create(ra, {
    sourceDetail: 'bdpp_web',
    queryText: 'SYNTHETAMINE 30 mg',
    endpointUrl: 'https://exemple.test/bdpp',
    resultSummary: '1 produit commercialisé',
    items: [
      {
        rank: 1,
        externalRef: '99000901',
        title: 'SYNTH-GEN',
        facts: { statut: 'Marketed' },
        verdict: 'confirmed',
      },
    ],
    attachmentFileIds: [file.fileId],
  });
  return { t, ra, s, file };
}

describe('M5-08 registre des recherches', () => {
  it('@REQ-M5-027 recherche manuelle : SearchRecord, détail, preuve hachée, attribuée à l’utilisateur', async () => {
    const { t, s } = await bed();
    expect(s.performedBy).toBe('user');
    expect(s.responseSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(t.searchRecords.rows.find((r) => r.id === s.searchRecordId)?.source).toBe('bdpp');
    const got = await t.searches.get(t.as('read_only_auditor'), s.searchRecordId);
    expect(got.items[0]).toMatchObject({ externalRef: '99000901', verdict: 'confirmed' });
    expect(got.verification).toBe('confirmed');
  });

  it('@REQ-M5-027 hachage revérifié à la lecture : altération détectée', async () => {
    const { t, s } = await bed();
    const d = (await t.store.searchDetails.list({ searchRecordId: s.searchRecordId }))[0]!;
    const params = d.queryParams as { evidence: { fileId: string; sha256: string }[] };
    params.evidence[0]!.sha256 = '0'.repeat(64);
    await t.store.searchDetails.save(t.as('regulatory_affairs') as never, {
      ...d,
      queryParams: params as never,
    });
    await expect(t.searches.get(t.as('qa'), s.searchRecordId)).rejects.toMatchObject({
      code: 'HASH_MISMATCH',
    });
  });

  it('filtres (source, période, texte) ; permission d’écriture', async () => {
    const { t } = await bed();
    const ra = t.as('regulatory_affairs');
    expect((await t.searches.list(ra, { sourceDetail: 'bdpp_web' })).total).toBe(1);
    expect((await t.searches.list(ra, { sourceDetail: 'gazette' })).total).toBe(0);
    expect((await t.searches.list(ra, { q: 'synthetamine' })).total).toBe(1);
    expect((await t.searches.list(ra, { from: '2027-03-02' })).total).toBe(0);
    await expect(
      t.searches.create(t.as('executive_reader'), {
        sourceDetail: 'web_search',
        queryText: 'x',
        resultSummary: 'y',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(searchSourceOf('inconnu')).toBe('web');
  });

  it('@REQ-M5-027 lien vers un fait de référence : échéance M5_FACT_REVALIDATION_90D', async () => {
    const { t, ra, s } = await bed();
    await t.searches.link(ra, s.searchRecordId, { entityType: 'reference_fact', entityId: FACT });
    const ds = await t.platform.deadlines.listForEntity({
      module: 'm5',
      type: 'reference_fact',
      id: FACT as never,
    });
    expect(ds.map((d) => d.rule)).toContain('M5_FACT_REVALIDATION_90D');
    await expect(t.searches.get(ra, FACT)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
