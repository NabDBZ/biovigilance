// Chaque route servie par les contrôleurs de M4 est déclarée au contrat (`M4_ROUTES` ou
// `M4_ADDED_ROUTES`, OpenAPI), et réciproquement (sauf écart documenté). Lecture des
// métadonnées Nest des contrôleurs ; aucune donnée.
import 'reflect-metadata';
import { M4_ADDED_ROUTES, M4_ROUTES } from '@biovigil/contracts/m4';
import { describe, expect, it } from 'vitest';
import { M4_CONTROLLERS } from './m4-recalls.module.js';

/** `RequestMethod` de Nest : GET, POST, PUT, DELETE, PATCH. */
const METHODS = ['get', 'post', 'put', 'delete', 'patch'];

function served(): string[] {
  const out: string[] = [];
  for (const ctrl of M4_CONTROLLERS) {
    const base = String(Reflect.getMetadata('path', ctrl) ?? '');
    const proto = (ctrl as unknown as { prototype: Record<string, unknown> }).prototype;
    for (const key of Object.getOwnPropertyNames(proto)) {
      const fn = proto[key];
      if (typeof fn !== 'function' || key === 'constructor') continue;
      const method = Reflect.getMetadata('method', fn) as number | undefined;
      const path = Reflect.getMetadata('path', fn) as string | undefined;
      if (method === undefined || path === undefined) continue;
      const full = `/${base}/${path}`.replace(/\/+/g, '/').replace(/\/$/, '');
      out.push(`${METHODS[method]} ${full.replace(/:(\w+)/g, '{$1}')}`);
    }
  }
  return out;
}

/** Route du catalogue non servie : la signature exige l'identifiant (forme `/{id}` servie). */
const NOT_SERVED = ['post /api/v1/m4/rsd/loss-thresholds'];

describe('M4 — routes servies et contrat', () => {
  const declared = [...M4_ROUTES, ...M4_ADDED_ROUTES].map((r) => `${r.method} ${r.path}`);

  it('toute route servie est déclarée', () => {
    const missing = served().filter((r) => !declared.includes(r));
    expect(missing).toEqual([]);
  });

  it('toute route déclarée est servie (sauf écart documenté)', () => {
    const s = new Set(served());
    expect(declared.filter((r) => !s.has(r))).toEqual(NOT_SERVED);
  });
});
