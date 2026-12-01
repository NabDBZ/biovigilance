/**
 * Journal des connexions `auth_events` (REQ-M0-015, ajout seulement) : succès, échecs, MFA
 * absente, déconnexion, expiration, avec l'heure et la durée de session. Aucune PII dans `detail`
 * (codes seulement) ; un utilisateur inconnu est désigné par l'empreinte HMAC de son identifiant
 * IdP (`subject_hash`).
 *
 * @packageDocumentation
 */
import { createHmac, createHash } from 'node:crypto';
import { isIP } from 'node:net';
import type { Prisma, PrismaClient } from '@prisma/client';

/** Types d'événements (énumération `AuthEventType`). */
export type AuthEventKind =
  | 'login_success'
  | 'login_failure'
  | 'logout'
  | 'session_timeout'
  | 'reauth_success'
  | 'reauth_failure'
  | 'mfa_missing'
  | 'token_refresh_failure';

/** Contexte réseau de la requête. */
export interface RequestMeta {
  ip?: string;
  userAgent?: string;
}

/** Entrée du journal. */
export interface AuthEventInput extends RequestMeta {
  type: AuthEventKind;
  at: Date;
  userId?: string;
  subjectHash?: string;
  sessionId?: string;
  sessionDurationSec?: number;
  /** Codes seulement (motif, MFA, méthodes d'authentification). */
  detail?: Record<string, string | number | boolean | string[]>;
}

/** Empreinte d'un identifiant IdP inconnu (HMAC si une clé est configurée). */
export function subjectHash(issuer: string, subject: string, key?: string): string {
  const material = `${issuer}|${subject}`;
  return key
    ? createHmac('sha256', key).update(material).digest('hex')
    : createHash('sha256').update(material).digest('hex');
}

/** Écrit un événement du journal des connexions. */
export async function recordAuthEvent(
  db: PrismaClient | Prisma.TransactionClient,
  input: AuthEventInput,
): Promise<void> {
  await db.authEvent.create({
    data: {
      type: input.type,
      at: input.at,
      userId: input.userId ?? null,
      subjectHash: input.subjectHash ?? null,
      sessionId: input.sessionId ?? null,
      ipAddress: input.ip && isIP(input.ip) ? input.ip : null,
      userAgent: input.userAgent ? input.userAgent.slice(0, 300) : null,
      sessionDurationSec: input.sessionDurationSec ?? null,
      ...(input.detail ? { detail: input.detail } : {}),
    },
  });
}
