/**
 * Accès en lecture aux paramètres, aux flags et aux destinataires (tables `settings`,
 * `feature_flags`, `users`, `user_role_assignments`, `roles`), utilisable dans une transaction.
 *
 * - Un flag absent vaut sa **valeur prudente** : `false`, sauf les flags de séparation des
 *   tâches (`sod.*`, `true`) (`CLAUDE.md` §7 ; M0 §4.1).
 * - Un destinataire `role` désigne les utilisateurs **actifs** ayant une assignation en vigueur
 *   (non révoquée, dans sa période de validité, approuvée si le rôle est privilégié).
 *
 * @packageDocumentation
 */
import type { Prisma } from '@prisma/client';
import {
  type JsonValue,
  type Recipient,
  type RequestContext,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';

/** Client Prisma ou client de transaction. */
export type Db = Prisma.TransactionClient;

/** Client de transaction Prisma d'un contexte (type opaque côté contrats). */
export function txOf(ctx: RequestContext & { tx: TxClient }): Db {
  return ctx.tx as unknown as Db;
}

/** Lecture des flags (sous-ensemble de `SettingsService`). */
export interface FlagReader {
  flag(key: string): Promise<boolean>;
}

/** Valeur prudente d'un flag absent. */
export function prudentFlagDefault(key: string): boolean {
  return key.startsWith('sod.');
}

/** Paramètres et flags lus en base. */
export class PrismaSettingsReader implements FlagReader {
  constructor(private readonly db: Db) {}

  async flag(key: string): Promise<boolean> {
    const row = await this.db.featureFlag.findUnique({ where: { key } });
    return row ? row.enabled : prudentFlagDefault(key);
  }

  /** Valeur d'un paramètre, ou `fallback` s'il est absent. */
  async get<T extends JsonValue>(key: string, fallback: T): Promise<T> {
    const row = await this.db.setting.findUnique({ where: { key } });
    return row ? (row.value as T) : fallback;
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Identifiants UUID d'une valeur de paramètre (`UUID[]` ou `{userIds: UUID[]}`). */
export function uuidsOf(value: unknown): UUID[] {
  const list = Array.isArray(value)
    ? value
    : value && typeof value === 'object' && Array.isArray((value as { userIds?: unknown }).userIds)
      ? (value as { userIds: unknown[] }).userIds
      : [];
  return list.filter((v): v is UUID => typeof v === 'string' && UUID_RE.test(v));
}

/** Destinataire dont `owner` a été remplacé par l'utilisateur ou le rôle propriétaire. */
export type ResolvedRecipient = Exclude<Recipient, { owner: true }>;

/** Remplace `{owner: true}` par le propriétaire de l'échéance (utilisateur, sinon rôle). */
export function substituteOwner(
  recipients: readonly Recipient[],
  owner: { userId?: string | null; role?: string | null },
): ResolvedRecipient[] {
  const out: ResolvedRecipient[] = [];
  for (const r of recipients) {
    if ('owner' in r) {
      if (owner.userId) out.push({ userId: owner.userId as UUID });
      else if (owner.role) out.push({ role: owner.role });
    } else {
      out.push(r);
    }
  }
  return out;
}

/** Résout des destinataires en identifiants d'utilisateurs actifs (dédoublonnés, triés). */
export class PrismaRecipientResolver {
  constructor(private readonly now: () => Date = () => new Date()) {}

  async resolve(db: Db, recipients: readonly Recipient[]): Promise<UUID[]> {
    const ids = new Set<string>();
    const roles = new Set<string>();
    for (const r of recipients) {
      if ('userId' in r) ids.add(r.userId);
      else if ('role' in r) roles.add(r.role);
      else if ('oncall' in r) {
        const row = await db.setting.findUnique({ where: { key: r.oncall } });
        for (const id of uuidsOf(row?.value)) ids.add(id);
      }
      // `{owner: true}` non substitué : aucun destinataire (voir `substituteOwner`).
    }
    if (roles.size > 0) {
      const now = this.now();
      const rows = await db.userRoleAssignment.findMany({
        where: {
          roleCode: { in: [...roles] },
          revokedAt: null,
          validFrom: { lte: now },
          OR: [{ validTo: null }, { validTo: { gt: now } }],
        },
        select: { userId: true, approvedBy: true, role: { select: { privileged: true } } },
      });
      for (const a of rows) {
        if (a.role.privileged && !a.approvedBy) continue;
        ids.add(a.userId);
      }
    }
    if (ids.size === 0) return [];
    const valid = [...ids].filter((id) => UUID_RE.test(id));
    const active = await db.user.findMany({
      where: { id: { in: valid }, status: 'active', deactivatedAt: null },
      select: { id: true },
    });
    return active.map((u) => u.id as UUID).sort();
  }
}
