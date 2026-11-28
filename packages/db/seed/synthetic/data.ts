/**
 * Jeu d'amorçage 100 % SYNTHÉTIQUE de BioVigil (lot M0-04).
 *
 * - Aucune donnée de patient, de déclarant ni de personne réelle.
 * - Les DIN commencent par « 99 » et sont FICTIFS (données de test, jamais attribués par Santé Canada).
 * - Les courriels utilisent le domaine réservé `example.test` ; l'émetteur OIDC est fictif.
 * - Les teneurs, formats et formes pharmaceutiques sont illustratifs (aucune valeur d'homologation).
 * - Aucun jour férié n'est amorcé : M0 n'en fournit pas les dates (liste à confirmer, M0 §11).
 *
 * Les identifiants sont des UUID v7 déterministes (horodatage fixe) pour rendre l'amorçage idempotent.
 */

export const SYNTHETIC_MARKER = 'SYNTHÉTIQUE — données de test';

/** UUID v7 déterministe : horodatage fixe 0x019acb000000, version 7, variante 8, suffixe = n. */
export function seedId(n: number): string {
  const suffix = n.toString(16).padStart(12, '0');
  return `019acb00-0000-7000-8000-${suffix}`;
}

/** Plages d'identifiants par entité. */
const ID = {
  org: 0x100,
  partner: 0x200,
  substance: 0x300,
  product: 0x400,
  presentation: 0x500,
  user: 0x600,
  assignment: 0x700,
  person: 0x800,
  personRole: 0x900,
} as const;

const fictiveAddress = (city: string, province: string | null, country: string) => ({
  line1: '0, voie fictive (données synthétiques)',
  city,
  province,
  postalCode: null,
  country,
  synthetic: true,
});

export interface SeedOrganization {
  id: string;
  legalName: string;
  countryCode: string;
  provinceCode: string | null;
  roles: (
    | 'biomed'
    | 'licensor'
    | 'cmo'
    | 'three_pl'
    | 'cro'
    | 'distributor'
    | 'pv_vendor'
    | 'hosting_provider'
    | 'authority'
    | 'other'
  )[];
  address: Record<string, unknown>;
}

export const organizations: SeedOrganization[] = [
  {
    id: seedId(ID.org + 1),
    legalName: 'Biomed (organisation synthétique de test)',
    countryCode: 'CA',
    provinceCode: 'QC',
    roles: ['biomed'],
    address: fictiveAddress('Québec', 'QC', 'CA'),
  },
  {
    // Partenaire nommé dans CONTEXTE_BIOMED.md ; adresse et rattachements fictifs.
    id: seedId(ID.org + 2),
    legalName: 'Rusan Pharma (partenaire, données synthétiques)',
    countryCode: 'IN',
    provinceCode: null,
    roles: ['licensor', 'pv_vendor'],
    address: fictiveAddress('Ville fictive', null, 'IN'),
  },
  {
    id: seedId(ID.org + 3),
    legalName: 'Concédant Fictif Alpha inc.',
    countryCode: 'CA',
    provinceCode: 'ON',
    roles: ['licensor'],
    address: fictiveAddress('Ville fictive', 'ON', 'CA'),
  },
  {
    id: seedId(ID.org + 4),
    legalName: 'Logistique Fictive Gamma (3PL)',
    countryCode: 'CA',
    provinceCode: 'QC',
    roles: ['three_pl'],
    address: fictiveAddress('Ville fictive', 'QC', 'CA'),
  },
  {
    id: seedId(ID.org + 5),
    legalName: 'Hébergeur Fictif Delta',
    countryCode: 'CA',
    provinceCode: 'QC',
    roles: ['hosting_provider'],
    address: fictiveAddress('Ville fictive', 'QC', 'CA'),
  },
];

export interface SeedPartner {
  id: string;
  organizationId: string;
  partnerType:
    | 'licensor'
    | 'cmo'
    | 'three_pl'
    | 'cro'
    | 'distributor'
    | 'pv_vendor'
    | 'hosting_provider'
    | 'it_vendor';
}

