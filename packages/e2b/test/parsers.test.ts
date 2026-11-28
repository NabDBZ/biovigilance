import { describe, expect, it } from 'vitest';
import { parseR3 } from '../src/r3/parser/index.js';
import { serializeR3 } from '../src/r3/serializer/index.js';
import { normalizeBatch } from '../src/model/normalize.js';
import { syntheticBatch, syntheticIcsr } from './support/synthetic.js';
import { richIcsr } from './support/rich.js';

describe('analyseur R3', () => {
  it('aller-retour sur le cas synthétique simple', () => {
    const b = syntheticBatch();
    const r = parseR3(serializeR3(b));
    expect(r.issues).toEqual([]);
    expect(normalizeBatch(r.batch!)).toEqual(normalizeBatch(b));
  });

  it('aller-retour sur le cas synthétique riche', () => {
    const b = syntheticBatch(richIcsr());
    const r = parseR3(serializeR3(b));
    expect(r.issues).toEqual([]);
    expect(normalizeBatch(r.batch!)).toEqual(normalizeBatch(b));
  });

  it('refuse une racine inattendue et rapporte les erreurs de structure', () => {
    expect(parseR3('<ichicsr/>').issues[0]?.ruleId).toBe('PARSE-R3');
    const r = parseR3(
      '<MCCI_IN200100UV01 xmlns="urn:hl7-org:v3"><PORR_IN049016UV/></MCCI_IN200100UV01>',
    );
    expect(r.batch).toBeUndefined();
    expect(r.issues.every((i) => i.ruleId === 'BV-SCHEMA')).toBe(true);
  });

  it('tolère les nullFlavor', () => {
    const i = syntheticIcsr();
    i.d.name = { nullFlavor: 'MSK' };
    i.c.fulfilExpeditedCriteria = { nullFlavor: 'NI' };
    i.e[0]!.startDate = { nullFlavor: 'UNK' };
    const b = syntheticBatch(i);
    const r = parseR3(serializeR3(b));
    expect(r.batch?.messages[0]?.icsr.d.name).toEqual({ nullFlavor: 'MSK' });
    expect(normalizeBatch(r.batch!)).toEqual(normalizeBatch(b));
  });
});
