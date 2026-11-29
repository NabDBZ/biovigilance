/**
 * Fabrique du module M7 (qualité, validation, Loi 25) pour l'assemblage de l'API.
 *
 * Exige les services de plateforme de M0 (audit, bus, autorisation, esign) : sans eux, le module
 * n'est pas monté (avertissement), jamais partiellement. Le dépôt est PostgreSQL
 * (`PrismaM7Store`). Lecture des versions de documents : `DocumentService.getVersion` de M0
 * (DECISIONS_2026-11-29b) ; sans service documentaire monté, le port répond « inconnu », ce qui
 * refuse toute signature de VSR (valeur prudente : la barrière de déploiement reste fermée).
 *
 * @packageDocumentation
 */
import { BiovigilError, CORE_SERVICE_TOKENS, type TxClient, type UUID } from '@biovigil/contracts';
import type {
  AuditService,
  AuthzService,
  Clock,
  DeadlineService,
  DocumentService,
  EsignService,
  PiiCrypto,
  EventBus,
  SettingsService,
} from '@biovigil/contracts';
import { M7_ROUTES } from '@biovigil/contracts/m7';
import { M7_API_MANIFEST } from '../m7-quality/common/manifest.js';
import type { M7Platform, M7TransactionRunner } from '../m7-quality/common/platform.js';
import { M7QualityModule } from '../m7-quality/m7-quality.module.js';
import { PrismaM7Store } from '../m7-quality/store/prisma-store.js';
import type { BusinessModuleFactory } from './index.js';

/** Fabrique de M7. */
export const m7Module: BusinessModuleFactory = (ctx) => {
  if (!ctx.platformMounted) {
    ctx.warn('M7 non monté : services de plateforme (audit, bus, esign) indisponibles');
    return undefined;
  }
  const t = CORE_SERVICE_TOKENS;
  const db = ctx.db;
  const clock: Clock = { now: () => new Date() };
  const transactions: M7TransactionRunner = {
    run: (rctx, fn) =>
      db.$transaction((tx) => fn({ ...rctx, tx: tx as unknown as TxClient }), { timeout: 30_000 }),
  };
  /** Sans esign monté : toute signature est refusée (VSR, qualification). */
  const noEsign = new Proxy({} as EsignService, {
    get: () => async () => {
      throw new BiovigilError('INVALID_STATE', 'm7.errors.esign_unavailable');
    },
  });
  /** Sans moteur d'échéances : toute écriture qui planifie une échéance est refusée (prudent). */
  const noDeadlines = new Proxy({} as DeadlineService, {
    get: () => async () => {
      throw new BiovigilError('INVALID_STATE', 'm7.errors.deadlines_unavailable');
    },
  });
  const noPii = new Proxy({} as PiiCrypto, {
    get: () => async () => {
      throw new BiovigilError('INVALID_STATE', 'm7.errors.pii_unavailable');
    },
  });
  const noSessions = new Proxy({} as M7Platform['inspectionSessions'], {
    get: () => async () => {
      throw new BiovigilError('INVALID_STATE', 'm7.errors.session_delegation_failed');
    },
  });
  return {
    manifest: M7_API_MANIFEST,
    routes: M7_ROUTES,
    nestModule: M7QualityModule.forRoot({
      store: new PrismaM7Store(db),
      platform: {
        inject: [
          t.audit,
          t.events,
          t.authz,
          { token: t.esign, optional: true },
          { token: t.settings, optional: true },
          { token: t.documents, optional: true },
          { token: t.deadlines, optional: true },
          { token: t.pii, optional: true },
        ] as unknown as string[],
        useFactory: ((
          audit: AuditService,
          events: EventBus,
          authz: AuthzService,
          esign: EsignService | undefined,
          settings: SettingsService | undefined,
          documents: DocumentService | undefined,
          deadlines: DeadlineService | undefined,
          pii: PiiCrypto | undefined,
        ): M7Platform => ({
          clock,
          transactions,
          audit,
          events,
          authz,
          esign: esign ?? noEsign,
          deadlines: deadlines
            ? ((deadlines as { forModule?: (m: 'm7') => DeadlineService }).forModule?.('m7') ??
              deadlines)
            : noDeadlines,
          settings: settings ?? { flag: async () => true },
          /** Sans chiffrement de M0 : aucun champ PII n'est écrit (incidents refusés). */
          pii: pii ?? noPii,
          /**
           * Sessions d'inspection de M0 (INT-08) : aucun service n'est encore exposé par M0 aux
           * modules ; l'ouverture est refusée (prudent) jusqu'à la demande
           * `2026-11-29-m7-sessions-inspection`.
           */
          inspectionSessions: noSessions,
          directory: {
            /** Rôles attribués et en vigueur (M0) ; demande `2026-11-29-m7-annuaire-roles`. */
            usersWithRole: async (role) => {
              const now = new Date();
              const rows = await db.userRoleAssignment.findMany({
                where: {
                  roleCode: role,
                  revokedAt: null,
                  validFrom: { lte: now },
                  OR: [{ validTo: null }, { validTo: { gt: now } }],
                  user: { status: 'active' },
                },
                select: { userId: true },
              });
              return [...new Set(rows.map((r) => r.userId as UUID))];
            },
          },
          documents: {
            getVersion: async (rctx, id) => {
              if (!documents) return undefined;
              try {
                return await documents.getVersion(rctx, id);
              } catch (e) {
                if (e instanceof BiovigilError && e.code === 'NOT_FOUND') return undefined;
                throw e;
              }
            },
          },
        })) as (...deps: never[]) => M7Platform,
      },
    }),
  };
};
