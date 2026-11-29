/**
 * Fabrique du module M7 (qualité, validation, Loi 25) pour l'assemblage de l'API.
 *
 * Exige les services de plateforme de M0 (audit, bus, autorisation, esign) : sans eux, le module
 * n'est pas monté (avertissement), jamais partiellement. Le dépôt est PostgreSQL
 * (`PrismaM7Store`). Lecture des versions de documents : le contrat `DocumentService` n'expose
 * pas encore `getVersion` (demande `2026-11-29-m7-vsr-version`) ; d'ici là le port répond
 * « inconnu », ce qui refuse toute signature de VSR (valeur prudente : la barrière de
 * déploiement reste fermée).
 *
 * @packageDocumentation
 */
import { BiovigilError, CORE_SERVICE_TOKENS, type TxClient } from '@biovigil/contracts';
import type {
  AuditService,
  AuthzService,
  Clock,
  EsignService,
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
        ] as unknown as string[],
        useFactory: ((
          audit: AuditService,
          events: EventBus,
          authz: AuthzService,
          esign: EsignService | undefined,
          settings: SettingsService | undefined,
        ): M7Platform => ({
          clock,
          transactions,
          audit,
          events,
          authz,
          esign: esign ?? noEsign,
          settings: settings ?? { flag: async () => true },
          documents: { getVersion: async () => undefined },
        })) as (...deps: never[]) => M7Platform,
      },
    }),
  };
};
