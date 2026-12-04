/**
 * Manifeste de module (M0 §7.1.2) : chaque module exporte un manifeste que M0 enregistre au
 * démarrage (API, travailleur, web).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  jsonValueSchema,
  moduleCodeSchema,
  type JsonValue,
  type ModuleCode,
  type UUID,
} from './common.js';
import { roleCodeSchema, type PermissionDef, type PolicyDef, type RoleCode } from './authz.js';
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
    consumer: z.string().regex(/^m[0-8]\.[a-z][a-z0-9_]*$/, 'consommateur `<module>.<usage>`'),
    event: z.string().regex(/^[a-z]+\.[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/),
  })
  .strict();

/** Format d'une clé de flag de module : `<module>.<flag>` (ex. `m1.hc_cv_format`). */
export const FEATURE_FLAG_KEY_PATTERN = /^m[0-8]\.[a-z][a-z0-9_]*(?:\.[a-z0-9_]+)*$/;

/** Format d'une référence de question ouverte (ex. `QO-86`, `QO-SC-12`, `Q-01`). */
export const OPEN_QUESTION_REF_PATTERN = /^QO?-[A-Z0-9]+(?:-[A-Z0-9]+)*$/;

/**
 * Flag de configuration déclaré par un module (INT-15 : géré par M0, `FeatureFlag.ownerModule`,
 * changement par `ConfigChangeRequest` approuvé par le responsable du domaine). La valeur par
 * défaut est **obligatoire** et doit être la plus prudente (`CLAUDE.md` §7).
 */
export interface FeatureFlagDef {
  /** `<module>.<flag>`, le module étant celui du manifeste (ex. `m1.hc_cv_format`). */
  key: string;
  /** Valeur par défaut, la plus prudente, appliquée tant qu'aucun changement n'est approuvé. */
  prudentDefault: JsonValue;
  /** Clé i18n de la description du flag. */
  descriptionKey: string;
  /** Rôle approbateur des changements (responsable du domaine). */
  approverRole: RoleCode;
  /** Question ouverte qui motive la valeur prudente (`annexes/QUESTIONS_OUVERTES.md` ou spec). */
  openQuestion?: string;
  /** Motif court de la valeur prudente (sans PII). */
  rationale?: string;
  /**
   * Publié au navigateur par `GET /api/v1/m0/me` (`flags`) quand vrai. Liste blanche : un flag
   * non marqué, ou un paramètre non booléen, n'est jamais exposé au client.
   */
  clientVisible?: boolean;
}

/** Schéma d'un {@link FeatureFlagDef}. */
export const featureFlagDefSchema = z
  .object({
    key: z.string().regex(FEATURE_FLAG_KEY_PATTERN, 'clé `<module>.<flag>` attendue'),
    prudentDefault: jsonValueSchema,
    descriptionKey: z.string().min(1),
    approverRole: roleCodeSchema,
    openQuestion: z.string().regex(OPEN_QUESTION_REF_PATTERN).optional(),
    rationale: z.string().min(1).max(500).optional(),
    clientVisible: z.boolean().optional(),
  })
  .strict();

/**
 * Liste blanche des flags exposés au navigateur (`GET /api/v1/m0/me`) : flags marqués
 * `clientVisible` dont la valeur prudente est booléenne, triés.
 */
export function clientVisibleFlagKeys(
  manifests: Iterable<Pick<BiovigilModuleManifest, 'featureFlags'>>,
): string[] {
  const keys = new Set<string>();
  for (const m of manifests) {
    for (const f of m.featureFlags ?? []) {
      if (f.clientVisible === true && typeof f.prudentDefault === 'boolean') keys.add(f.key);
    }
  }
  return [...keys].sort();
}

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
  /** Flags de configuration du module, gérés par M0 (INT-15 ; clés `<module>.<flag>`). */
  featureFlags?: FeatureFlagDef[];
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

/** Problèmes des flags d'un manifeste (format, valeur prudente, préfixe du module, doublons). */
export function featureFlagIssues(
  module: ModuleCode,
  flags: readonly FeatureFlagDef[] = [],
): string[] {
  const issues: string[] = [];
  const seen = new Set<string>();
  for (const f of flags) {
    // Un module peut étendre la définition (ex. `specName` de M1) : seuls les champs du socle
    // sont validés.
    const { key, prudentDefault, descriptionKey, approverRole, openQuestion, rationale } = f;
    const { clientVisible } = f;
    const parsed = featureFlagDefSchema.safeParse({
      key,
      prudentDefault,
      descriptionKey,
      approverRole,
      ...(openQuestion === undefined ? {} : { openQuestion }),
      ...(rationale === undefined ? {} : { rationale }),
      ...(clientVisible === undefined ? {} : { clientVisible }),
    });
    if (!parsed.success) {
      const paths = parsed.error.issues.map((i) => i.path.join('.') || '(racine)');
      issues.push(`${String(f.key)} : champs invalides (${[...new Set(paths)].join(', ')})`);
    }
    if (typeof f.key === 'string' && !f.key.startsWith(`${module}.`)) {
      issues.push(`${f.key} : la clé doit commencer par « ${module}. »`);
    }
    if (clientVisible === true && typeof prudentDefault !== 'boolean') {
      issues.push(`${f.key} : seul un flag booléen peut être exposé au client`);
    }
    if (seen.has(f.key)) issues.push(`${f.key} : flag en double`);
    seen.add(f.key);
  }
  return issues;
}

/**
 * Aide à la déclaration : vérifie l'en-tête et les flags du manifeste, sans le modifier.
 *
 * @throws {Error} flag invalide (clé hors du module, valeur par défaut absente, doublon)
 */
export function defineManifest<T extends BiovigilModuleManifest>(manifest: T): T {
  manifestHeaderSchema.parse({
    module: manifest.module,
    contractsVersion: manifest.contractsVersion,
  });
  const issues = featureFlagIssues(manifest.module, manifest.featureFlags);
  if (issues.length > 0) {
    throw new Error(`manifeste ${manifest.module} : ${issues.join(' ; ')}`);
  }
  return manifest;
}