export const partners: SeedPartner[] = [
  { id: seedId(ID.partner + 1), organizationId: seedId(ID.org + 2), partnerType: 'licensor' },
  { id: seedId(ID.partner + 2), organizationId: seedId(ID.org + 2), partnerType: 'pv_vendor' },
  { id: seedId(ID.partner + 3), organizationId: seedId(ID.org + 3), partnerType: 'licensor' },
  { id: seedId(ID.partner + 4), organizationId: seedId(ID.org + 4), partnerType: 'three_pl' },
  {
    id: seedId(ID.partner + 5),
    organizationId: seedId(ID.org + 5),
    partnerType: 'hosting_provider',
  },
];

/** Concédant fictif utilisé pour tous les produits (aucun lien réel produit ↔ concédant n'est affirmé). */
const FICTIVE_LICENSOR = seedId(ID.partner + 3);

type Schedule =
  | 'annex1_narcotic'
  | 'annex2_part1_controlled'
  | 'annex2_part3_anabolic'
  | 'targeted'
  | 'restricted'
  | 'none';

export interface SeedSubstance {
  id: string;
  key: string;
  innFr: string;
  innEn: string;
  rsdSchedule: Schedule;
  symbol: 'N' | 'C' | 'T' | 'none';
  atcCode: string | null;
}

/**
 * Classement RSD selon CONTEXTE_BIOMED.md. Symboles : N (annexe 1), C (annexe 2 partie 1).
 * Testostérone (annexe 2 partie 3) : symbole à confirmer (question ouverte du lot M0-04) ;
 * valeur prudente « C » (produit traité comme désigné). Naloxone : non désignée.
 * Codes ATC : renseignés à titre indicatif, à valider par M5 avant tout usage réglementaire.
 */
export const substances: SeedSubstance[] = [
  {
    key: 'semaglutide',
    innFr: 'sémaglutide',
    innEn: 'semaglutide',
    rsdSchedule: 'none',
    symbol: 'none',
    atcCode: 'A10BJ06',
  },
  {
    key: 'methylphenidate',
    innFr: 'méthylphénidate',
    innEn: 'methylphenidate',
    rsdSchedule: 'annex2_part1_controlled',
    symbol: 'C',
    atcCode: 'N06BA04',
  },
  {
    key: 'lisdexamfetamine',
    innFr: 'lisdexamfétamine',
    innEn: 'lisdexamfetamine',
    rsdSchedule: 'annex2_part1_controlled',
    symbol: 'C',
    atcCode: 'N06BA12',
  },
  {
    key: 'amphetamine',
    innFr: 'amphétamine',
    innEn: 'amphetamine',
    rsdSchedule: 'annex2_part1_controlled',
    symbol: 'C',
    atcCode: 'N06BA01',
  },
  {
    key: 'buprenorphine',
    innFr: 'buprénorphine',
    innEn: 'buprenorphine',
    rsdSchedule: 'annex1_narcotic',
    symbol: 'N',
    atcCode: 'N07BC01',
  },
  {
    key: 'naloxone',
    innFr: 'naloxone',
    innEn: 'naloxone',
    rsdSchedule: 'none',
    symbol: 'none',
    atcCode: 'V03AB15',
  },
  {
    key: 'methadone',
    innFr: 'méthadone',
    innEn: 'methadone',
    rsdSchedule: 'annex1_narcotic',
    symbol: 'N',
    atcCode: 'N07BC02',
  },
  {
    key: 'tapentadol',
    innFr: 'tapentadol',
    innEn: 'tapentadol',
    rsdSchedule: 'annex1_narcotic',
    symbol: 'N',
    atcCode: 'N02AX06',
  },
  {
    key: 'oxycodone',
    innFr: 'oxycodone',
    innEn: 'oxycodone',
    rsdSchedule: 'annex1_narcotic',
    symbol: 'N',
    atcCode: 'N02AA05',
  },
  {
    key: 'testosterone',
    innFr: 'testostérone',
    innEn: 'testosterone',
    rsdSchedule: 'annex2_part3_anabolic',
    symbol: 'C',
    atcCode: 'G03BA03',
  },
  {
    key: 'hydromorphone',
    innFr: 'hydromorphone',
    innEn: 'hydromorphone',
    rsdSchedule: 'annex1_narcotic',
    symbol: 'N',
    atcCode: 'N02AA03',
  },
].map((s, i) => ({ ...s, id: seedId(ID.substance + i + 1) }) as SeedSubstance);

