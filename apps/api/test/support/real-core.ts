/**
 * Services transverses réels pour les tests sur base (lots M0-42 et M0-46) : audit chaîné
 * (`AuditRecorder`, clé de chiffrement locale éphémère) et bus à outbox (`PrismaEventBus`).
 * Données synthétiques seulement.
 */
import { randomBytes } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import {
  BiovigilError,
  type AuditService,
  type EntityTypeDef,
  type RoleCode,
  type UUID,
} from '@biovigil/contracts';
import { AuditRecorder, StaticEntityTypeRegistry } from '@biovigil/audit';
import { PrismaEventBus } from '@biovigil/events';
import {
  EnvelopeEncryption,
  EnvelopePiiJsonSealer,
  LocalKeyProvider,
  SqlDataKeyStore,
  type SqlClient,
} from '@biovigil/security';

/** Audit réel (écriture) ; les autres opérations ne sont pas utilisées par ces tests. */
export function realAudit(entityTypes: readonly EntityTypeDef[]): AuditService {
  const keys = new LocalKeyProvider({ 'kek-test': new Uint8Array(randomBytes(32)) }, 'kek-test');
  const registry = new StaticEntityTypeRegistry(entityTypes);
  const unsupported = () => {
    throw new BiovigilError('INVALID_STATE', 'errors.tests.unsupported');
  };
  const record: AuditService['record'] = (ctx, input) => {
    const sql = ctx.tx as unknown as SqlClient;
    const encryption = new EnvelopeEncryption({ keys, store: new SqlDataKeyStore(sql) });
    return new AuditRecorder({
      entityTypes: registry,
      sealer: new EnvelopePiiJsonSealer(encryption),
    }).record(ctx, input);
  };
  return {
    record,
    query: unsupported,
    history: unsupported,
    verifyChain: unsupported,
  } as unknown as AuditService;
}

/** Bus réel (outbox), sans manifeste chargé. */
export function realBus(prisma: PrismaClient): PrismaEventBus {
  return new PrismaEventBus({ prisma, manifests: [] });
}

/** Utilisateur synthétique actif, avec des rôles en base (approuvés). */
export async function userWithRoles(prisma: PrismaClient, roles: RoleCode[]): Promise<UUID> {
  const n = randomBytes(4).toString('hex');
  const u = await prisma.user.create({
    data: {
      oidcIssuer: 'https://idp.example.test/synthetique',
      oidcSubject: `synthetic-${n}`,
      email: `api.${n}@example.test`,
      displayName: `Utilisateur fictif ${n}`,
      status: 'active',
    },
  });
  for (const roleCode of roles) {
    await prisma.userRoleAssignment.create({
      data: {
        userId: u.id,
        roleCode,
        validFrom: new Date('2026-11-01T00:00:00Z'),
        requestedBy: u.id,
        approvedBy: '019acb00-0000-7000-8000-0000000fffff',
      },
    });
  }
  return u.id as UUID;
}
