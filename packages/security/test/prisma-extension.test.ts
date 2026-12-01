import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { BlindIndexer } from '../src/blind-index.js';
import { PII_MASKS } from '../src/mask.js';
import { piiPrismaExtension, type PrismaOperationParams } from '../src/prisma-extension.js';
import { CANARY, inMemorySecurity } from './helpers.js';

function setup() {
  const sec = inMemorySecurity();
  const blindIndex = new BlindIndexer(new Uint8Array(randomBytes(32)));
  const ext = piiPrismaExtension({
    encryption: sec.encryption,
    blindIndex,
    models: {
      SyntheticPatient: {
        module: 'm1',
        entityType: 'synthetic_case',
        fields: { fullName: { mask: 'name', blindIndexColumn: 'fullNameBidx' } },
      },
    },
  });
  const sent: unknown[] = [];
  const call = (operation: string, args: Record<string, unknown>, model = 'SyntheticPatient') =>
    ext.query.$allModels.$allOperations({
      model,
      operation,
      args,
      query: async (a: unknown) => {
        sent.push(a);
        const data =
          (a as { data?: unknown; create?: unknown }).data ?? (a as { create?: unknown }).create;
        return data ?? [{ id: 'x', fullName: new Uint8Array([1, 2, 3]) }];
      },
    } satisfies PrismaOperationParams);
  return { ...sec, blindIndex, call, sent };
}

describe('Extension Prisma des colonnes PII', () => {
  it('REQ-M0-060 REQ-M0-063 : chiffre à l’écriture, calcule l’index aveugle, masque à la lecture', async () => {
    const { call, sent, encryption, blindIndex } = setup();
    const id = crypto.randomUUID();
    const created = (await call('create', { data: { id, fullName: CANARY, status: 'x' } })) as {
      fullName: unknown;
    };
    const data = (sent[0] as { data: Record<string, unknown> }).data;
    expect(data.fullName).toBeInstanceOf(Uint8Array);
    expect(Buffer.from(data.fullName as Uint8Array).toString('latin1')).not.toContain(CANARY);
    expect(data.fullNameBidx).toBe(blindIndex.compute(CANARY, 'synthetic_case.fullName'));
    expect(created.fullName).toBe(PII_MASKS.name);
    const scope = { module: 'm1' as const, type: 'synthetic_case', id: id as never };
    expect(await encryption.decryptText(scope, data.fullName as Uint8Array)).toBe(CANARY);

    await call('update', { where: { id }, data: { fullName: { set: 'Autre Synthétique' } } });
    await call('upsert', {
      where: { id },
      create: { id, fullName: null },
      update: { status: 'y' },
    });
    await call('createMany', { data: [{ id: crypto.randomUUID(), fullName: CANARY }] });
    const found = (await call('findMany', {})) as { fullName: unknown }[];
    expect(found[0]!.fullName).toBe(PII_MASKS.name);
    expect(
      JSON.stringify(sent, (_k, v: unknown) => (v instanceof Uint8Array ? 'bin' : v)),
    ).not.toContain(CANARY);
  });

  it('refuse un filtre sur une colonne chiffrée, un updateMany et un identifiant absent', async () => {
    const { call } = setup();
    await expect(call('findFirst', { where: { fullName: CANARY } })).rejects.toThrow('VALIDATION');
    await expect(call('updateMany', { data: { fullName: CANARY } })).rejects.toThrow('VALIDATION');
    await expect(call('create', { data: { fullName: CANARY } })).rejects.toThrow('VALIDATION');
    await expect(
      call('create', { data: { id: crypto.randomUUID(), fullName: 42 } }),
    ).rejects.toThrow('VALIDATION');
    // Les autres modèles ne sont pas touchés.
    expect(await call('create', { data: { name: 'libre' } }, 'Other')).toEqual({ name: 'libre' });
  });
});
