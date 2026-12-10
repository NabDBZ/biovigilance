/**
 * Registre en mémoire des types d'entités (`EntityTypeRegistry`, M0 §5.1) : réglementé ou non,
 * chemins PII, classe de conservation. Les références polymorphes de l'audit sont validées par
 * ce registre ; un type inconnu est refusé (mode strict, par défaut).
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  entityTypeSchema,
  type EntityRef,
  type EntityTypeDef,
  type ModuleCode,
  type UUID,
} from '@biovigil/contracts';

const m0 = (
  type: string,
  opts: { regulated?: boolean; piiPaths?: string[]; retentionClass?: string } = {},
): EntityTypeDef => ({
  module: 'm0',
  type,
  labelKey: `entities.m0.${type}`,
  regulated: opts.regulated ?? true,
  piiPaths: opts.piiPaths ?? [],
  retentionClass: opts.retentionClass ?? 'CORE_RECORDS_SYNTHETIC',
  urlPath: (id: UUID) => `/admin/${type}/${id}`,
  searchable: false,
});

/**
 * Types d'entités de M0 utilisés par les simulacres de plateforme (en attendant le manifeste de
 * M0). Les personnes (contacts professionnels) ont leurs noms et courriels marqués PII
 * (Loi 25 ; valeur prudente).
 */
export const PLATFORM_ENTITY_TYPES: readonly EntityTypeDef[] = [
  m0('stored_file'),
  m0('attachment'),
  m0('audit_export'),
  m0('config_change_request'),
  m0('setting'),
  m0('feature_flag'),
  m0('data_transfer_authorization'),
  m0('product'),
  m0('presentation'),
  m0('substance'),
  m0('organization'),
  m0('partner'),
  m0('person', { piiPaths: ['fullName', 'workEmail'] }),
  m0('authorization'),
  m0('user', { piiPaths: ['displayName', 'email'] }),
];

/** Registre des types d'entités. */
export class InMemoryEntityTypeRegistry {
  private readonly defs = new Map<string, EntityTypeDef>();

  constructor(
    initial: readonly EntityTypeDef[] = PLATFORM_ENTITY_TYPES,
    /** Refuser les références vers un type inconnu (défaut : oui). */
    readonly strict = true,
  ) {
    for (const d of initial) this.register(d);
  }

  private key(module: ModuleCode, type: string): string {
    return `${module}:${type}`;
  }

  /** Enregistre un type (refuse un doublon différent). */
  register(def: EntityTypeDef): void {
    entityTypeSchema.parse(def.type);
    const k = this.key(def.module, def.type);
    const existing = this.defs.get(k);
    if (existing && existing !== def) throw new Error(`type d'entité ${k} déjà déclaré`);
    this.defs.set(k, def);
  }

  /** Définition d'un type, ou `undefined`. */
  get(module: ModuleCode, type: string): EntityTypeDef | undefined {
    return this.defs.get(this.key(module, type));
  }

  /**
   * Définition du type d'une référence. Mode strict : lève `VALIDATION` si le type est inconnu.
   * Mode souple : un type inconnu est traité comme réglementé, sans chemin PII.
   */
  resolve(ref: EntityRef): EntityTypeDef {
    const def = this.get(ref.module, ref.type);
    if (def) return def;
    if (this.strict) {
      throw new BiovigilError('VALIDATION', 'errors.entity_type.unknown', {
        module: ref.module,
        entityType: ref.type,
      });
    }
    return {
      module: ref.module,
      type: ref.type,
      labelKey: `entities.${ref.module}.${ref.type}`,
      regulated: true,
      piiPaths: [],
      retentionClass: 'UNKNOWN',
      urlPath: (id) => `/${ref.module}/${ref.type}/${id}`,
      searchable: false,
    };
  }

  /** Tous les types enregistrés. */
  list(): EntityTypeDef[] {
    return [...this.defs.values()];
  }
}
