/**
 * Énoncés des significations de signature (REQ-M0-031), déclaration d'équivalence de la signature
 * électronique (REQ-M0-026) et types d'entités auditées par `@biovigil/esign`.
 *
 * Les énoncés sont figés dans chaque `Signature` (`meaning_statement_fr`/`_en`) au moment de la
 * signature : une modification ultérieure de ce fichier ne change pas une signature existante.
 * Textes internes de BioVigil (aucune valeur réglementaire) ; QO-62 : l'AQ de Biomed confirme la
 * signification et la manifestation retenues par prudence.
 *
 * @packageDocumentation
 */
import type { EntityTypeDef, SignatureMeaning, UUID } from '@biovigil/contracts';

/** Énoncé bilingue. */
export interface BilingualStatement {
  fr: string;
  en: string;
}

/** Énoncés des significations (affichés dans la modale E9, figés dans la signature). */
export const SIGNATURE_STATEMENTS: Readonly<Record<SignatureMeaning, BilingualStatement>> = {
  authored: {
    fr: 'Je confirme être l’auteur de ce contenu.',
    en: 'I confirm that I am the author of this content.',
  },
  reviewed: {
    fr: 'Je confirme avoir revu ce contenu.',
    en: 'I confirm that I have reviewed this content.',
  },
  approved: {
    fr: 'J’approuve ce contenu.',
    en: 'I approve this content.',
  },
  submitted: {
    fr: 'Je soumets ce contenu à l’autorité destinataire.',
    en: 'I submit this content to the receiving authority.',
  },
  acknowledged: {
    fr: 'Je confirme avoir lu et compris ce contenu.',
    en: 'I confirm that I have read and understood this content.',
  },
  witnessed: {
    fr: 'Je confirme avoir été témoin de cette opération.',
    en: 'I confirm that I witnessed this operation.',
  },
};

/** Déclaration d'équivalence de la signature électronique (REQ-M0-026). */
export interface EsignDeclaration {
  /** Version acceptée par l'utilisateur (`users.esign_declaration_version`). */
  version: string;
  text: BilingualStatement;
}

/**
 * Déclaration en vigueur. Une nouvelle version exige une nouvelle acceptation avant toute
 * signature (REQ-M0-026 : « puis à chaque nouvelle version de la déclaration »).
 */
export const ESIGN_DECLARATION: EsignDeclaration = {
  version: '1.0',
  text: {
    fr:
      'Je reconnais que ma signature électronique dans BioVigil a, au sein de Biomed, la même ' +
      'valeur que ma signature manuscrite. Elle m’est propre, je ne la partage avec personne et ' +
      'chaque signature exige ma réauthentification avec MFA. Sa signification, la date et ' +
      'l’heure sont enregistrées et liées de façon indissociable au contenu signé.',
    en:
      'I acknowledge that my electronic signature in BioVigil has, within Biomed, the same value ' +
      'as my handwritten signature. It is mine alone, I share it with no one and every signature ' +
      'requires me to reauthenticate with MFA. Its meaning, date and time are recorded and ' +
      'inseparably linked to the signed content.',
  },
};

/** Méthode d'authentification enregistrée (`signatures_auth_method_chk`). */
export const ESIGN_AUTH_METHOD = 'oidc_reauth_mfa';

const m0 = (type: string, urlPath: (id: UUID) => string): EntityTypeDef => ({
  module: 'm0',
  type,
  labelKey: `entities.m0.${type}`,
  regulated: true,
  piiPaths: [],
  // Conservation indéterminée (valeur prudente, QO-64) : une signature vit aussi longtemps que sa cible.
  retentionClass: 'DEFAULT_UNCLASSIFIED',
  urlPath,
  searchable: false,
});

/**
 * Types d'entités audités par `@biovigil/esign` (à enregistrer dans le registre des types de
 * l'API) : signatures, défis (échecs de réauthentification) et instantanés signés.
 */
export const ESIGN_ENTITY_TYPES: readonly EntityTypeDef[] = [
  m0('signature', (id) => `/signatures/${id}`),
  m0('signature_challenge', (id) => `/signatures/challenges/${id}`),
  m0('signed_snapshot', (id) => `/signatures/snapshots/${id}`),
];
