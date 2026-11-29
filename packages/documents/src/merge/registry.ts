/**
 * Registre des fournisseurs de champs fusionnés (`MergeFieldProvider`, M0 §7.1.7 et §10.2).
 *
 * Chaque module déclare ses fournisseurs (un espace de noms par fournisseur, ex. `product`,
 * `icsr`) dans son manifeste ; le registre les rassemble, liste les champs offerts à l'éditeur et
 * résout un ensemble de clés en un **instantané** `{clé: {value, sourceRef, resolvedAt}}`, celui
 * que `submitForReview` fige dans `document_versions.merge_snapshot` (lot M0-24).
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type Confidentiality,
  type EntityRef,
  type Locale,
  type MergeFieldProvider,
  type RequestContext,
} from '@biovigil/contracts';
import type { MergeSnapshot, MergeSnapshotEntry } from '../render/docx/merge-values.js';

/** Définition d'un champ fusionné (forme de `MergeFieldProvider.fields[n]`). */
export type MergeFieldDef = MergeFieldProvider['fields'][number];

/** Champ fusionné offert à l'éditeur (vue de `GET /merge-fields`). */
export interface MergeFieldView extends MergeFieldDef {
  namespace: string;
}

const NAMESPACE = /^[a-z][a-z0-9_]*$/;
const KEY = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;

/** Espace de noms d'une clé (`product.brand_name` → `product`). */
export function namespaceOfKey(key: string): string {
  return key.split('.', 1)[0] ?? '';
}

/** Vrai si la clé a la forme `espace.champ[.sous-champ]`. */
export function isMergeFieldKey(key: string): boolean {
  return KEY.test(key);
}

/** Entrée de {@link MergeFieldRegistry.resolve}. */
export interface ResolveMergeFieldsInput {
  keys: readonly string[];
  /** Entité de contexte par espace de noms (ex. `product` → le produit lié au document). */
  entities: Readonly<Partial<Record<string, EntityRef>>>;
  locale: Locale;
  /** Confidentialité du document : un champ `pii` n'est permis que dans `restricted_pii`. */
  confidentiality: Confidentiality;
}

/** Résultat d'une résolution. */
export interface ResolveMergeFieldsResult {
  snapshot: MergeSnapshot;
  /** Clés sans valeur : elles bloquent la soumission en revue (M0 §10.2). */
  unresolved: string[];
}

/** Registre des fournisseurs de champs fusionnés. */
export class MergeFieldRegistry {
  private readonly providers = new Map<string, MergeFieldProvider>();
  private readonly fields = new Map<string, MergeFieldView>();

  /** Enregistre un fournisseur ; l'espace de noms et les clés doivent être uniques et cohérents. */
  register(provider: MergeFieldProvider): this {
    if (!NAMESPACE.test(provider.namespace)) {
      throw new Error(`Champs fusionnés : espace de noms « ${provider.namespace} » invalide`);
    }
    if (this.providers.has(provider.namespace)) {
      throw new Error(`Champs fusionnés : espace de noms « ${provider.namespace} » déjà déclaré`);
    }
    const views: MergeFieldView[] = [];
    for (const field of provider.fields) {
      if (!isMergeFieldKey(field.key) || namespaceOfKey(field.key) !== provider.namespace) {
        throw new Error(
          `Champs fusionnés : clé « ${field.key} » hors de l'espace « ${provider.namespace} »`,
        );
      }
      if (this.fields.has(field.key) || views.some((v) => v.key === field.key)) {
        throw new Error(`Champs fusionnés : clé « ${field.key} » déjà déclarée`);
      }
      views.push({ ...field, namespace: provider.namespace });
    }
    this.providers.set(provider.namespace, provider);
    for (const view of views) this.fields.set(view.key, view);
    return this;
  }

  /** Champs offerts, triés par clé ; filtrés par espace de noms ou par confidentialité. */
  list(filter: { namespace?: string; confidentiality?: Confidentiality } = {}): MergeFieldView[] {
    return [...this.fields.values()]
      .filter((f) => !filter.namespace || f.namespace === filter.namespace)
      .filter(
        (f) => !f.pii || !filter.confidentiality || filter.confidentiality === 'restricted_pii',
      )
      .sort((a, b) => a.key.localeCompare(b.key));
  }

  /** Définition d'un champ, ou `undefined`. */
  get(key: string): MergeFieldView | undefined {
    return this.fields.get(key);
  }

  /**
   * Résout des clés en instantané. Erreurs : `VALIDATION` pour une clé inconnue, `FORBIDDEN`
   * pour un champ `pii` dans un document qui n'est pas `restricted_pii`.
   */
  async resolve(
    ctx: RequestContext,
    input: ResolveMergeFieldsInput,
  ): Promise<ResolveMergeFieldsResult> {
    const keys = [...new Set(input.keys)].sort();
    const byNamespace = new Map<string, string[]>();
    for (const key of keys) {
      const field = this.fields.get(key);
      if (!field) {
        throw new BiovigilError('VALIDATION', 'core.documents.errors.unknownMergeField', { key });
      }
      if (field.pii && input.confidentiality !== 'restricted_pii') {
        throw new BiovigilError('FORBIDDEN', 'core.documents.errors.piiMergeField', { key });
      }
      byNamespace.set(field.namespace, [...(byNamespace.get(field.namespace) ?? []), key]);
    }
    const snapshot: Record<string, MergeSnapshotEntry> = {};
    for (const [namespace, nsKeys] of byNamespace) {
      const entity = input.entities[namespace];
      if (!entity) continue;
      const provider = this.providers.get(namespace) as MergeFieldProvider;
      const values = await provider.resolve(ctx, entity, nsKeys, input.locale);
      for (const key of nsKeys) {
        const resolved = values[key];
        if (!resolved) continue;
        snapshot[key] = {
          value: resolved.value,
          sourceRef: resolved.sourceRef,
          resolvedAt: resolved.asOf,
        };
      }
    }
    const unresolved = keys.filter((key) => {
      const value = snapshot[key]?.value;
      return typeof value !== 'string' || value.length === 0;
    });
    return { snapshot, unresolved };
  }
}
