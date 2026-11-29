/**
 * Règles de signature : permission exigée selon la cible et la signification (accès
 * `esign.by_meaning`), états admis d'une version de document, désignations réglementaires
 * exigées par une politique (ex. `qhp` pour une signature PSQ) et chemins PII d'un instantané.
 *
 * Refus par défaut : une signification sans règle n'est pas signable. Les règles de M0 couvrent
 * les versions de document (`authored`, `reviewed`, `approved`) ; un module enregistre les siennes
 * (instantanés de ses entités, `submitted` de M6, `acknowledged` de M7…).
 *
 * @packageDocumentation
 */
import {
  REGULATORY_ROLES,
  permissionCodeSchema,
  type DocumentVersionStatus,
  type EntityRef,
  type JsonValue,
  type ModuleCode,
  type RegulatoryRole,
  type SignatureMeaning,
} from '@biovigil/contracts';

/** Règle commune. */
interface BaseRule {
  meaning: SignatureMeaning;
  /** Permission exigée (`authz.assert` avec la ressource : conditions ◐, séparation des tâches). */
  permission: string;
  /**
   * Désignations réglementaires acceptées (au moins une, active à la date de signature). Vide :
   * aucune désignation exigée.
   */
  designations?: readonly RegulatoryRole[];
}

/** Règle d'une signature de version de document. */
export interface DocumentSigningRule extends BaseRule {
  /** États de la version qui admettent cette signification. */
  statuses: readonly DocumentVersionStatus[];
}

/** Règle d'une signature d'instantané d'entité (déclarée par le module propriétaire). */
export interface SnapshotSigningRule extends BaseRule {
  entityModule: ModuleCode;
  entityType: string;
  /** Chemins PII de l'instantané, chiffrés en enveloppe avant stockage et hachage. */
  piiPaths?: readonly string[];
  /** Attributs ABAC (sans PII) dérivés de l'entité et de l'instantané. */
  attributes?: (entity: EntityRef, snapshot: JsonValue) => Record<string, JsonValue>;
}

/** Règles de M0 pour les versions de document (M0 §3.2, §4.2). */
export const CORE_DOCUMENT_RULES: readonly DocumentSigningRule[] = [
  { meaning: 'authored', permission: 'core.document.edit', statuses: ['in_review'] },
  { meaning: 'reviewed', permission: 'core.document.review', statuses: ['in_review'] },
  { meaning: 'approved', permission: 'core.document.approve', statuses: ['in_review'] },
];

function checkBase(rule: BaseRule): void {
  if (!permissionCodeSchema.safeParse(rule.permission).success) {
    throw new Error(`permission de signature invalide : ${rule.permission}`);
  }
  for (const d of rule.designations ?? []) {
    if (!(REGULATORY_ROLES as readonly string[]).includes(d)) {
      throw new Error(`désignation inconnue : ${d}`);
    }
  }
}

/** Registre des règles de signature. */
export class SigningRuleRegistry {
  private readonly documents = new Map<SignatureMeaning, DocumentSigningRule>();
  private readonly snapshots = new Map<string, SnapshotSigningRule>();

  constructor(options: { documentRules?: readonly DocumentSigningRule[] } = {}) {
    for (const r of options.documentRules ?? CORE_DOCUMENT_RULES) this.registerDocumentRule(r);
  }

  /** Enregistre (ou remplace) la règle d'une signification sur les versions de document. */
  registerDocumentRule(rule: DocumentSigningRule): void {
    checkBase(rule);
    if (rule.statuses.length === 0) throw new Error('au moins un état de version est exigé');
    this.documents.set(rule.meaning, rule);
  }

  /** Enregistre la règle d'un type d'entité pour une signification (doublon refusé). */
  registerSnapshotRule(rule: SnapshotSigningRule): void {
    checkBase(rule);
    const key = snapshotKey(rule.entityModule, rule.entityType, rule.meaning);
    if (this.snapshots.has(key)) throw new Error(`règle de signature déjà déclarée : ${key}`);
    this.snapshots.set(key, rule);
  }

  documentRule(meaning: SignatureMeaning): DocumentSigningRule | undefined {
    return this.documents.get(meaning);
  }

  snapshotRule(
    module: ModuleCode,
    type: string,
    meaning: SignatureMeaning,
  ): SnapshotSigningRule | undefined {
    return this.snapshots.get(snapshotKey(module, type, meaning));
  }
}

function snapshotKey(module: ModuleCode, type: string, meaning: SignatureMeaning): string {
  return `${module}:${type}:${meaning}`;
}
