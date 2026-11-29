/**
 * Assemblage des services de M2 sur une plateforme et un dépôt, et abonnements aux événements.
 *
 * @packageDocumentation
 */
import type { UUID } from '@biovigil/contracts';
import { corePresentationDinStatusChanged } from '@biovigil/contracts';
import type { M2Platform } from './common/platform.js';
import { ExposureService } from './exposure/exposure.service.js';
import { ReferenceService } from './reference/reference.service.js';
import { AsrScheduler } from './reports/scheduler/asr-scheduler.js';
import type { M2Store } from './store/store.js';

/** Dépendances de l'assemblage. */
export interface M2ServicesDeps {
  platform: M2Platform;
  store: M2Store;
}

/** Services de M2. */
export interface M2Services {
  reference: ReferenceService;
  scheduler: AsrScheduler;
  exposure: ExposureService;
}

/** Construit les services de M2. */
export function createM2Services(deps: M2ServicesDeps): M2Services {
  const { platform, store } = deps;
  const reference = new ReferenceService(platform, store);
  const scheduler = new AsrScheduler(platform, store);
  reference.onApproved(async (tctx, s) => {
    await scheduler.planReports(tctx, s);
  });
  const exposure = new ExposureService(platform, store);
  return { reference, scheduler, exposure };
}

/**
 * Abonnements de M2 (noms des consommateurs déclarés au manifeste, `M2_SUBSCRIPTIONS`). Le bus
 * garantit l'idempotence par `(consommateur, eventId)`.
 */
export function registerM2Subscriptions(platform: M2Platform, services: M2Services): void {
  platform.events.subscribe(
    'm2.din_status_schedule',
    corePresentationDinStatusChanged,
    async (evt, tctx) => {
      await services.scheduler.onDinStatusChanged(tctx, {
        presentationId: evt.payload.presentationId as UUID,
        from: evt.payload.from,
        to: evt.payload.to,
      });
    },
  );
}
