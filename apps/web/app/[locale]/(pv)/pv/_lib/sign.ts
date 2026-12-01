/**
 * Signature électronique depuis les écrans de M1 : le défi est créé par l'endpoint de M1 (le
 * serveur calcule l'instantané), le contexte est gardé le temps de la réauthentification (IdP,
 * MFA) et le retour `/pv/sign/callback` appelle l'endpoint de signature de M1 avec la preuve
 * `EsignProof` (demande 2026-11-29-m1-esign-retour-module).
 *
 * @packageDocumentation
 */
import { saveSignContext } from '../../../(core)/documents/_lib/sign-context';

/** Ce que la signature en cours doit faire au retour. */
export type M1SignIntent =
  | { kind: 'case'; caseId: string; versionNo: number; meaning: 'reviewed' | 'approved' }
  | { kind: 'message'; caseId: string; messageId: string }
  | { kind: 'reconciliation'; caseId: string; reconciliationId: string }
  | {
      kind: 'nullify';
      caseId: string;
      reasonCode: string;
      reason: string;
      masterCaseId?: string;
    };

const key = (challengeId: string) => `biovigil.m1.sign.${challengeId}`;

/** Garde l'intention et part vers l'IdP. */
export function startM1Signature(
  challenge: { challengeId: string; reauthUrl: string; meaning: string },
  intent: M1SignIntent,
  locale: string,
  go: (url: string) => void = (url) => window.location.assign(url),
): void {
  try {
    sessionStorage.setItem(key(challenge.challengeId), JSON.stringify(intent));
  } catch {
    // Stockage indisponible : le retour affichera une erreur sans signer.
  }
  saveSignContext(challenge.challengeId, {
    documentId: '',
    versionId: '',
    meaning: challenge.meaning as never,
    locale,
    returnTo: '/pv/sign/callback',
  });
  go(challenge.reauthUrl);
}

/** Intention d'une signature en cours (retour de l'IdP). */
export function readM1SignIntent(challengeId: string): M1SignIntent | undefined {
  try {
    const raw = sessionStorage.getItem(key(challengeId));
    if (raw) return JSON.parse(raw) as M1SignIntent;
  } catch {
    // ignoré
  }
  return undefined;
}

/** Oublie l'intention une fois la signature faite. */
export function clearM1SignIntent(challengeId: string): void {
  try {
    sessionStorage.removeItem(key(challengeId));
  } catch {
    // ignoré
  }
}
