/**
 * Gardes et matrice des rôles de M1 (lot M1-34, §4, REQ-M1-032, REQ-M1-034) : introspection des
 * contrôleurs pour vérifier que **chaque** endpoint déclare son accès (refus par défaut), que les
 * endpoints du catalogue `M1_ROUTES` exigent la permission du catalogue, et que l'attribution des
 * permissions aux rôles respecte la table du §4 (séparation des tâches, PII masquée par défaut,
 * démasquage motivé).
 *
 * @packageDocumentation
 */
import { RequestMethod } from '@nestjs/common';
import { M1_PERMISSIONS, M1_ROUTES } from '@biovigil/contracts/m1';
import { ROUTE_ACCESS_METADATA } from '@biovigil/identity/guard';

/** Clés de métadonnées de Nest (`@nestjs/common/constants`, non exportées publiquement). */
const PATH_METADATA = 'path';
const METHOD_METADATA = 'method';

/** Endpoint déclaré par un contrôleur. */
export interface DeclaredRoute {
  controller: string;
  handler: string;
  method: string;
  /** Chemin normalisé `/api/v1/m1/...` avec `{param}`. */
  path: string;
  access: string | undefined;
}

const METHODS: Record<number, string> = {
  [RequestMethod.GET]: 'get',
  [RequestMethod.POST]: 'post',
  [RequestMethod.PUT]: 'put',
  [RequestMethod.PATCH]: 'patch',
  [RequestMethod.DELETE]: 'delete',
};

const join = (...parts: string[]) =>
  `/${parts
    .flatMap((p) => p.split('/'))
    .filter(Boolean)
    .map((s) => (s.startsWith(':') ? `{${s.slice(1)}}` : s))
    .join('/')}`;

/** Endpoints déclarés par des contrôleurs Nest (lecture des métadonnées). */
export function declaredRoutes(
  controllers: readonly (new (...a: never[]) => unknown)[],
): DeclaredRoute[] {
  const out: DeclaredRoute[] = [];
  for (const c of controllers) {
    const prefix = String(Reflect.getMetadata(PATH_METADATA, c) ?? '');
    const classAccess = Reflect.getMetadata(ROUTE_ACCESS_METADATA, c) as string | undefined;
    for (const name of Object.getOwnPropertyNames(c.prototype)) {
      if (name === 'constructor') continue;
      const fn = (c.prototype as Record<string, unknown>)[name];
      if (typeof fn !== 'function') continue;
      const method = Reflect.getMetadata(METHOD_METADATA, fn) as number | undefined;
      if (method === undefined) continue;
      const path = String(Reflect.getMetadata(PATH_METADATA, fn) ?? '');
      out.push({
        controller: c.name,
        handler: name,
        method: METHODS[method] ?? String(method),
        path: join(prefix, path),
        access:
          (Reflect.getMetadata(ROUTE_ACCESS_METADATA, fn) as string | undefined) ?? classAccess,
      });
    }
  }
  return out;
}

/** Routes du catalogue `M1_ROUTES` normalisées (même forme). */
export function catalogRoutes(): { method: string; path: string; access: string }[] {
  return M1_ROUTES.map((r) => ({ method: r.method, path: r.path, access: r.access }));
}

/** Permissions par rôle (défaut ; les rôles conditionnels exigent une condition ABAC). */
export function permissionsByRole(): Map<string, { always: string[]; conditional: string[] }> {
  const out = new Map<string, { always: string[]; conditional: string[] }>();
  const get = (r: string) => {
    let v = out.get(r);
    if (!v) out.set(r, (v = { always: [], conditional: [] }));
    return v;
  };
  for (const p of M1_PERMISSIONS) {
    const conditional = new Set<string>(p.conditionalRoles ?? []);
    for (const r of p.defaultRoles) {
      (conditional.has(r) ? get(r).conditional : get(r).always).push(p.code);
    }
  }
  return out;
}
