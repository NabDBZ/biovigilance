'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { CORE_PERMISSIONS } from '@biovigil/contracts';
import { ApiError, apiBaseUrl, documentsApi, type MeView } from '../documents/_lib/api-client';
import { DISPLAY_ONLY_PERMISSIONS, isRole, permissionsForRoles } from './roles';

/**
 * Session de l'utilisateur connecté (défaut n° 1 de la démo D1) : `GET /api/v1/m0/me`, appelé
 * une fois par la coquille avec le témoin HttpOnly de l'API. L'en-tête affiche son nom et ses
 * rôles ; la navigation et les widgets sont filtrés par ses permissions effectives (celles de
 * l'API, complétées par la table provisoire `<module>.nav.view` des rôles). Le contrôle d'accès
 * réel reste fait par l'API.
 */
export type SessionState =
  | { status: 'loading' }
  | { status: 'anonymous' }
  | { status: 'error' }
  | { status: 'ready'; me: MeView; permissions: ReadonlySet<string> };

interface SessionContextValue {
  state: SessionState;
  refresh(): void;
  signOut(): Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

/**
 * Permissions effectives : celles de l'API, plus les permissions d'affichage seulement des rôles
 * (`DISPLAY_ONLY_PERMISSIONS`, sans équivalent dans l'API). La table provisoire des rôles n'ajoute
 * plus de permission réelle : une entrée visible ne mène jamais à un écran refusé (403).
 */
export function effectivePermissions(me: {
  roles: readonly string[];
  permissions: readonly string[];
}): Set<string> {
  const granted = new Set<string>(me.permissions);
  for (const p of permissionsForRoles(me.roles.filter(isRole))) {
    if (DISPLAY_ONLY_PERMISSIONS.has(p)) granted.add(p);
  }
  // Accès sans condition ABAC (◐ de M0 §4.2) : `<permission>:all` si l'un des rôles de la session
  // la détient sans condition (ex. la piste d'audit complète, E14).
  for (const def of CORE_PERMISSIONS) {
    if (!granted.has(def.code)) continue;
    const holders: readonly string[] = def.defaultRoles;
    const conditional: readonly string[] = def.conditionalRoles ?? [];
    if (me.roles.some((r) => holders.includes(r) && !conditional.includes(r))) {
      granted.add(`${def.code}:all`);
    }
  }
  return granted;
}

/** URL de connexion OIDC de l'API (retour sur la page courante). */
export function loginUrl(returnTo: string): string {
  return `${apiBaseUrl()}/api/v1/m0/auth/login?returnTo=${encodeURIComponent(returnTo)}`;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    documentsApi
      .me()
      .then((me) => {
        if (!cancelled) setState({ status: 'ready', me, permissions: effectivePermissions(me) });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const anonymous =
          error instanceof ApiError && (error.status === 401 || error.code === 'UNAUTHENTICATED');
        setState({ status: anonymous ? 'anonymous' : 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, [tick]);

  const refresh = useCallback(() => setTick((n) => n + 1), []);
  const signOut = useCallback(async () => {
    try {
      await fetch(`${apiBaseUrl()}/api/v1/m0/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: { accept: 'application/json' },
      });
    } finally {
      setState({ status: 'anonymous' });
    }
  }, []);

  const value = useMemo(() => ({ state, refresh, signOut }), [state, refresh, signOut]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

/** Session courante (dans la coquille). */
export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession : SessionProvider absent');
  return value;
}

/** Vrai si l'une des permissions est accordée (aucune exigée : toujours vrai). */
export function allows(permissions: ReadonlySet<string>, required: readonly string[]): boolean {
  return required.length === 0 || required.some((p) => permissions.has(p));
}

/**
 * Vrai si le contenu gardé peut être rendu : session ouverte (`ready`) **et** l'une des
 * permissions exigées. Un contenu sans permission exigée (ex. widget des notifications) appelle
 * quand même l'API de l'utilisateur : rien n'est rendu ni appelé sans session (ni pendant son
 * chargement), ce qui évitait « Une erreur est survenue (UNAUTHENTICATED) » à l'accueil déconnecté.
 */
export function gateAllows(state: SessionState, required: readonly string[]): boolean {
  return state.status === 'ready' && allows(state.permissions, required);
}

/** Affiche ses enfants seulement si la session est ouverte et porte l'une des permissions exigées. */
export function PermissionGate({
  required,
  children,
}: {
  required: readonly string[];
  children: ReactNode;
}) {
  const { state } = useSession();
  return gateAllows(state, required) ? <>{children}</> : null;
}
