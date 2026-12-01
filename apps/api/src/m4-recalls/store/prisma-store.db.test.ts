// Dépôt PostgreSQL de M4 (générique) sur une base jetable migrée : aller-retour des types
// (horodatage, date locale, booléen, nul), filtre, mise à jour en transaction, traduction des
// tables. Données synthétiques.
import type { TxRequestContext, UUID } from '@biovigil/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createScratchDb, hasDatabase, type ScratchDb } from '../../../test/support/scratch-db.js';
import { customer } from '../test-support/fixtures.js';
import { createM4TestBed } from '../test-support/setup.js';
import { PrismaM4Store } from './prisma-store.js';

describe.skipIf(!hasDatabase)('PrismaM4Store (PostgreSQL)', () => {
  let db: ScratchDb;
  let store: PrismaM4Store;
  const t = createM4TestBed();

  beforeAll(async () => {
    db = await createScratchDb('m4store');
    store = new PrismaM4Store(db.prisma);
  });
  afterAll(async () => {
    await db?.drop();
  });

  it('insère, relit, filtre et met à jour une ligne dans une transaction', async () => {
    const c = { ...customer(t, 9, 'hospital'), lastVerifiedAt: '2027-01-15T14:05:00.000Z' };
    await db.prisma.$transaction(async (tx) => {
      await store.insert({ tx } as unknown as TxRequestContext, 'm4Customer', c);
      // Lecture dans la même transaction (avant validation).
      const inTx = await store.get('m4Customer', c.id, { tx } as unknown as TxRequestContext);
      expect(inTx?.legalName).toBe('Client fictif 9');
    });
    const back = await store.get('m4Customer', c.id);
    expect(back).toEqual(c);
    expect(await store.find('m4Customer', { externalId: 'SYNTH-C9' })).toHaveLength(1);
    expect(await store.find('m4Customer', { externalId: 'absent' })).toHaveLength(0);
    await db.prisma.$transaction((tx) =>
      store.update({ tx } as unknown as TxRequestContext, 'm4Customer', { ...c, active: false }),
    );
    expect((await store.get('m4Customer', c.id))?.active).toBe(false);
    expect(await store.get('m4Customer', '019acb00-0000-7000-9000-000000000999' as UUID)).toBe(
      undefined,
    );
  });
});
