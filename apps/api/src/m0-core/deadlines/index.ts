/**
 * Échéances (M0-45) et notifications (M0-47) dans l'API : services réels sur la base, l'audit et
 * le bus de la plateforme, et leurs modules Nest autonomes (`@biovigil/deadlines/nest`,
 * `@biovigil/notifications/nest`) montés sous `/api/v1/m0`.
 *
 * Ces contrôleurs ne portent pas de décorateur d'accès (paquets sans dépendance à
 * `@biovigil/identity`) : l'API déclare ici l'accès de chaque endpoint, identique au catalogue
 * (`m0Api.M0_ROUTES`), pour la garde globale (refus par défaut). Les jours fériés restent servis
 * par les référentiels (M0-42 : approbation par une seconde personne) : la copie du module des
 * échéances n'est pas montée.
 *
 * @packageDocumentation
 */
import type { DynamicModule } from '@nestjs/common';
import {
  type AuthzService,
  type BiovigilModuleManifest,
  type RouteAccess,
} from '@biovigil/contracts';
import { DeadlineRuleRegistry, PrismaDeadlineService } from '@biovigil/deadlines';
import { DeadlinesController, DeadlinesHttpModule } from '@biovigil/deadlines/nest';
import { NotificationTemplateRegistry, PrismaNotificationService } from '@biovigil/notifications';
import { NotificationsController, NotificationsHttpModule } from '@biovigil/notifications/nest';
import { RequireAccess, toServiceContext } from '@biovigil/identity/guard';
import type { PrismaClient } from '@prisma/client';
import type { PlatformServices } from '../platform/index.js';
import { M0_DEADLINE_RULES } from '../platform/m0-manifest.js';

/** Déclare l'accès d'une méthode de contrôleur (même effet que le décorateur). */
function declareAccess(controller: { prototype: object }, method: string, access: RouteAccess) {
  const descriptor = Object.getOwnPropertyDescriptor(controller.prototype, method);
  if (!descriptor) throw new Error(`méthode de contrôleur absente : ${method}`);
  RequireAccess(access)(controller.prototype, method, descriptor);
}

let declared = false;
/** Accès des endpoints des échéances et des notifications (catalogue M0 §7.2). */
export function declareDeadlineAndNotificationAccess(): void {
  if (declared) return;
  declared = true;
  declareAccess(DeadlinesController, 'list', 'core.deadline.read');
  declareAccess(DeadlinesController, 'get', 'core.deadline.read');
  declareAccess(DeadlinesController, 'waive', 'core.deadline.waive');
  declareAccess(DeadlinesController, 'rules', 'core.deadline.read');
  declareAccess(DeadlinesController, 'preview', 'core.deadline.read');
  for (const m of ['inbox', 'read', 'preferences', 'setPreferences']) {
    declareAccess(NotificationsController, m, 'session');
  }
}

/** Dépendances. */
export interface DeadlinesDependencies {
  db: PrismaClient;
  platform: PlatformServices;
  authz: AuthzService;
  /** Manifestes des modules enregistrés (règles d'échéance, gabarits de notification). */
  manifests: readonly BiovigilModuleManifest[];
  now?: () => Date;
}

/** Services des échéances et des notifications. */
export interface DeadlinesServices {
  deadlines: PrismaDeadlineService;
  notifications: PrismaNotificationService;
}

/** Construit les services (règles `CORE_*` de M0 + règles des manifestes des modules). */
export function createDeadlinesServices(deps: DeadlinesDependencies): DeadlinesServices {
  const clock = deps.now ? { now: deps.now } : undefined;
  const rules = new DeadlineRuleRegistry([
    { module: 'm0', deadlineRules: [...M0_DEADLINE_RULES] },
    ...deps.manifests.filter((m) => m.module !== 'm0'),
  ]);
  const deadlines = new PrismaDeadlineService({
    prisma: deps.db,
    rules,
    bus: deps.platform.events,
    audit: deps.platform.audit,
    authz: deps.authz,
    ...(clock ? { clock } : {}),
  });
  const notifications = new PrismaNotificationService({
    prisma: deps.db,
    templates: new NotificationTemplateRegistry(deps.manifests),
    ...(clock ? { clock } : {}),
  });
  return { deadlines, notifications };
}

/** Modules Nest des échéances et des notifications. */
export function deadlinesModules(
  db: PrismaClient,
  services: Partial<DeadlinesServices>,
): DynamicModule[] {
  declareDeadlineAndNotificationAccess();
  const context = (req: unknown) => toServiceContext(req);
  return [
    ...(services.deadlines
      ? [
          DeadlinesHttpModule.forRoot({
            prisma: db,
            service: services.deadlines,
            context,
            holidays: false,
          }),
        ]
      : []),
    ...(services.notifications
      ? [NotificationsHttpModule.forRoot({ service: services.notifications, context })]
      : []),
  ];
}
