/**
 * Page « Confidentialité » (E20) : titre et coordonnées du responsable de la protection des
 * renseignements personnels, publiés à partir du paramètre administré `privacy.officer`
 * (REQ-M0-053 ; Loi 25, art. 3.1), et recherche par index aveugle pour les demandes d'accès
 * (REQ-M0-062).
 *
 * @packageDocumentation
 */
import type { BlindIndexer } from '@biovigil/security';

/** Valeur du paramètre `privacy.officer` (contrat `SettingsRegistry`). */
export interface PrivacyOfficerSetting {
  personId: string;
  publicContact: string;
}

/** Vue publique du responsable (titre en FR et EN ; aucune autre donnée). */
export interface PrivacyNotice {
  configured: boolean;
  title: { fr: string; en: string };
  fullName: string | null;
  contact: string | null;
}

const TITLE = {
  fr: 'Responsable de la protection des renseignements personnels',
  en: 'Person in charge of the protection of personal information',
};

/** Construit la vue : sans paramètre, `configured: false` (la page l'indique, rien n'est inventé). */
export function buildPrivacyNotice(
  setting: PrivacyOfficerSetting | null | undefined,
  person: { fullName: string } | null,
): PrivacyNotice {
  if (!setting || !setting.publicContact.trim()) {
    return { configured: false, title: TITLE, fullName: null, contact: null };
  }
  return {
    configured: true,
    title: TITLE,
    fullName: person?.fullName ?? null,
    contact: setting.publicContact.trim(),
  };
}

/** Enregistrement indexé pour la recherche d'une personne. */
export interface IndexedRecord {
  entityType: string;
  entityId: string;
  /** Index aveugles par champ (`*_bidx`). */
  bidx: Record<string, string>;
}

/**
 * Retrouve les enregistrements d'une personne à partir d'un identifiant (courriel, nom…) sans
 * jamais comparer de valeur en clair : seul l'index aveugle du champ est comparé.
 */
export function findSubjectRecords(
  indexer: BlindIndexer,
  records: readonly IndexedRecord[],
  field: string,
  value: string,
): { entityType: string; entityId: string }[] {
  const wanted = indexer.compute(value, field);
  return records
    .filter((r) => r.bidx[field] === wanted)
    .map(({ entityType, entityId }) => ({ entityType, entityId }));
}
