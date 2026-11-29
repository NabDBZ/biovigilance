/**
 * Simulacres métier en mémoire (lot M0-08, jalon C1) : documents, esign, export, import,
 * échéances, tâches, recherche, notifications, et gestionnaires MSW des routes REST
 * correspondantes de M0. Ils s'appuient sur les simulacres de plateforme de M0-07
 * (`createInMemoryCore`) : horloge, transactions, audit chaîné, outbox d'événements,
 * autorisation, stockage WORM, paramètres et flags, `TransferGuard`.
 *
 * ```ts
 * const core = createInMemoryCore();
 * const biz = createInMemoryBusiness({ core, rules: [maRegle] });
 * await biz.documents.create(core.ctx, { … });
 * ```
 *
 * @packageDocumentation
 */
import type {
  DeadlineRuleDef,
  HolidayProvider,
  NotificationTemplateDef,
  TaskTypeDef,
} from '@biovigil/contracts';
import { createInMemoryCore, type InMemoryCore } from './core/create-core.js';
import {
  NumberSequence,
  registerBusinessEntityTypes,
  type BusinessMockOptions,
} from './business-support.js';
import { InMemoryDeadlineService, type DeadlineDelivery } from './deadlines/deadlines.js';
import { InMemoryDocumentService } from './documents/documents.js';
import { InMemoryEsignService } from './esign/esign.js';
import { FakeOidcProvider } from './esign/fake-oidc.js';
import { InMemoryExportService } from './exports/exports.js';
import { InMemoryImportService } from './imports/imports.js';
import {
  InMemoryNotificationService,
  type RecipientDirectory,
} from './notifications/notifications.js';
import { InMemorySearchService } from './search/search.js';
import { InMemoryTaskService } from './tasks/tasks.js';

export * from './business-support.js';
export * from './documents/documents.js';
export * from './esign/esign.js';
export * from './esign/fake-oidc.js';
export * from './exports/exports.js';
export * from './imports/imports.js';
export * from './deadlines/deadlines.js';
export * from './tasks/tasks.js';
export * from './search/search.js';
export * from './notifications/notifications.js';
export * from './msw/handlers.js';
export * from './msw/platform-handlers.js';

/** Options de {@link createInMemoryBusiness}. */
export interface InMemoryBusinessOptions {
  /** Cœur de plateforme (M0-07) ; créé s'il est absent. */
  core?: InMemoryCore;
  /** Règles d'échéance déclarées par les modules. */
  rules?: readonly DeadlineRuleDef[];
  /** Fournisseur unique des jours fériés (INT-09). */
  holidays?: HolidayProvider;
  /** Gabarits de notification déclarés par les modules. */
  notificationTemplates?: readonly NotificationTemplateDef[];
  /** Types de tâches déclarés par les modules (si fournis, un type inconnu est refusé). */
  taskTypes?: readonly TaskTypeDef[];
  /** Annuaire des destinataires (rôles, astreintes, propriétaires). */
  directory?: RecipientDirectory;
  /** Paramètres des signatures (remplacent ceux du cœur). */
  esign?: { challengeTtlSeconds?: number; maxAuthAgeSeconds?: number };
  /** Rappel appelé à chaque rappel ou escalade envoyé par le travailleur d'échéances. */
  onDeadlineDelivery?: (delivery: DeadlineDelivery) => void | Promise<void>;
}

/** Simulacres métier assemblés autour d'un cœur de plateforme. */
export interface InMemoryBusiness {
  core: InMemoryCore;
  /** Fournisseur OIDC de test (réauthentification, `auth_time` contrôlable). */
  oidc: FakeOidcProvider;
  documents: InMemoryDocumentService;
  esign: InMemoryEsignService;
  exports: InMemoryExportService;
  imports: InMemoryImportService;
  deadlines: InMemoryDeadlineService;
  tasks: InMemoryTaskService;
  search: InMemorySearchService;
  notifications: InMemoryNotificationService;
}

/** Assemble les simulacres métier (cœur, horloge, numéros et identifiants partagés). */
export function createInMemoryBusiness(options: InMemoryBusinessOptions = {}): InMemoryBusiness {
  const core = options.core ?? createInMemoryCore();
  registerBusinessEntityTypes(core);
  const base: BusinessMockOptions = { core, numbers: new NumberSequence(core.clock) };
  const esign = new InMemoryEsignService({ ...base, ...options.esign });
  const documents = new InMemoryDocumentService({ ...base, esign });
  const tasks = new InMemoryTaskService({
    ...base,
    ...(options.taskTypes ? { taskTypes: options.taskTypes } : {}),
  });
  const deadlines = new InMemoryDeadlineService({
    ...base,
    esign,
    tasks,
    ...(options.rules ? { rules: options.rules } : {}),
    ...(options.holidays ? { holidays: options.holidays } : {}),
    ...(options.onDeadlineDelivery ? { onDelivery: options.onDeadlineDelivery } : {}),
  });
  return {
    core,
    oidc: new FakeOidcProvider(core.clock),
    documents,
    esign,
    exports: new InMemoryExportService({ ...base, documents }),
    imports: new InMemoryImportService({ ...base, documents }),
    deadlines,
    tasks,
    search: new InMemorySearchService(base),
    notifications: new InMemoryNotificationService({
      ...base,
      ...(options.notificationTemplates ? { templates: options.notificationTemplates } : {}),
      ...(options.directory ? { directory: options.directory } : {}),
    }),
  };
}
