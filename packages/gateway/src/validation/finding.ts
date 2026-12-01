/**
 * Constat de validation commun aux jeux de règles de M6 (REP, non-eCTD v5.3, PDF, eCTD,
 * BioVigil). Aucun contenu de fichier ni PII : code de règle, chemin, clé i18n et paramètres
 * (codes, nombres).
 *
 * @packageDocumentation
 */

/** Gravité d'un constat. */
export type RuleSeverity = 'error' | 'warning' | 'info';

/** Constat d'une règle. */
export interface RuleFinding {
  /** Code de la règle (ex. `NONECTD-A03b`, `REP-I06`, `BV-PDF-ENCRYPTED`). */
  ruleCode: string;
  severity: RuleSeverity;
  filePath?: string;
  /** Clé i18n `m6.findings.<...>`. */
  messageKey: string;
  messageParams?: Record<string, string | number>;
}

/** Fiche d'une règle du catalogue (référence de la source et statut). */
export interface RuleDef {
  code: string;
  /** Référence de la source (ex. « Règles non-eCTD v5.3, A03 »). */
  source: string;
  /** `confirmed` : lue dans la source citée ; `to_confirm` : sous indicateur (QO-27). */
  status: 'confirmed' | 'to_confirm';
  messageKey: string;
}

/** Tronque un chemin à 200 caractères (colonne `file_path`). */
export const clipPath = (p: string): string => p.slice(0, 200);

/** Compte les constats par gravité. */
export function countBySeverity(findings: readonly RuleFinding[]): {
  errors: number;
  warnings: number;
} {
  let errors = 0;
  let warnings = 0;
  for (const f of findings) {
    if (f.severity === 'error') errors++;
    else if (f.severity === 'warning') warnings++;
  }
  return { errors, warnings };
}
