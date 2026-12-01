/**
 * Sessions de l'API : jeton opaque (256 bits) dans un cookie HttpOnly ; le stockage ne garde que
 * son empreinte SHA-256. Rotation du jeton à la connexion (anti-fixation) puis périodiquement.
 * Implémentation en mémoire (un seul processus) ; un adaptateur Redis viendra pour plusieurs
 * instances (lot M0-12, avec l'expiration d'inactivité paramétrable).
 *
 * @packageDocumentation
 */
import { randomUUID } from 'node:crypto';
import { randomToken, sha256Hex } from './pkce.js';
import type { AuthorizationRequest } from './types.js';

/** Session ouverte. */
export interface SessionRecord {
  /** Identifiant public de la session (journal des connexions, audit), distinct du jeton. */
  id: string;
  userId: string;
  issuer: string;
  subject: string;
  createdAt: Date;
  lastSeenAt: Date;
  rotatedAt: Date;
  /** Contexte d'authentification de la connexion (préparation de M0-25). */
  authTime: Date;
  amr: string[];
  mfa: boolean;
  idpSessionId?: string;
}

/** Stockage des sessions et des connexions en cours. */
export interface SessionStore {
  create(record: Omit<SessionRecord, 'id'>): Promise<{ token: string; session: SessionRecord }>;
  /** Session d'un jeton (sans effet de bord). */
  find(token: string): Promise<SessionRecord | undefined>;
  /** Remplace le jeton d'une session ; l'ancien devient invalide. */
  rotate(token: string, at: Date): Promise<string | undefined>;
  touch(token: string, at: Date): Promise<void>;
  destroy(token: string): Promise<SessionRecord | undefined>;
  /** Ferme toutes les sessions d'un utilisateur (désactivation). */
  destroyForUser(userId: string): Promise<SessionRecord[]>;
  /** Connexion en cours (état OIDC), à usage unique. */
  savePending(request: AuthorizationRequest & { returnTo: string }): Promise<void>;
  takePending(state: string): Promise<(AuthorizationRequest & { returnTo: string }) | undefined>;
}

/** Durée de vie d'une connexion en cours (10 minutes). */
export const PENDING_LOGIN_TTL_MS = 10 * 60_000;

/** Sessions en mémoire. */
export class InMemorySessionStore implements SessionStore {
  private readonly byHash = new Map<string, SessionRecord>();
  private readonly pending = new Map<string, AuthorizationRequest & { returnTo: string }>();

  constructor(private readonly now: () => Date = () => new Date()) {}

  async create(record: Omit<SessionRecord, 'id'>) {
    const token = randomToken();
    const session = { ...record, id: randomUUID() };
    this.byHash.set(sha256Hex(token), session);
    return { token, session };
  }

  async find(token: string) {
    return this.byHash.get(sha256Hex(token));
  }

  async rotate(token: string, at: Date) {
    const h = sha256Hex(token);
    const s = this.byHash.get(h);
    if (!s) return undefined;
    this.byHash.delete(h);
    const next = randomToken();
    this.byHash.set(sha256Hex(next), { ...s, rotatedAt: at, lastSeenAt: at });
    return next;
  }

  async touch(token: string, at: Date) {
    const s = this.byHash.get(sha256Hex(token));
    if (s) s.lastSeenAt = at;
  }

  async destroy(token: string) {
    const h = sha256Hex(token);
    const s = this.byHash.get(h);
    this.byHash.delete(h);
    return s;
  }

  async destroyForUser(userId: string) {
    const out: SessionRecord[] = [];
    for (const [h, s] of this.byHash) {
      if (s.userId === userId) {
        this.byHash.delete(h);
        out.push(s);
      }
    }
    return out;
  }

  async savePending(request: AuthorizationRequest & { returnTo: string }) {
    const limit = this.now().getTime() - PENDING_LOGIN_TTL_MS;
    for (const [k, v] of this.pending) if (v.createdAt.getTime() < limit) this.pending.delete(k);
    this.pending.set(sha256Hex(request.state), request);
  }

  async takePending(state: string) {
    const h = sha256Hex(state);
    const p = this.pending.get(h);
    this.pending.delete(h);
    if (!p || p.createdAt.getTime() < this.now().getTime() - PENDING_LOGIN_TTL_MS) return undefined;
    return p;
  }
}
