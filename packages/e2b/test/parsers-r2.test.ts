import { describe, expect, it } from 'vitest';
import { parseR2 } from '../src/r2/parser/index.js';
import { serializeR2 } from '../src/r2/serializer/index.js';
import { projectToR2 } from '../src/r2/mapping.js';
import { normalizeBatch } from '../src/model/normalize.js';
import { syntheticBatch, syntheticIcsr } from './support/synthetic.js';
import { richIcsr } from './support/rich.js';
import type { IcsrInput } from '../src/model/index.js';

function roundTrip(i: IcsrInput) {
  const b = syntheticBatch(i);
  const r = parseR2(serializeR2(b).xml);
  expect(r.issues).toEqual([]);
  expect(normalizeBatch(r.batch!)).toEqual(normalizeBatch(projectToR2(b).batch));
}

describe('analyseur R2', () => {
  it('aller-retour (projection R2) : cas simple', () => roundTrip(syntheticIcsr()));
  it('aller-retour (projection R2) : cas riche', () => roundTrip(richIcsr()));

  it('aller-retour (projection R2) : parent, décès, littérature multiple, cas non grave', () => {
    const i = richIcsr();
    i.e = i.e.map((r) => ({ ...r, seriousness: {} }));
    i.d.parent = {
      name: 'SYP',
      sex: '2',
      age: { value: 30, unit: 'a' },
      birthDate: '1990',
      lastMenstrualDate: '20260601',
      weightKg: 60,
      heightCm: 165,
      medicalHistory: [{ term: { version: '29.1', code: '10020772' }, continuing: false }],
      medicalHistoryText: 'SYNTHETIC parent history',
    };
    i.d.death = {
      reportedCauses: [{ text: 'SYNTH cause' }],
      autopsyDone: false,
      autopsyCauses: [],
    };
    i.c.literature = [{ reference: 'SYNTH-1' }, { reference: 'SYNTH-2' }, { reference: 'SYNTH-3' }];
    i.c.nullificationAmendment = '1';
    i.c.fulfilExpeditedCriteria = { nullFlavor: 'UNK' };
    i.g[0]!.reactionAssessments = [{ reactionId: 'R2', onsetFromStart: { value: 1, unit: 'd' } }];
    roundTrip(i);
  });

  it('rejette une racine inattendue ou un contenu incomplet', () => {
    expect(parseR2('<MCCI_IN200100UV01/>').issues[0]?.ruleId).toBe('PARSE-R2');
    expect(parseR2('<ichicsr lang="en"><ichicsrmessageheader/></ichicsr>').issues[0]?.ruleId).toBe(
      'BV-SCHEMA',
    );
  });
});
