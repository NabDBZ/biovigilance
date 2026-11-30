// REQ-M8-003 : définitions écrites versionnées, empreinte stable, vue conforme au contrat.
import { M8_METRIC_CATALOGUE, m8MetricDefinitionViewSchema } from '@biovigil/contracts/m8';
import { describe, expect, it } from 'vitest';
import { canonicalJson, catalogueViews, definitionHash } from './definitions.js';

describe('REQ-M8-003 définitions des indicateurs', () => {
  it('chaque indicateur a une définition bilingue complète et une vue valide', () => {
    const views = catalogueViews();
    expect(views).toHaveLength(M8_METRIC_CATALOGUE.length);
    for (const v of views) {
      expect(m8MetricDefinitionViewSchema.safeParse(v).success, v.code).toBe(true);
      for (const t of [v.title, v.formula, v.source, v.exclusions]) {
        expect(t.fr.length, v.code).toBeGreaterThan(3);
        expect(t.en.length, v.code).toBeGreaterThan(3);
      }
      expect(v.status).toBe('draft');
    }
  });

  it('l’empreinte est stable et change avec la formule', () => {
    const def = M8_METRIC_CATALOGUE[0]!;
    expect(definitionHash(def)).toBe(definitionHash(structuredClone(def)));
    expect(definitionHash(def)).toMatch(/^[0-9a-f]{64}$/);
    expect(definitionHash({ ...def, unit: 'ratio' })).not.toBe(definitionHash(def));
    const codes = new Set(M8_METRIC_CATALOGUE.map((d) => definitionHash(d)));
    expect(codes.size).toBe(M8_METRIC_CATALOGUE.length);
  });

  it('JSON canonique : ordre des clés indifférent', () => {
    expect(canonicalJson({ b: 1, a: [2, { d: 1, c: undefined }] })).toBe('{"a":[2,{"d":1}],"b":1}');
  });
});
