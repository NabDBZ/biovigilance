// REQ-M4-071 — conservation : classe de conservation sans purge automatique (la purge relève de M7).
import 'reflect-metadata';
import { RULE_CODE_REGISTRY } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { M4_ENTITY_TYPES, M4_RETENTION_CLASS } from '../../../src/m4-recalls/common/manifest.js';
import { M4_CONTROLLERS } from '../../../src/m4-recalls/m4-recalls.module.js';

describe('Fonctionnalité: Conservation des enregistrements de M4', () => {
  it('@REQ-M4-071 Scénario: Tous les enregistrements de M4 portent la classe sans purge automatique', () => {
    expect(M4_RETENTION_CLASS).toBe('M4_SUPPLY_RETENTION_NO_PURGE');
    const entry = RULE_CODE_REGISTRY.find((r) => r.code === M4_RETENTION_CLASS);
    expect(entry).toMatchObject({ module: 'm4', status: 'retention_class' });
    expect(entry?.reqs).toContain('REQ-M4-071');
    expect(M4_ENTITY_TYPES.length).toBeGreaterThan(0);
    for (const e of M4_ENTITY_TYPES) expect(e.retentionClass).toBe(M4_RETENTION_CLASS);
    // 3 = RequestMethod.DELETE (Nest) : aucune route de suppression ni de purge.
    for (const ctrl of M4_CONTROLLERS) {
      const proto = (ctrl as unknown as { prototype: Record<string, unknown> }).prototype;
      for (const key of Object.getOwnPropertyNames(proto)) {
        const fn = proto[key];
        if (typeof fn !== 'function' || key === 'constructor') continue;
        expect(Reflect.getMetadata('method', fn)).not.toBe(3);
        expect(String(Reflect.getMetadata('path', fn) ?? '')).not.toMatch(/purge/i);
      }
    }
  });
});
