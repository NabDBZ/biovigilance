import { describe, expect, it } from 'vitest';
import * as e2b from '../src/index.js';
import { syntheticBatch } from './support/synthetic.js';

describe('API publique de @biovigil/e2b', () => {
  it('expose la génération, l’analyse, la validation et le profil HC', () => {
    for (const name of [
      'IcsrSchema',
      'BatchSchema',
      'serializeR3',
      'serializeR2',
      'parseR3',
      'parseR2',
      'validateBatch',
      'validateXsd',
      'testOnlyXsdProvider',
      'buildHcMessage',
      'loadHcProfileConfig',
      'normalizeBatch',
      'HL7_MAPPING_STATUS',
      'R2_MAPPING_STATUS',
    ]) {
      expect(e2b, name).toHaveProperty(name);
    }
  });

  it('aller-retour R3 via l’API publique', () => {
    const b = syntheticBatch();
    const parsed = e2b.parseR3(e2b.serializeR3(b));
    expect(e2b.normalizeBatch(parsed.batch!)).toEqual(e2b.normalizeBatch(b));
  });
});
