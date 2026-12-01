// REQ-M8-004 : le jeu fixe `fixture-kpi@1` est déterministe et sans donnée personnelle.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildFixture, FIXTURE_PERIOD, FIXTURE_REF } from '../../seed/m8/fixture-kpi.js';

describe('jeu fixe M8 (fixture-kpi@1)', () => {
  const json = JSON.parse(
    readFileSync(new URL('../../seed/m8/fixture-kpi.json', import.meta.url), 'utf8'),
  ) as { ref: string; period: unknown; facts: unknown };

  it('le fichier JSON est à jour (régénérer avec seed/m8/generate.ts)', () => {
    expect(json.ref).toBe(FIXTURE_REF);
    expect(json.period).toEqual(FIXTURE_PERIOD);
    expect(json.facts).toEqual(JSON.parse(JSON.stringify(buildFixture())));
  });

  it('REQ-M8-001 : aucune dimension de nom, de courriel ou d’identité', () => {
    const forbidden = /(name|email|courriel|phone|address|birth|patient|reporter)/i;
    for (const f of buildFixture()) {
      for (const k of Object.keys(f.dims)) expect(k).not.toMatch(forbidden);
    }
  });
});
