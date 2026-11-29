/**
 * Configuration du modèle de VAN (produits, lancements de référence, paramètres des scénarios,
 * chaînage vague → jalon « 1re expédition »).
 *
 * La configuration réelle de Biomed provient de `roi2/model_d.json` et `model_d.py` (documents
 * antérieurs **absents du dépôt**) : elle sera chargée par l'importateur
 * (`import/legacy`, emplacement prévu `packages/db/seed/m5/npv/model_d.json`). En attendant, seule
 * la configuration **synthétique de démonstration** {@link SYNTHETIC_NPV_CONFIG} existe ; elle est
 * marquée `synthetic: true` et toute exécution qui l'utilise porte cette mention.
 *
 * @packageDocumentation
 */
import type { M5Scenario } from '@biovigil/contracts/m5';
import type { NpvProduct, NpvScenarioParams, R2VariantParams } from './engine.js';

/** Nom d'un scénario de la VAN (contrat `m5NpvRunSchema`). */
export type NpvScenarioName = 'prudent' | 'base' | 'kit' | 'favorable';

/** Produit configuré. */
export interface NpvConfiguredProduct extends NpvProduct {
  /** Vague (lien avec le jalon de 1re expédition). */
  wave: string;
  /** `core` : compté dans les scénarios ; `option` : variante (ex. scénario B) ; `standalone` : à part. */
  group: 'core' | 'option' | 'standalone';
  /** Identifiant du produit au référentiel (facultatif). */
  productId?: string;
}

/** Configuration du modèle. */
export interface NpvModelConfig {
  /** Identifiant et provenance (ex. `synthetic-demo@1`, `model_d.json@sha256:…`). */
  id: string;
  /** Vrai pour des données de démonstration synthétiques. */
  synthetic: boolean;
  products: NpvConfiguredProduct[];
  scenarios: Record<NpvScenarioName, NpvScenarioParams>;
  /** Vague → code du jalon « 1re expédition » (ex. plan D : D15, D16, D17, S04). */
  waveMilestones: Record<string, string>;
  /** Scénario du plan de référence dont les jalons pilotent les lancements. */
  baselineScenario: M5Scenario;
  /** Seuil de l'alerte `npv_delta` (M$, configurable ; 0,5 dans la spec). */
  deltaAlertThreshold: number;
  /** Paramètres de la variante R2 (absents : variante non calculable). */
  r2?: R2VariantParams;
}

/** Source de la configuration (importée ou de démonstration). */
export interface NpvConfigProvider {
  current(): Promise<NpvModelConfig>;
}

const base = (share_f: number, supply: number, selling: number): NpvScenarioParams => ({
  share_f,
  supply,
  selling,
  fixed: 1,
  upfront: 1,
  platform: { 2027: 1 },
  dev: {},
  erosion: 0.05,
  price_f: 1,
  disc: 0.1,
  fixed_start: 2028,
});

/**
 * Configuration **synthétique** de démonstration (valeurs rondes inventées pour la démonstration,
 * sans lien avec Biomed). Les plans de vagues reprennent les codes de jalons du plan D (§5.5).
 */
export const SYNTHETIC_NPV_CONFIG: NpvModelConfig = {
  id: 'synthetic-demo@1',
  synthetic: true,
  products: [
    { key: 'SYNTH-A', revMaturity: 5, launchMonth: 18, wave: 'tdah', group: 'core' },
    { key: 'SYNTH-B', revMaturity: 3, launchMonth: 18, wave: 'tdah', group: 'core' },
    { key: 'SYNTH-C', revMaturity: 2, launchMonth: 21, wave: 'dependance_sterile', group: 'core' },
    { key: 'SYNTH-D', revMaturity: 2, launchMonth: 24, wave: 'douleur_hopital', group: 'core' },
    { key: 'SYNTH-OPT', revMaturity: 1, launchMonth: 30, wave: 'option_b', group: 'option' },
    { key: 'SYNTH-S', revMaturity: 4, launchMonth: 15, wave: 'semaglutide', group: 'standalone' },
  ],
  scenarios: {
    prudent: base(0.5, 0.5, 0.25),
    base: base(1, 0.4, 0.2),
    kit: base(1, 0.35, 0.2),
    favorable: base(1.5, 0.35, 0.2),
  },
  waveMilestones: {
    tdah: 'D15',
    dependance_sterile: 'D16',
    douleur_hopital: 'D17',
    semaglutide: 'S04',
  },
  baselineScenario: 'D',
  deltaAlertThreshold: 0.5,
};

/** Fournisseur fixe. */
export class StaticNpvConfigProvider implements NpvConfigProvider {
  constructor(private readonly config: NpvModelConfig = SYNTHETIC_NPV_CONFIG) {}
  async current(): Promise<NpvModelConfig> {
    return this.config;
  }
}
