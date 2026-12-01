/**
 * Canal portail assisté (lot M6-18 ; §3.2 étape 3, §11.2 ; REQ-M6-029, REQ-M6-032).
 *
 * BioVigil **n'automatise jamais** la saisie dans un portail (CSPS du BSC, site des pénuries,
 * portail de l'INESSS) : il prépare une tâche assistée (liste de contrôle, données à copier
 * sans renseignement personnel), puis l'utilisateur dépose la preuve (confirmation PDF ou
 * capture) avec le numéro de confirmation. Aucune URL de portail n'est préréglée : elle vient de
 * la configuration du canal (`portalUrl`, HTTPS seulement).
 *
 * @packageDocumentation
 */

/** Profil d'un portail assisté. */
export interface PortalProfile {
  /** Clé stable du portail. */
  readonly key: 'csps' | 'shortages' | 'inesss' | 'generic';
  /** Rôle responsable de la preuve et de la soumission. */
  readonly owner: string;
  /** Seul le « représentant officiel » peut soumettre (REQ-M6-029). */
  readonly officialRepresentativeOnly: boolean;
  /** Clés i18n `m6.assist.<clé>` de la liste de contrôle, dans l'ordre. */
  readonly checklist: readonly string[];
}

const COMMON_STEPS = [
  'copy_data',
  'submit_form',
  'save_confirmation',
  'record_confirmation_number',
] as const;

/** Profils par autorité (valeurs de la spec ; aucune URL). */
export const PORTAL_PROFILES: Readonly<Record<string, PortalProfile>> = {
  HC_OCS: {
    key: 'csps',
    owner: 'qp_rsd',
    officialRepresentativeOnly: true,
    checklist: ['open_portal', 'login_official_representative', ...COMMON_STEPS],
  },
  HC_SHORTAGES: {
    key: 'shortages',
    owner: 'regulatory_affairs',
    officialRepresentativeOnly: false,
    checklist: ['open_portal', 'login', ...COMMON_STEPS, 'check_password_age'],
  },
  INESSS: {
    key: 'inesss',
    owner: 'regulatory_affairs',
    officialRepresentativeOnly: false,
    checklist: ['open_portal', 'login', ...COMMON_STEPS],
  },
};

/** Profil générique (autorité sans profil dédié). */
export const GENERIC_PORTAL_PROFILE: PortalProfile = {
  key: 'generic',
  owner: 'regulatory_affairs',
  officialRepresentativeOnly: false,
  checklist: ['open_portal', ...COMMON_STEPS],
};

/** Profil du portail d'une autorité. */
export function portalProfile(authority: string): PortalProfile {
  return PORTAL_PROFILES[authority] ?? GENERIC_PORTAL_PROFILE;
}

const CONFIRMATION_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/\- ]{2,98}[A-Za-z0-9]$/;

/** Numéro de confirmation valide : 4 à 100 caractères, lettres, chiffres et `._/- `. */
export function validateConfirmationNumber(raw: string | undefined): {
  ok: boolean;
  value?: string;
} {
  const value = raw?.trim();
  if (!value || !CONFIRMATION_PATTERN.test(value)) return { ok: false };
  return { ok: true, value };
}

/** Donnée à copier dans le portail (sans PII : références et pièces seulement). */
export interface PortalCopyField {
  key: string;
  value: string;
}

/** Données à copier : référence BioVigil, autorité, liste des pièces (noms, SHA-256). */
export function portalCopyData(input: {
  reference: string;
  authority: string;
  attachments: readonly { fileName: string; sha256: string }[];
}): PortalCopyField[] {
  return [
    { key: 'reference', value: input.reference },
    { key: 'authority', value: input.authority },
    ...input.attachments.map((a, i) => ({
      key: `attachment_${i + 1}`,
      value: `${a.fileName} ${a.sha256}`,
    })),
  ];
}

/** Preuves acceptées par un portail. */
export const PORTAL_PROOF_KINDS = [
  'portal_confirmation_pdf',
  'portal_screenshot',
  'auto_reply',
  'manual_note',
] as const;

/** Preuves qui exigent un numéro de confirmation (délivré par le portail). */
export const PORTAL_PROOF_KINDS_WITH_NUMBER: readonly string[] = [
  'portal_confirmation_pdf',
  'portal_screenshot',
];
