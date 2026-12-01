/**
 * Signature électronique depuis les écrans de M6 : le défi est créé par l'endpoint de M6 (le
 * serveur calcule l'instantané), le contexte est gardé le temps de la réauthentification (IdP,
 * MFA) et le retour `/submissions/sign/callback` appelle l'endpoint de signature de M6 avec la
 * preuve `EsignProof` (même mécanisme que M1 ; demande de contrat
 * `2026-11-30-m6-esign-retour-module` : préfixe `/submissions/` de la liste blanche de retour).
 *
 * @packageDocumentation
 */
import { saveSignContext, signStorageIds } from '../../(core)/documents/_lib/sign-context';

/** Ce que la signature en cours doit faire au retour. */
export type M6SignIntent =
  | { kind: 'package'; packageId: string }
  | { kind: 'reconciliation'; reconciliationId: string };

const key = (challengeId: string) => `biovigil.m6.sign.${challengeId}`;

/** Garde l'intention et part vers l'IdP. */
export function startM6Signature(
  challenge: { challengeId: string; reauthUrl: string; meaning: string },
  intent: M6SignIntent,
  locale: string,
  go: (url: string) => void = (url) => window.location.assign(url),
): void {
  try {
    // Sous le défi et sous le `state` OIDC que la page de retour reçoit.
    for (const id of signStorageIds(challenge.challengeId, challenge.reauthUrl)) {
      sessionStorage.setItem(key(id), JSON.stringify(intent));
    }
  } catch {
    // Stockage indisponible : le retour affichera une erreur sans signer.
  }
  saveSignContext(
    challenge.challengeId,
    {
      documentId: '',
      versionId: '',
      meaning: challenge.meaning as never,
      locale,
      returnTo: '/submissions/sign/callback',
    },
    challenge.reauthUrl,
  );
  go(challenge.reauthUrl);
}

/** Intention d'une signature en cours (retour de l'IdP). */
export function readM6SignIntent(challengeId: string): M6SignIntent | undefined {
  try {
    const raw = sessionStorage.getItem(key(challengeId));
    if (raw) return JSON.parse(raw) as M6SignIntent;
  } catch {
    // ignoré
  }
  return undefined;
}

/** Oublie l'intention une fois la signature faite. */
export function clearM6SignIntent(challengeId: string): void {
  try {
    sessionStorage.removeItem(key(challengeId));
  } catch {
    // ignoré
  }
}
