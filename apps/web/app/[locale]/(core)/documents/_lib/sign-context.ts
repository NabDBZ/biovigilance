/**
 * Contexte d'une signature en cours, gardé dans le `sessionStorage` du navigateur le temps de la
 * réauthentification (aller-retour vers l'IdP) : document, version, signification et langue de
 * l'interface. Aucun secret : le défi est à usage unique et lié à l'utilisateur côté serveur.
 */
import type { SignatureMeaning } from '@biovigil/contracts';

export interface SignContext {
  documentId: string;
  versionId: string;
  meaning: SignatureMeaning;
  locale: string;
  /**
   * Page de retour d'un module métier (chemin sans langue, ex. `/pv/sign/callback`) : l'adresse de
   * retour de l'IdP est unique ; le retour documentaire y renvoie `state` et `code` sans les
   * consommer (demande 2026-11-29-m1-esign-retour-module, décision 2026-11-29b « A »). Chemin
   * relatif interne seulement : voir {@link safeReturnTo}.
   */
  returnTo?: string;
}

/**
 * Préfixes internes autorisés pour `returnTo` (liste blanche, décision 2026-11-29b). Un module
 * dont un écran signe ajoute ici le préfixe de son groupe d'écrans.
 */
export const RETURN_TO_PREFIXES: readonly string[] = ['/pv/', '/documents/', '/submissions/'];

/** Langues de l'interface acceptées en tête de l'adresse de retour. */
const LOCALES = ['fr', 'en'] as const;

/**
 * Adresse de retour sûre `/{locale}{returnTo}` ou `undefined` : chemin relatif interne seulement
 * (jamais d'URL absolue, de schéma, de `//`, de `..`, de requête ni de fragment), préfixe de la
 * liste blanche, langue connue.
 */
export function safeReturnTo(locale: string, returnTo: string | undefined): string | undefined {
  if (!returnTo || !(LOCALES as readonly string[]).includes(locale)) return undefined;
  if (!/^\/[a-z0-9/-]+$/.test(returnTo)) return undefined;
  if (returnTo.includes('//') || returnTo.split('/').some((seg) => seg === '..' || seg === '.')) {
    return undefined;
  }
  if (!RETURN_TO_PREFIXES.some((p) => returnTo.startsWith(p))) return undefined;
  return `/${locale}${returnTo}`;
}

const key = (challengeId: string) => `biovigil.esign.${challengeId}`;

/**
 * Paramètre `state` de l'adresse de l'IdP (`reauthUrl`). L'IdP renvoie ce `state` OIDC, tiré au
 * hasard par le serveur, et non l'identifiant du défi : le contexte gardé sous le seul
 * `challengeId` était introuvable au retour (langue perdue, retour de module ignoré).
 */
export function reauthState(reauthUrl: string | undefined): string | undefined {
  if (!reauthUrl) return undefined;
  try {
    return new URL(reauthUrl).searchParams.get('state') || undefined;
  } catch {
    return undefined;
  }
}

/** Clés sous lesquelles garder l'état d'une signature : défi et `state` OIDC du retour. */
export function signStorageIds(challengeId: string, reauthUrl?: string): string[] {
  const state = reauthState(reauthUrl);
  return state && state !== challengeId ? [challengeId, state] : [challengeId];
}

/**
 * Garde le contexte sous l'identifiant du défi et, si `reauthUrl` est fourni, sous le `state`
 * OIDC que la page de retour reçoit.
 */
export function saveSignContext(
  challengeId: string,
  context: SignContext,
  reauthUrl?: string,
): void {
  try {
    for (const id of signStorageIds(challengeId, reauthUrl)) {
      sessionStorage.setItem(key(id), JSON.stringify(context));
    }
  } catch {
    // Stockage indisponible : le retour affichera le résultat sans lien vers le document.
  }
}

export function readSignContext(challengeId: string): SignContext | undefined {
  try {
    const raw = sessionStorage.getItem(key(challengeId));
    return raw ? (JSON.parse(raw) as SignContext) : undefined;
  } catch {
    return undefined;
  }
}

export function clearSignContext(challengeId: string): void {
  try {
    sessionStorage.removeItem(key(challengeId));
  } catch {
    // ignoré
  }
}
