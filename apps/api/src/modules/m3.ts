/**
 * Fabrique du module métier M3 (veille bibliographique) pour le registre `BUSINESS_MODULES`.
 *
 * Le manifeste de M3 (permissions, règles `M3_*`, événements `literature.*`, abonnements,
 * indicateurs) est toujours enregistré. Les contrôleurs `/api/v1/m3` exigent des services de M0
 * que la coquille ne publie pas encore dans le conteneur (`DeadlineService`, `EsignService`,
 * `TaskService`, horloge, exécuteur de transactions et `SearchRecordService` de DC-M3-03, sans
 * jeton dans `CORE_SERVICE_TOKENS`) : tant qu'ils manquent, la fabrique n'enregistre que le
 * manifeste et l'annonce (jamais de montage partiel silencieux). Demande de contrat :
 * `docs/contract-requests/2026-11-29-m3-montage-api.md`.
 *
 * @packageDocumentation
 */
import { M3_ROUTES } from '@biovigil/contracts/m3';
import { M3_APP_MANIFEST } from '../m3-literature/common/manifest.js';
import { M3LiteratureModule } from '../m3-literature/m3-literature.module.js';
import type { M3Platform } from '../m3-literature/common/platform.js';
import { PrismaM3Store } from '../m3-literature/store/prisma-store.js';
import type { BusinessModuleFactory } from './index.js';

/** Plateforme fournie par la coquille quand elle publie les services requis (sinon absente). */
export type M3PlatformProvider = () => M3Platform | undefined;

let platformProvider: M3PlatformProvider = () => undefined;

/** Enregistre le fournisseur de plateforme de M3 (assemblage de la coquille ou tests). */
export function provideM3Platform(provider: M3PlatformProvider): void {
  platformProvider = provider;
}

/** Fabrique du module M3. */
export const m3Module: BusinessModuleFactory = (ctx) => {
  const platform = ctx.platformMounted ? platformProvider() : undefined;
  if (!platform) {
    ctx.warn(
      'M3 : manifeste seul ; contrôleurs /api/v1/m3 non montés (services M0 requis absents : échéances, signatures, tâches, SearchRecordService)',
    );
    return { manifest: M3_APP_MANIFEST };
  }
  return {
    manifest: M3_APP_MANIFEST,
    nestModule: M3LiteratureModule.forRoot({
      platform,
      store: new PrismaM3Store(ctx.db),
      systemContext: () => {
        throw new Error('contexte système de M3 : fourni par le travailleur');
      },
    }),
    routes: M3_ROUTES,
  };
};
