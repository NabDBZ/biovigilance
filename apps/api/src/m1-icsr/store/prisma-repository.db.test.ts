// Dépôts PostgreSQL de M1 (intégration D2) : aller-retour des sections, version verrouillée
// immuable, messages et MedDRA. M0 simulé : clés `*_xfk` vers le socle retirées de la base jetable.
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { syntheticMeddraZip } from '../meddra/fixtures/synthetic.js';
import { PrismaMeddraStore } from '../meddra/prisma-store.js';
import { createD2TestBed, type D2TestBed } from '../submission/test-support/bed.js';
import {
  caseWithSections,
  confirmTriage,
  fullSections,
  signVersion,
  toTriage,
} from '../test-support/cases.js';
import {
  createMigratedDb,
  dropCoreForeignKeys,
  hasDatabase,
  type ScratchDb,
} from '../test-support/scratch-db.js';
import { buildVersionData, parseLanguageSet } from '../meddra/distribution.js';
import { readZip } from '../meddra/zip.js';

describe.skipIf(!hasDatabase)('Dépôts PostgreSQL de M1', () => {
  let db: ScratchDb;
  let prisma: PrismaClient;
  let t: D2TestBed;

  beforeAll(async () => {
    db = await createMigratedDb('repo');
    await dropCoreForeignKeys(db.client);
    prisma = new PrismaClient({ datasourceUrl: db.url });
    t = createD2TestBed('2027-03-04T15:00:00Z', { prisma });
  });
  afterAll(async () => {
    await prisma?.$disconnect();
    await db?.close();
  });

  it('sections : aller-retour (PII chiffrées en octets, codes, séquences)', async () => {
    const st = await caseWithSections(t, fullSections());
    const again = await t.repo.getSections(st.version.id);
    expect(again.reporters[0]?.givenName).toBeInstanceOf(Uint8Array);
    expect(again.reactions[0]).toMatchObject({ seq: 1, lltCode: 19998006, seriousHospital: true });
    expect(again.products[0]?.dosages[0]?.batchLot).toBe('SYNTH-LOT-01');
    expect(again.patient?.ageAtOnset).toEqual({ value: 54, unit: 'year' });
    const { rows } = await db.client.query(
      'SELECT given_name FROM icsr_reporter WHERE case_version_id = $1',
      [st.version.id],
    );
    expect(Buffer.from(rows[0].given_name).toString('utf8')).not.toContain('SYNTHCANARY');
  });

  it('version verrouillée immuable (déclencheur) ; décisions jamais supprimées', async () => {
    const st = await caseWithSections(t, fullSections());
    const id = st.case.id;
    await toTriage(t, id);
    await confirmTriage(t, id);
    await t.cases.transition(t.as('medical_reviewer'), id, 1, 'medical_review');
    await signVersion(t, t.as('medical_reviewer'), id, 1, 'reviewed');
    await signVersion(t, t.as('pv_head'), id, 1, 'approved');
    const locked = await t.cases.state(id);
    expect(locked.version).toMatchObject({ status: 'locked' });
    expect(locked.sections.decisions.length).toBeGreaterThan(0);
    await expect(
      t.repo.saveSections(t.core.context() as never, locked.version.id, locked.sections),
    ).rejects.toMatchObject({ code: 'LOCKED' });
    await expect(
      db.client.query('DELETE FROM icsr_reportability_decision WHERE case_version_id = $1', [
        locked.version.id,
      ]),
    ).rejects.toThrow();
    // Message E2B généré et stocké.
    const msg = await t.submission.generate(t.as('pv_specialist'), id, 1, { destination: 'HC_CV' });
    expect((await t.messages.getMessage(msg.id))?.status).toBe('valid');
    expect((await t.messages.listForCase(id)).map((m) => m.id)).toEqual([msg.id]);
  });

  it('MedDRA : chargement, une seule version active, recherche', async () => {
    const store = new PrismaMeddraStore(prisma);
    const dist = buildVersionData(
      '29.1',
      parseLanguageSet('en', readZip(syntheticMeddraZip('29.1', 'en')), '29.1'),
      parseLanguageSet('fr', readZip(syntheticMeddraZip('29.1', 'fr')), '29.1'),
    );
    await store.insertVersion(
      t.core.context() as never,
      {
        version: '29.1',
        languages: ['en', 'fr'],
        releasedAt: '2026-09-01' as never,
        loadedAt: '2026-11-29T00:00:00.000Z' as never,
        filesSha256: [],
        active: false,
      },
      dist.data,
    );
    await store.activate(
      t.core.context() as never,
      '29.1',
      t.core.context().actor.id,
      '2026-11-29T00:00:00.000Z' as never,
    );
    expect((await store.activeVersion())?.version).toBe('29.1');
    const hits = await store.searchLlts('29.1', 'drowsiness', 'en', 5);
    expect(hits[0]).toMatchObject({ lltCode: 19999001, primarySocCode: 19999901 });
  });
});
