/**
 * Enregistrements MedDRA de M1 (lot M1-13), alignés sur les tables `meddra_*` de
 * `packages/db/schema/m1-icsr.prisma` (lot M1-04) : version, LLT, PT, hiérarchie multiaxiale
 * PT → HLT → HLGT → SOC et libellés des niveaux HLT, HLGT et SOC, en anglais et en français.
 *
 * @packageDocumentation
 */
import type { IsoDate, IsoInstant, UUID } from '@biovigil/contracts';

/** Langue d'une distribution MedDRA. */
export type MeddraLanguage = 'en' | 'fr';

/** Niveau MedDRA libellé dans `meddra_term_name`. */
export type MeddraNamedLevel = 'hlt' | 'hlgt' | 'soc';

/** `meddra_llt`. */
export interface MeddraLltRow {
  code: number;
  nameEn: string;
  nameFr?: string;
  ptCode: number;
  /** `llt_currency = Y` (un LLT non courant reste lisible mais ne se code plus). */
  current: boolean;
}

/** `meddra_pt`. */
export interface MeddraPtRow {
  code: number;
  nameEn: string;
  nameFr?: string;
  /** SOC primaire (`pt_soc_code`). */
  primarySoc: number;
}

/** `meddra_hierarchy` (un chemin PT → HLT → HLGT → SOC ; `primary` = chemin du SOC primaire). */
export interface MeddraHierarchyRow {
  ptCode: number;
  hltCode: number;
  hlgtCode: number;
  socCode: number;
  primary: boolean;
}

/** `meddra_term_name`. */
export interface MeddraTermNameRow {
  level: MeddraNamedLevel;
  code: number;
  nameEn: string;
  nameFr?: string;
}

/** Somme de contrôle d'un fichier chargé (spec §12, contrôle 6). */
export interface MeddraFileChecksum {
  language: MeddraLanguage;
  file: string;
  sha256: string;
  bytes: number;
}

/** `meddra_version`. */
export interface MeddraVersionRecord {
  /** Ex. « 29.1 ». */
  version: string;
  languages: MeddraLanguage[];
  /** Date de publication par la MSSO (jour 0 de `M1_MEDDRA_UPVERSION`). */
  releasedAt: IsoDate;
  loadedAt: IsoInstant;
  filesSha256: MeddraFileChecksum[];
  active: boolean;
  activatedSignatureId?: UUID;
  activatedAt?: IsoInstant;
}

/** Contenu d'une version (toutes langues fusionnées). */
export interface MeddraVersionData {
  llts: MeddraLltRow[];
  pts: MeddraPtRow[];
  hierarchy: MeddraHierarchyRow[];
  termNames: MeddraTermNameRow[];
}

/** Comptes de termes par niveau (spec §12, contrôle 6). */
export interface MeddraLevelCounts {
  llt: number;
  lltNonCurrent: number;
  pt: number;
  hlt: number;
  hlgt: number;
  soc: number;
  hierarchyPaths: number;
}

/** Rapport de chargement d'une version (sans PII). */
export interface MeddraLoadReport {
  version: string;
  languages: MeddraLanguage[];
  counts: MeddraLevelCounts;
  files: MeddraFileChecksum[];
  /** Avertissements (codes stables), par ex. `fr_name_missing:llt`. */
  warnings: string[];
}

/** Résultat de recherche : LLT → PT → SOC primaire, dans la langue demandée. */
export interface MeddraSearchHit {
  version: string;
  lltCode: number;
  lltName: string;
  current: boolean;
  ptCode: number;
  ptName: string;
  primarySocCode: number;
  primarySocName: string;
}

/** Chemin hiérarchique complet d'un PT, avec libellés. */
export interface MeddraHierarchyPath {
  primary: boolean;
  hlt: { code: number; name: string };
  hlgt: { code: number; name: string };
  soc: { code: number; name: string };
}

/** Comptes de niveaux d'un contenu de version. */
export function levelCounts(d: MeddraVersionData): MeddraLevelCounts {
  const count = (l: MeddraNamedLevel) => d.termNames.filter((t) => t.level === l).length;
  return {
    llt: d.llts.length,
    lltNonCurrent: d.llts.filter((l) => !l.current).length,
    pt: d.pts.length,
    hlt: count('hlt'),
    hlgt: count('hlgt'),
    soc: count('soc'),
    hierarchyPaths: d.hierarchy.length,
  };
}
