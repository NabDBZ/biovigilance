/**
 * Types des registres transverses transcrits en code (`04_registres_transverses.md` §2 et §3 ;
 * lot M0-59). Les données sont générées par `@biovigil/tools-contracts` (`gen:registry`) et
 * vérifiées en CI (`lint:registry`).
 *
 * @packageDocumentation
 */
import type { ModuleCode } from '../common.js';
import type { DeadlineComputationKind } from '../deadlines.js';

/**
 * Statut d'une ligne du registre des règles :
 * - `active` : règle datée planifiée par le moteur d'échéances ;
 * - `barrier` : barrière non datée (bloque un déploiement) ;
 * - `retention_class` : classe de conservation (`RetentionClassDef`), pas une échéance (INT-10) ;
 * - `action` : action sur une autre échéance (ex. fermeture `waived`), sans calcul de date
 *   (« action (pas de calcul) » au registre ; M0-59b) ;
 * - `retired` : code retiré (doublon, INT-16, C-03) ; ne doit plus être déclaré.
 */
export type RuleRegistryStatus = 'active' | 'barrier' | 'retention_class' | 'action' | 'retired';

/** Entrée du registre des règles d'échéance (une par code ; une ligne groupée en donne plusieurs). */
export interface RuleRegistryEntry {
  /** Numéro de ligne dans le tableau du §2. */
  row: number;
  /** Code de règle (`CORE_…` ou `M<n>_…`) ; peut être un gabarit (`M5_HC_CLOCK_<code de norme>`). */
  code: string;
  /** Module propriétaire. */
  module: ModuleCode;
  /** Le code est un gabarit (contient `<…>`) : chaque instance commence par le préfixe avant `<`. */
  isPattern: boolean;
  /** Autres codes de la même ligne groupée. */
  groupedWith?: string[];
  /** Définition du jour 0, telle qu'écrite au registre. */
  day0: string;
  /** Délai (valeur), tel qu'écrit au registre. */
  delay: string;
  /** Forme de calcul normalisée (`null` si retirée, barrière, action ou classe de conservation). */
  shape: DeadlineComputationKind | null;
  /** Colonne « Forme de calcul » telle qu'écrite (ex. `business_days (civils par défaut)`). */
  computation: string;
  /** Base légale abrégée, telle qu'écrite. */
  legalBasis: string;
  /** Exigences citées (`REQ-M<n>-NNN`). */
  reqs: string[];
  status: RuleRegistryStatus;
}

/** Préfixe d'événement et son module émetteur unique (§3.1). */
export interface EventPrefixEntry {
  prefix: string;
  module: ModuleCode;
  /** Emplacement des schémas sous `packages/contracts/src/events/`. */
  schemas: string;
  /** Anciens préfixes remplacés (ex. `veille`, `m4`). */
  formerly?: string[];
}

/** Événement retiré du registre (ligne ~~barrée~~ du §3.3) : ne doit être ni publié ni consommé. */
export interface RetiredEventEntry {
  name: string;
  /** Module qui l'émettait. */
  emitter: ModuleCode;
  /** Motif du retrait, tel qu'écrit au registre (ex. remplacement, INT-15). */
  note: string;
}

/** Entrée du registre des événements (§3.3). */
export interface EventRegistryEntry {
  name: string;
  /** Module émetteur unique (celui du préfixe). */
  emitter: ModuleCode;
  /** Consommateurs dont l'abonnement est déclaré (§8 du consommateur). */
  declaredConsumers: ModuleCode[];
  /** Consommateurs annoncés par l'émetteur seulement : abonnement à ajouter par le consommateur. */
  announcedConsumers: ModuleCode[];
  /** Charge utile (sans PII) telle que décrite au registre. */
  payloadSummary: string;
}