const substanceId = (key: string): string => {
  const s = substances.find((x) => x.key === key);
  if (!s) throw new Error(`Substance inconnue dans le jeu synthétique : ${key}`);
  return s.id;
};

export interface SeedPresentation {
  id: string;
  strength: string;
  din: string;
  unitsPerPack: number;
  substanceAmountPerUnitMg: string;
}

export interface SeedProduct {
  id: string;
  brandName: string;
  dosageForm: string;
  route: string;
  sterile: boolean;
  storageCondition: string | null;
  substanceIds: string[];
  presentations: SeedPresentation[];
}

/** DIN fictif de test : « 99 » + 6 chiffres (8 chiffres, conforme au CHECK). */
export const fictiveDin = (n: number): string => `99${n.toString().padStart(6, '0')}`;

let dinCounter = 0;
let presentationCounter = 0;
const pres = (strength: string, mgPerUnit: string, unitsPerPack: number): SeedPresentation => {
  dinCounter += 1;
  presentationCounter += 1;
  return {
    id: seedId(ID.presentation + presentationCounter),
    strength,
    din: fictiveDin(dinCounter),
    unitsPerPack,
    substanceAmountPerUnitMg: mgPerUnit,
  };
};

/**
 * Les 10 produits de CONTEXTE_BIOMED.md (teneurs et formats illustratifs, DIN fictifs).
 * « Bio-Méthylphénidate ER 36 mg » porte le DIN fictif 99000001, comme dans les scénarios de M0 §13.
 */
export const products: SeedProduct[] = [
  {
    brandName: 'Bio-Méthylphénidate ER',
    dosageForm: 'tablet_extended_release',
    route: 'oral',
    sterile: false,
    storageCondition: null,
    substanceIds: [substanceId('methylphenidate')],
    presentations: [pres('36 mg', '36', 100), pres('18 mg', '18', 100)],
  },
  {
    brandName: 'Bio-Sémaglutide',
    dosageForm: 'solution_for_injection',
    route: 'subcutaneous',
    sterile: true,
    storageCondition: '2-8 °C',
    substanceIds: [substanceId('semaglutide')],
    presentations: [pres('1 mg/dose', '1', 1)],
  },
  {
    brandName: 'Bio-Lisdexamfétamine',
    dosageForm: 'capsule',
    route: 'oral',
    sterile: false,
    storageCondition: null,
    substanceIds: [substanceId('lisdexamfetamine')],
    presentations: [pres('30 mg', '30', 100)],
  },
  {
    brandName: 'Bio-Amphétamine XR',
    dosageForm: 'capsule_extended_release',
    route: 'oral',
    sterile: false,
    storageCondition: null,
    substanceIds: [substanceId('amphetamine')],
    presentations: [pres('20 mg', '20', 100)],
  },
  {
    brandName: 'Bio-Buprénorphine/naloxone',
    dosageForm: 'tablet_sublingual',
    route: 'sublingual',
    sterile: false,
    storageCondition: null,
    substanceIds: [substanceId('buprenorphine'), substanceId('naloxone')],
    presentations: [pres('2 mg/0,5 mg', '2', 30)],
  },
  {
    brandName: 'Bio-Méthadone',
    dosageForm: 'oral_solution',
    route: 'oral',
    sterile: false,
    storageCondition: null,
    substanceIds: [substanceId('methadone')],
    presentations: [pres('10 mg/mL', '10', 100)],
  },
  {
    brandName: 'Bio-Tapentadol',
    dosageForm: 'tablet',
    route: 'oral',
    sterile: false,
    storageCondition: null,
    substanceIds: [substanceId('tapentadol')],
    presentations: [pres('50 mg', '50', 100)],
  },
  {
    brandName: 'Bio-Oxycodone',
    dosageForm: 'tablet',
    route: 'oral',
    sterile: false,
    storageCondition: null,
    substanceIds: [substanceId('oxycodone')],
    presentations: [pres('10 mg', '10', 100)],
  },
  {
    brandName: 'Bio-Testostérone cypionate inj.',
    dosageForm: 'solution_for_injection',
    route: 'intramuscular',
    sterile: true,
    storageCondition: null,
    substanceIds: [substanceId('testosterone')],
    presentations: [pres('100 mg/mL', '100', 1)],
  },
  {
    brandName: 'Bio-Hydromorphone inj.',
    dosageForm: 'solution_for_injection',
    route: 'intravenous',
    sterile: true,
    storageCondition: null,
    substanceIds: [substanceId('hydromorphone')],
    presentations: [pres('10 mg/mL', '10', 1)],
  },
].map((p, i) => ({ ...p, id: seedId(ID.product + i + 1) }));

