/**
 * Manifeste de module (M0 §7.1.2) : chaque module exporte un manifeste que M0 enregistre au
 * démarrage (API, travailleur, web).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { moduleCodeSchema, type ModuleCode, type UUID } from './common.js';
import type { PermissionDef, PolicyDef } from './authz.js';
import type { DeadlineRuleDef } from './deadlines.js';
import type { MergeFieldProvider } from './documents.js';
import type { EventDef } from './events/index.js';
import type { NotificationTemplateDef } from './notifications.js';
import type { TaskTypeDef } from './tasks.js';

/** Déclaration d'un type d'entité d'un module (registre `EntityTypeRegistry`). */
export interface EntityTypeDef {
  module: ModuleCode;
  type: string;
  labelKey: string;
  /** `true` ⇒ motif obligatoire sur `update`/`soft_delete` ; jamais de suppression physique. */
  regulated: boolean;
  /** JSONPath des champs PII (chiffrés, masqués, exclus de l'index et des journaux). */
  piiPaths: string[];
  /** Code de la classe de conservation (`RetentionClass`). */
  retentionClass: string;
  /** Lien profond dans `apps/web`. */
  urlPath: (id: UUID) => string;
  searchable: boolean;
}

/** Champ soumis à double vérification (REQ-M0-035). */
export interface CriticalFieldDef {
  entityType: string;
  path: string;
  verification: 'second_person' | 'validated_rule';
  ruleId?: string;
}

/** Schéma d'un {@link CriticalFieldDef}. */
export const criticalFieldDefSchema = z
  .object({
    entityType: z.string().regex(/^[a-z][a-z0-9_]*$/),
    path: z.string().min(1),
    verification: z.enum(['second_person', 'validated_rule']),
    ruleId: z.string().min(1).optional(),
  })
  .strict();

/** Déclencheur du calcul de la date de fin de conservation (`RetentionTrigger`, M0 §5.2). */
export const RETENTION_TRIGGERS = [
  'created',
  'closed',
  'superseded',
  'product_discontinued',
  'authorization_expired',
  'custom',
] as const;
/** Déclencheur de conservation. */
export type RetentionTrigger = (typeof RETENTION_TRIGGERS)[number];

/** Action en fin de conservation (`RetentionEndAction`, M0 §5.2). */
export const RETENTION_END_ACTIONS = ['review', 'destroy', 'anonymize', 'keep_permanent'] as const;
/** Action en fin de conservation. */
export type RetentionEndAction = (typeof RETENTION_END_ACTIONS)[number];

/**
 * Classe de conservation déclarée par un module (table `RetentionClass`, M0 §5.2 ; INT-10).
 * Un code `*_RETENTION_*` est une classe de conservation, jamais une règle d'échéance.
 */
export interface RetentionClassDef {
  /** Ex. `PV_RECORDS_25Y`. */
  code: string;
  version: number;
  titleKey: string;
  /** Ex. `RAD C.01.020(2)`. */
  legalBasis: string;
  trigger: RetentionTrigger;
  /** `null` = conservation permanente. */
  durationYears: number | null;
  endAction: RetentionEndAction;
}

/** Schéma d'une {@link RetentionClassDef}. */
export const retentionClassDefSchema = z
  .object({
    code: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
    version: z.number().int().positive(),
    titleKey: z.string().min(1),
    legalBasis: z.string().min(1),
    trigger: z.enum(RETENTION_TRIGGERS),
    durationYears: z.number().int().positive().nullable(),
    endAction: z.enum(RETENTION_END_ACTIONS),
  })
  .strict();

/** Widget du tableau de bord d'accueil (composant de `apps/web` désigné par sa clé). */
export interface DashboardWidgetDef {
  /** Clé unique, ex. `m1.overdue_cases`. */
  key: string;
  titleKey: string;
  /** Clé du composant enregistré dans `apps/web`. */
  componentKey: string;
  /** Permission requise pour afficher le widget. */
  requiredPermission: string;
  order?: number;
}

/** Entrée de navigation de la coquille web. */
export interface NavEntryDef {
  key: string;
  labelKey: string;
  /** Chemin relatif à `apps/web/app/[locale]`. */
  href: string;
  requiredPermission?: string;
  icon?: string;
  order?: number;
}

/** Abonnement déclaré d'un module consommateur à un événement (`bus.subscribe('<module>.<usage>', …)`). */
export interface EventSubscriptionDef {
  /** Nom du consommateur : `<module>.<usage>` (ex. `m4.rsd_incident_from_icsr`). */
  consumer: string;
  /** Nom de l'événement consommé (inscrit au registre 04 §3.3). */
  event: string;
}

/** Schéma d'un {@link EventSubscriptionDef}. */
export const eventSubscriptionDefSchema = z
  .object({
    consumer: z.string().regex(/^m[0-7]\.[a-z][a-z0-9_]*$/, 'consommateur `<module>.<usage>`'),
    event: z.string().regex(/^[a-z]+\.[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/),
  })
  .strict();

/** Manifeste d'un module BioVigil. */
export interface BiovigilModuleManifest {
  module: ModuleCode;
  /** Plage semver de `@biovigil/contracts` attendue (ex. `^0.1.0`). */
  contractsVersion: string;
  permissions: PermissionDef[];
  entityTypes: EntityTypeDef[];
  /** Règles d'échéance déclarées (registre 04 §2). */
  deadlineRules: DeadlineRuleDef[];
  /** Schémas Zod des événements publiés (registre 04 §3). */
  events: EventDef[];
  /**
   * Abonnements du module aux événements d'autres modules (« déclaration des deux côtés »,
   * `04_registres_transverses.md` §3.2, règle 3).
   */
  subscriptions?: EventSubscriptionDef[];
  mergeFieldProviders?: MergeFieldProvider[];
  retentionClasses?: RetentionClassDef[];
  notificationTemplates?: NotificationTemplateDef[];
  taskTypes?: TaskTypeDef[];
  /** Composants dans `apps/web` (clé de composant). */
  dashboardWidgets?: DashboardWidgetDef[];
  navigation?: NavEntryDef[];
  /** Règles ABAC. */
  policies?: PolicyDef[];
  /** Champs soumis à double vérification (REQ-M0-035). */
  criticalFields?: CriticalFieldDef[];
}

/** Schéma d'une plage de version de contrats (`^x.y.z`, `~x.y.z` ou `x.y.z`). */
export const contractsVersionRangeSchema = z
  .string()
  .regex(/^[~^]?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/, 'plage semver attendue');

/** Schéma des champs statiques (sérialisables) d'un manifeste. */
export const manifestHeaderSchema = z.object({
  module: moduleCodeSchema,
  contractsVersion: contractsVersionRangeSchema,
});

/** Aide à la déclaration : vérifie le type du manifeste sans le modifier. */
export function defineManifest<T extends BiovigilModuleManifest>(manifest: T): T {
  manifestHeaderSchema.parse({
    module: manifest.module,
    contractsVersion: manifest.contractsVersion,
  });
  return manifest;
}
