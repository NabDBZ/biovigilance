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

export function saveSignContext(challengeId: string, context: SignContext): void {
  try {
    sessionStorage.setItem(key(challengeId), JSON.stringify(context));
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