export const productLicensorPartnerId = FICTIVE_LICENSOR;

/** Les 11 rôles RBAC (04 §5.1) ; les permissions sont ajoutées par le lot M0-13. */
export const roles: { code: string; privileged: boolean }[] = [
  { code: 'admin_system', privileged: true },
  { code: 'pv_head', privileged: true },
  { code: 'pv_specialist', privileged: false },
  { code: 'medical_reviewer', privileged: false },
  { code: 'qp_rsd', privileged: true },
  { code: 'qa', privileged: true },
  { code: 'regulatory_affairs', privileged: false },
  { code: 'read_only_auditor', privileged: false },
  { code: 'employee', privileged: false },
  { code: 'privacy_officer', privileged: true },
  { code: 'executive_reader', privileged: false },
];

export const SYNTHETIC_OIDC_ISSUER = 'https://login.example.test/biovigil-synthetic/v2.0';

export interface SeedUser {
  id: string;
  roleCode: string;
  email: string;
  displayName: string;
  accessExpiresAt: Date | null;
}

/** Un utilisateur fictif par rôle (chacun reçoit aussi le rôle de base `employee`, INT-13). */
export const users: SeedUser[] = roles
  .filter((r) => r.code !== 'employee')
  .map((r, i) => ({
    id: seedId(ID.user + i + 1),
    roleCode: r.code,
    email: `${r.code.replace(/_/g, '.')}@example.test`,
    displayName: `Utilisateur fictif ${r.code} (test)`,
    // Inspecteur : compte nominatif à durée limitée ≤ 30 j (04 §5.1), à partir du 2026-11-28.
    accessExpiresAt: r.code === 'read_only_auditor' ? new Date('2026-12-28T05:00:00.000Z') : null,
  }));

export const userId = (roleCode: string): string => {
  const u = users.find((x) => x.roleCode === roleCode);
  if (!u) throw new Error(`Utilisateur synthétique absent : ${roleCode}`);
  return u.id;
};

export const ids = { ID, seedId };

/** Désignations réglementaires fictives (PersonRegulatoryRole) rattachées aux utilisateurs synthétiques. */
export const designations: {
  roleCode: string;
  regulatoryRole:
    | 'rp'
    | 'qp'
    | 'aqp'
    | 'pv_head'
    | 'pv_head_alternate'
    | 'qa_head'
    | 'privacy_officer'
    | 'qhp';
}[] = [
  { roleCode: 'pv_head', regulatoryRole: 'pv_head' },
  { roleCode: 'qp_rsd', regulatoryRole: 'qp' },
  { roleCode: 'qa', regulatoryRole: 'qa_head' },
  { roleCode: 'privacy_officer', regulatoryRole: 'privacy_officer' },
  { roleCode: 'medical_reviewer', regulatoryRole: 'qhp' },
];
