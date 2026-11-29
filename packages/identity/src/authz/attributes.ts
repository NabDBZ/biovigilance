/**
 * Attributs de ressource lus par les politiques ABAC de M0 (M0 §4.1-4.2).
 *
 * **Contrôle en deux temps.** La garde d'un endpoint ne connaît pas encore la ressource : elle
 * appelle `can()` avec {@link ENDPOINT_CHECK}. À ce stade, les conditions ◐ propres à une ressource
 * sont réputées satisfaisables (le rôle peut atteindre l'endpoint) ; le service doit ensuite
 * appeler `assert()` avec la ressource et ses attributs. Une ressource **absente** (ni entité ni
 * attributs, hors {@link ENDPOINT_CHECK}) refuse toute condition ◐ : refus par défaut.
 *
 * Attributs reconnus (aucune PII ; identifiants, codes, booléens) :
 * - `roleCode`, `assigneeId`, `requestedBy` : demandes et approbations (rôles, paramètres) ;
 * - `authorId` : auteur de la version (séparation des tâches) ;
 * - `ownerUserIds` : utilisateurs propriétaires ou intervenants de l'entité (« ses entités ») ;
 * - `domain` : `rsd`, `pv`, `privacy_incident`, `regulatory`, `medical_assessment` ;
 * - `includePii`, `view` (`metadata` | `content`), `confidentiality`, `signedOnly`,
 *   `versionSigned`, `format`, `purpose`, `reasonCode`, `writtenRequestApprovedBy`,
 *   `qaApprovedBy`, `referentialKind`, `action`, `module`, `productId`.
 *
 * @packageDocumentation
 */
import type { Actor, EntityRef, JsonValue } from '@biovigil/contracts';

/** Entrée d'une politique. */
export interface PolicyInput {
  actor: Actor;
  entity?: EntityRef;
  attributes?: Record<string, JsonValue>;
}

/** Attribut posé par la garde d'un endpoint (contrôle avant la ressource). */
export const AUTHZ_STAGE_ATTRIBUTE = 'authzStage';

/** Ressource du contrôle d'endpoint (garde). */
export const ENDPOINT_CHECK = Object.freeze({
  attributes: Object.freeze({ [AUTHZ_STAGE_ATTRIBUTE]: 'endpoint' }) as Record<string, JsonValue>,
});

/** Vrai si le contrôle est celui de la garde (ressource pas encore connue). */
export function isEndpointCheck(input: Pick<PolicyInput, 'attributes'>): boolean {
  return input.attributes?.[AUTHZ_STAGE_ATTRIBUTE] === 'endpoint';
}

/** Attribut chaîne (ou `undefined`). */
export function str(input: Pick<PolicyInput, 'attributes'>, key: string): string | undefined {
  const v = input.attributes?.[key];
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

/** Attribut booléen (ou `undefined`). */
export function bool(input: Pick<PolicyInput, 'attributes'>, key: string): boolean | undefined {
  const v = input.attributes?.[key];
  return typeof v === 'boolean' ? v : undefined;
}

/** Attribut liste de chaînes (vide si absent). */
export function strList(input: Pick<PolicyInput, 'attributes'>, key: string): string[] {
  const v = input.attributes?.[key];
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}
