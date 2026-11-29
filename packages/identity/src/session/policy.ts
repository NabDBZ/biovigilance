/**
 * Politique de session (lot M0-12 ; REQ-M0-009, REQ-M0-014, REQ-M0-015 ; QO-61) :
 *
 * - inactivité paramétrable (`session.idle_timeout_minutes`, **15 min par défaut**, valeur
 *   prudente à confirmer par Biomed), bornée à [1, 60] min : une valeur absente, illisible ou hors
 *   bornes donne la valeur prudente ; la reprise exige une authentification complète ;
 * - MFA obligatoire pour tout compte humain (claim configurable : `amr` ou contexte
 *   d'authentification `acrs` d'Entra ID, `MfaPolicy`) ;
 * - verrouillage après 5 échecs en 15 min ({@link DEFAULT_LOCKOUT_POLICY}) ;
 * - journal `auth_events` (connexions, échecs, MFA absente, expirations, verrouillages).
 *
 * @packageDocumentation
 */
import type { SettingsService } from '@biovigil/contracts';
import type { OidcLoginOptions } from '../oidc/index.js';
import { DEFAULT_LOCKOUT_POLICY, type LoginLockout } from './lockout.js';

/** Inactivité par défaut (REQ-M0-014, QO-61), en minutes. */
export const DEFAULT_IDLE_TIMEOUT_MINUTES = 15;
/** Bornes acceptées pour le paramètre d'inactivité, en minutes. */
export const IDLE_TIMEOUT_BOUNDS_MINUTES = { min: 1, max: 60 } as const;

/** Inactivité effective (ms) à partir d'une valeur de paramètre. */
export function idleTimeoutMs(minutes: unknown): number {
  const ok =
    typeof minutes === 'number' &&
    Number.isFinite(minutes) &&
    minutes >= IDLE_TIMEOUT_BOUNDS_MINUTES.min &&
    minutes <= IDLE_TIMEOUT_BOUNDS_MINUTES.max;
  return (ok ? minutes : DEFAULT_IDLE_TIMEOUT_MINUTES) * 60_000;
}

/** Lecteur de l'inactivité depuis les paramètres (relu à chaque requête). */
export function idleTimeoutFromSettings(
  settings?: Pick<SettingsService, 'get'>,
): () => Promise<number> {
  return async () => {
    if (!settings) return idleTimeoutMs(undefined);
    const v = await settings.get('session.idle_timeout_minutes').catch(() => undefined);
    return idleTimeoutMs(v);
  };
}

/** Options de `OidcLoginService` pour la politique de session de M0-12. */
export function sessionPolicyOptions(input: {
  settings?: Pick<SettingsService, 'get'>;
  lockout: LoginLockout;
}): Pick<OidcLoginOptions, 'requireMfa' | 'idleTimeout' | 'lockout'> {
  return {
    // Jamais désactivable par paramètre : MFA obligatoire pour tout compte humain (REQ-M0-009).
    requireMfa: true,
    idleTimeout: idleTimeoutFromSettings(input.settings),
    lockout: input.lockout,
  };
}

export { DEFAULT_LOCKOUT_POLICY };
