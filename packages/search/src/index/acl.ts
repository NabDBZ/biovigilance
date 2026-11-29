/**
 * Filtre ACL de la recherche (M0 §4.2 : `core.search.use`, « résultats filtrés par ACL »).
 *
 * L'index regroupe ses entrées par **groupe d'accès** : permission exigée, confidentialité et
 * « version signée ». Pour chaque groupe présent dans l'index, l'autorisation est évaluée une
 * fois par requête, puis le filtre est appliqué **en SQL** (pagination, total et facettes ne
 * voient jamais une entrée refusée) :
 *
 * - accès complet : `core.search.use` et la permission exigée, avec les attributs du groupe ;
 *   une entrée `restricted_pii` exige en plus `core.pii.unmask` (valeur prudente) ;
 * - accès aux **métadonnées** seulement (`view: 'metadata'`, ex. `admin_system`) : titre et
 *   lien, sans extrait ; jamais pour `restricted_pii`.
 *
 * @packageDocumentation
 */
import type { AuthzService, Confidentiality, RequestContext } from '@biovigil/contracts';

/** Permission d'utilisation de la recherche. */
export const SEARCH_PERMISSION = 'core.search.use';
/** Permission exigée en plus pour une entrée `restricted_pii`. */
export const PII_SEARCH_PERMISSION = 'core.pii.unmask';

/** Groupe d'accès d'entrées de l'index. */
export interface AccessGroup {
  requiredPermission: string;
  confidentiality: Confidentiality;
  signed: boolean;
}

/** Niveau d'accès accordé à un groupe. */
export type AccessLevel = 'full' | 'metadata' | 'none';

/** Groupe d'accès autorisé. */
export interface AllowedGroup extends AccessGroup {
  level: Exclude<AccessLevel, 'none'>;
}

/** Évalue le niveau d'accès d'un acteur à un groupe d'entrées. */
export async function accessLevel(
  authz: Pick<AuthzService, 'can'>,
  ctx: RequestContext,
  group: AccessGroup,
): Promise<AccessLevel> {
  const base = { confidentiality: group.confidentiality, signedOnly: group.signed };
  const full =
    (await authz.can(ctx, SEARCH_PERMISSION, { attributes: { ...base, view: 'full' } })) &&
    (await authz.can(ctx, group.requiredPermission, {
      attributes: { confidentiality: group.confidentiality, view: 'full' },
    })) &&
    (group.confidentiality !== 'restricted_pii' ||
      (await authz.can(ctx, PII_SEARCH_PERMISSION, {
        attributes: {
          purpose: 'search',
          reasonCode: 'search_restricted_entry',
          confidentiality: group.confidentiality,
        },
      })));
  if (full) return 'full';
  if (group.confidentiality === 'restricted_pii') return 'none';
  const meta =
    (await authz.can(ctx, SEARCH_PERMISSION, { attributes: { ...base, view: 'metadata' } })) &&
    (await authz.can(ctx, group.requiredPermission, {
      attributes: { confidentiality: group.confidentiality, view: 'metadata' },
    }));
  return meta ? 'metadata' : 'none';
}

/** Groupes autorisés parmi ceux de l'index. */
export async function allowedGroups(
  authz: Pick<AuthzService, 'can'>,
  ctx: RequestContext,
  groups: readonly AccessGroup[],
): Promise<AllowedGroup[]> {
  const out: AllowedGroup[] = [];
  for (const g of groups) {
    const level = await accessLevel(authz, ctx, g);
    if (level !== 'none') out.push({ ...g, level });
  }
  return out;
}
