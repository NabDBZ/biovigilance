/**
 * Résolution des types d'entités (`EntityTypeRegistry`, M0 §5.1) : réglementé ou non, chemins
 * PII. Les références polymorphes de l'audit sont validées par ce registre.
 *
 * @packageDocumentation
 */
import {
  AUDIT_CHAIN_ENTITY_TYPE,
  BiovigilError,
  type EntityRef,
  type EntityTypeDef,
  type ModuleCode,
  type UUID,
} from '@biovigil/contracts';

/** Résolveur de types d'entités (registre des manifestes, ou simulacre de `@biovigil/testing`). */
export interface EntityTypeResolver {
  /** Définition du type d'une référence ; lève `VALIDATION` si le type est inconnu. */
  resolve(ref: EntityRef): EntityTypeDef;
  /** Définition d'un type, ou `undefined` (lecture d'événements anciens). */
  get(module: ModuleCode, type: string): EntityTypeDef | undefined;
}

const internal = (type: string): EntityTypeDef => ({
  module: 'm0',
  type,
  labelKey: `entities.m0.${type}`,
  regulated: true,
  piiPaths: [],
  retentionClass: 'CORE_AUDIT_TRAIL',
  urlPath: (id: UUID) => `/audit/${type}/${id}`,
  searchable: false,
});

/** Types d'entités propres à la piste d'audit (exports d'inspection, vérifications de chaîne). */
export const AUDIT_INTERNAL_ENTITY_TYPES: readonly EntityTypeDef[] = [
  internal('audit_export'),
  internal(AUDIT_CHAIN_ENTITY_TYPE),
];

/** Registre statique de types d'entités (alimenté par les manifestes des modules). */
export class StaticEntityTypeRegistry implements EntityTypeResolver {
  private readonly defs = new Map<string, EntityTypeDef>();

  constructor(defs: readonly EntityTypeDef[] = []) {
    for (const d of [...AUDIT_INTERNAL_ENTITY_TYPES, ...defs]) this.register(d);
  }

  /** Enregistre un type (refuse un doublon différent). */
  register(def: EntityTypeDef): void {
    const k = `${def.module}:${def.type}`;
    const existing = this.defs.get(k);
    if (existing && existing !== def) throw new Error(`type d'entité ${k} déjà déclaré`);
    this.defs.set(k, def);
  }

  get(module: ModuleCode, type: string): EntityTypeDef | undefined {
    return this.defs.get(`${module}:${type}`);
  }

  resolve(ref: EntityRef): EntityTypeDef {
    const def = this.get(ref.module, ref.type);
    if (!def) {
      throw new BiovigilError('VALIDATION', 'errors.entity_type.unknown', {
        module: ref.module,
        entityType: ref.type,
      });
    }
    return def;
  }
}

/** Ajoute les types internes de l'audit à un résolveur existant. */
export function withAuditInternalTypes(inner: EntityTypeResolver): EntityTypeResolver {
  const own = new Map(AUDIT_INTERNAL_ENTITY_TYPES.map((d) => [`${d.module}:${d.type}`, d]));
  return {
    get: (module, type) => own.get(`${module}:${type}`) ?? inner.get(module, type),
    resolve: (ref) => own.get(`${ref.module}:${ref.type}`) ?? inner.resolve(ref),
  };
}
