import { describe, expect, it } from 'vitest';
import {
  asUuid,
  entityRefSchema,
  isoDateSchema,
  isoInstantSchema,
  jsonValueSchema,
  moduleCodeSchema,
  pageRequestQuerySchema,
  pageRequestSchema,
  pageSchema,
  semverSchema,
  sha256HexSchema,
  uuidSchema,
} from '../src/index.js';
import { z } from 'zod';

const ID = '01890a5d-ac96-774b-bcce-b302099a8057';

describe('common', () => {
  it('valide un UUID et refuse une chaîne arbitraire', () => {
    expect(uuidSchema.parse(ID)).toBe(ID);
    expect(asUuid(ID)).toBe(ID);
    expect(uuidSchema.safeParse('pas-un-uuid').success).toBe(false);
  });

  it('valide les codes de module', () => {
    expect(moduleCodeSchema.options).toEqual([
      'm0',
      'm1',
      'm2',
      'm3',
      'm4',
      'm5',
      'm6',
      'm7',
      'm8',
    ]);
    expect(moduleCodeSchema.safeParse('m9').success).toBe(false);
  });

  it('valide une date locale existante seulement', () => {
    expect(isoDateSchema.safeParse('2028-02-29').success).toBe(true);
    expect(isoDateSchema.safeParse('2027-02-29').success).toBe(false);
    expect(isoDateSchema.safeParse('2026-13-01').success).toBe(false);
    expect(isoDateSchema.safeParse('2026-1-01').success).toBe(false);
  });

  it('exige un instant UTC', () => {
    expect(isoInstantSchema.safeParse('2026-11-28T14:05:00Z').success).toBe(true);
    expect(isoInstantSchema.safeParse('2026-11-28T14:05:00.123Z').success).toBe(true);
    expect(isoInstantSchema.safeParse('2026-11-28T09:05:00-05:00').success).toBe(false);
    expect(isoInstantSchema.safeParse('2026-11-28').success).toBe(false);
  });

  it('valide une EntityRef stricte', () => {
    expect(entityRefSchema.safeParse({ module: 'm1', type: 'icsr_case', id: ID }).success).toBe(
      true,
    );
    expect(
      entityRefSchema.safeParse({ module: 'm1', type: 'icsr_case', id: ID, extra: 1 }).success,
    ).toBe(false);
    expect(entityRefSchema.safeParse({ module: 'm1', type: 'IcsrCase', id: ID }).success).toBe(
      false,
    );
  });

  it('valide une valeur JSON récursive', () => {
    expect(jsonValueSchema.safeParse({ a: [1, 'b', null, { c: true }] }).success).toBe(true);
    expect(jsonValueSchema.safeParse({ a: () => 1 }).success).toBe(false);
  });

  it('borne la taille de page à 200', () => {
    expect(pageRequestSchema.safeParse({ limit: 200 }).success).toBe(true);
    expect(pageRequestSchema.safeParse({ limit: 201 }).success).toBe(false);
    expect(pageRequestQuerySchema.parse({ limit: '50' }).limit).toBe(50);
  });

  it('construit un schéma de page', () => {
    const s = pageSchema(z.object({ id: uuidSchema }));
    expect(s.safeParse({ items: [{ id: ID }], nextCursor: 'x' }).success).toBe(true);
    expect(s.safeParse({ items: [{ id: 'x' }] }).success).toBe(false);
  });

  it('valide semver et SHA-256', () => {
    expect(semverSchema.safeParse('0.1.0-rc.1').success).toBe(true);
    expect(semverSchema.safeParse('v0.1').success).toBe(false);
    expect(sha256HexSchema.safeParse('a'.repeat(64)).success).toBe(true);
    expect(sha256HexSchema.safeParse('A'.repeat(64)).success).toBe(false);
  });
});
