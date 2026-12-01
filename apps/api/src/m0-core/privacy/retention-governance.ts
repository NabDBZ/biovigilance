/**
 * Gouvernance des règles de conservation (lot M0-53 ; REQ-M0-054, REQ-M0-057 ; Loi 25, art. 3.2
 * et 3.8 ; RIC art. 8).
 *
 * Les classes sont explicites, versionnées, approuvées et exportables. Une modification de durée
 * exige une demande de changement (M0-33), crée une **nouvelle version** non approuvée (l'ancienne
 * reste en vigueur jusqu'à l'approbation par l'AQ) et ne peut descendre sous le minimum légal
 * connu. La classe `PRIVACY_INCIDENT_REGISTER` (5 ans après la connaissance de l'incident ; base
 * « RIC art. 8 ») est fournie par M0 ; M7 tient le registre.
 *
 * @packageDocumentation
 */

/** Classe de conservation (vue de `retention_classes`). */
export interface RetentionClassRow {
  code: string;
  version: number;
  titleFr: string;
  titleEn: string;
  legalBasis: string;
  trigger:
    | 'created'
    | 'closed'
    | 'superseded'
    | 'product_discontinued'
    | 'authorization_expired'
    | 'custom';
  durationYears: number | null;
  endAction: 'review' | 'destroy' | 'anonymize' | 'keep_permanent';
  approvedBy: string | null;
  approvedAt: string | null;
}

/** Classes fournies par M0 pour la protection des renseignements personnels. */
export const PRIVACY_INCIDENT_REGISTER_CLASS: RetentionClassRow = {
  code: 'PRIVACY_INCIDENT_REGISTER',
  version: 1,
  titleFr: 'Registre des incidents de confidentialité',
  titleEn: 'Privacy incident register',
  legalBasis: 'RIC art. 8',
  // « au moins 5 ans après la date ou la période où l'organisation a pris connaissance de l'incident »
  trigger: 'created',
  durationYears: 5,
  endAction: 'review',
  approvedBy: null,
  approvedAt: null,
};

/** Durées minimales légales connues (années) : une modification ne peut pas descendre dessous. */
export const LEGAL_MINIMUM_YEARS: Readonly<Record<string, number>> = {
  PRIVACY_INCIDENT_REGISTER: 5,
  RSD_RECORDS: 2,
};

/** Erreur de gouvernance (clé i18n stable, aucune donnée). */
export class RetentionGovernanceError extends Error {
  constructor(readonly i18nKey: string) {
    super(i18nKey);
  }
}

/**
 * Propose une nouvelle durée : demande de changement obligatoire, minimum légal respecté,
 * nouvelle version non approuvée (l'ancienne reste la version en vigueur).
 */
export function proposeRetentionVersion(
  current: RetentionClassRow,
  change: { durationYears: number | null; changeRequestId: string | null },
): RetentionClassRow {
  if (!change.changeRequestId) {
    throw new RetentionGovernanceError('errors.retention.change_request_required');
  }
  const min = LEGAL_MINIMUM_YEARS[current.code];
  if (min !== undefined && (change.durationYears === null ? false : change.durationYears < min)) {
    throw new RetentionGovernanceError('errors.retention.below_legal_minimum');
  }
  return {
    ...current,
    version: current.version + 1,
    durationYears: change.durationYears,
    approvedBy: null,
    approvedAt: null,
  };
}

/** Approbation par l'AQ (signature requise en amont, M0-25) : la version devient en vigueur. */
export function approveRetentionVersion(
  proposed: RetentionClassRow,
  approvedBy: string,
  at: Date,
): RetentionClassRow {
  if (proposed.approvedAt) throw new RetentionGovernanceError('errors.retention.already_approved');
  return { ...proposed, approvedBy, approvedAt: at.toISOString() };
}

/** Règles en vigueur : dernière version approuvée de chaque classe. */
export function effectiveRules(rows: readonly RetentionClassRow[]): RetentionClassRow[] {
  const best = new Map<string, RetentionClassRow>();
  for (const r of rows) {
    if (!r.approvedAt) continue;
    const cur = best.get(r.code);
    if (!cur || r.version > cur.version) best.set(r.code, r);
  }
  return [...best.values()].sort((a, b) => a.code.localeCompare(b.code));
}

/** Export des règles en vigueur (CSV, neutralisation des formules) pour le PDF/A et l'inspection. */
export function retentionRulesCsv(rows: readonly RetentionClassRow[]): string {
  const cell = (v: unknown): string => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const cols = [
    'code',
    'version',
    'titleFr',
    'titleEn',
    'legalBasis',
    'trigger',
    'durationYears',
    'endAction',
    'approvedAt',
  ] as const;
  return [
    cols.join(','),
    ...effectiveRules(rows).map((r) => cols.map((c) => cell(r[c])).join(',')),
  ].join('\r\n');
}
