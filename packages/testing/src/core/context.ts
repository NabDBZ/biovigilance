/**
 * Fabriques d'acteurs et de `RequestContext` synthétiques pour les tests.
 *
 * @packageDocumentation
 */
import type { Actor, Locale, RequestContext, TxClient, UUID } from '@biovigil/contracts';
import { PermissionCatalog } from '../authz/catalog.js';

/** Identifiant de l'acteur système des simulacres (consommateurs d'événements, tâches). */
export const SYSTEM_ACTOR_ID = '00000000-0000-7000-8000-000000000001' as UUID;

/** Identifiant de l'utilisateur synthétique par défaut. */
export const DEFAULT_TEST_USER_ID = '0190a000-0000-7000-8000-00000000a001' as UUID;

/** Rôles de l'acteur par défaut des simulacres. */
export const DEFAULT_TEST_ROLES = ['pv_head'] as const;

/** Entrée d'une fabrique d'acteur : permissions calculées depuis les rôles si absentes. */
export interface ActorInput {
  kind?: Actor['kind'];
  id?: UUID;
  onBehalfOf?: UUID;
  sessionId?: string;
  roles?: string[];
  /** Permissions explicites (remplacent celles des rôles). */
  permissions?: Iterable<string>;
  /** Permissions ajoutées à celles des rôles. */
  extraPermissions?: Iterable<string>;
}

const defaultCatalog = new PermissionCatalog();

/** Acteur système (aucun rôle, aucune permission). */
export function systemActor(): Actor {
  return { kind: 'system', id: SYSTEM_ACTOR_ID, roles: [], permissions: new Set() };
}

/** Construit un acteur ; les permissions viennent des rôles (catalogue M0 + manifestes). */
export function makeActor(
  input: ActorInput = {},
  catalog: PermissionCatalog = defaultCatalog,
): Actor {
  const roles = input.roles ?? [...DEFAULT_TEST_ROLES];
  const permissions = new Set(
    input.permissions !== undefined ? input.permissions : catalog.permissionsForRoles(roles),
  );
  for (const p of input.extraPermissions ?? []) permissions.add(p);
  return {
    kind: input.kind ?? 'user',
    id: input.id ?? DEFAULT_TEST_USER_ID,
    ...(input.onBehalfOf ? { onBehalfOf: input.onBehalfOf } : {}),
    ...(input.sessionId ? { sessionId: input.sessionId } : {}),
    roles: [...roles],
    permissions,
  };
}

/** Entrée d'une fabrique de contexte. */
export interface ContextInput {
  actor?: Actor | ActorInput;
  locale?: Locale;
  correlationId?: string;
  tx?: TxClient;
}

/** Vrai si la valeur est déjà un `Actor` complet (permissions sous forme de `Set`). */
export function isActor(a: Actor | ActorInput): a is Actor {
  return (
    a.permissions instanceof Set &&
    typeof a.kind === 'string' &&
    typeof a.id === 'string' &&
    Array.isArray(a.roles)
  );
}

let correlationCounter = 0;

/** Construit un `RequestContext` synthétique. */
export function makeContext(
  input: ContextInput = {},
  catalog: PermissionCatalog = defaultCatalog,
): RequestContext {
  const actor =
    input.actor && isActor(input.actor) ? input.actor : makeActor(input.actor ?? {}, catalog);
  return {
    actor,
    locale: input.locale ?? 'fr',
    correlationId: input.correlationId ?? `test-${++correlationCounter}`,
    ...(input.tx ? { tx: input.tx } : {}),
  };
}
