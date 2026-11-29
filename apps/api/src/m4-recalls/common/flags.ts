/**
 * Indicateurs de configuration de M4 (`M4_FEATURE_FLAGS` du manifeste), lus avec leur **valeur
 * prudente** par défaut (CLAUDE.md §7). Les valeurs approuvées viennent de M0
 * (`core.config.changed`) par la source {@link M4FlagSource}.
 *
 * @packageDocumentation
 */
import { M4_FEATURE_FLAGS, m4FeatureFlag, type M4FlagName } from '@biovigil/contracts/m4';

/** Valeur d'un indicateur. */
export type M4FlagValue = boolean | string | number;

/** Source des valeurs approuvées (clé du manifeste ; `undefined` si aucune valeur approuvée). */
export interface M4FlagSource {
  approvedValue(key: string): Promise<M4FlagValue | undefined>;
}

/** Source en mémoire (tests, ou cache alimenté par `core.config.changed`). */
export class InMemoryM4FlagSource implements M4FlagSource {
  private readonly values = new Map<string, M4FlagValue>();

  set(name: M4FlagName, value: M4FlagValue): void {
    this.values.set(m4FeatureFlag(name).key, value);
  }

  async approvedValue(key: string): Promise<M4FlagValue | undefined> {
    return this.values.get(key);
  }
}

/** Lecture des indicateurs de M4 avec valeur prudente. */
export class M4Flags {
  constructor(private readonly source: M4FlagSource = new InMemoryM4FlagSource()) {}

  async value(name: M4FlagName): Promise<M4FlagValue> {
    const def = m4FeatureFlag(name);
    return (await this.source.approvedValue(def.key)) ?? (def.prudentDefault as M4FlagValue);
  }

  async bool(name: M4FlagName): Promise<boolean> {
    return (await this.value(name)) === true;
  }

  /** Instantané de tous les indicateurs (tracé dans l'audit d'une décision). */
  async snapshot(): Promise<Record<string, M4FlagValue>> {
    const out: Record<string, M4FlagValue> = {};
    for (const f of M4_FEATURE_FLAGS) out[f.key] = await this.value(f.name);
    return out;
  }
}
