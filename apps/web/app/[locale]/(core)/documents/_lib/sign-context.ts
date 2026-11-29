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
