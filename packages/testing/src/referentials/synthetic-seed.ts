/**
 * Données de référence **synthétiques** des simulacres : aucune organisation, personne ou DIN
 * réels (DIN fictifs `99xxxxxx`, noms « synthétiques », domaines `exemple.test`).
 *
 * @packageDocumentation
 */
import type {
  AuthorizationView,
  OrganizationView,
  PartnerView,
  PersonView,
  PresentationView,
  ProductView,
  SubstanceView,
  UUID,
} from '@biovigil/contracts';

const id = (n: number) => `0190a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}` as UUID;

/** Identifiants fixes des données synthétiques. */
export const SEED_IDS = {
  orgBiomed: id(0xb001),
  orgPartnerIndia: id(0xb002),
  orgHostingOntario: id(0xb003),
  partnerIndia: id(0xb102),
  substanceA: id(0x5001),
  substanceNarcotic: id(0x5002),
  productA: id(0x7001),
  productB: id(0x7002),
  productC: id(0x7003),
  presentationA1: id(0x7101),
  presentationA2: id(0x7102),
  presentationB1: id(0x7201),
  presentationC1: id(0x7301),
  personPvHead: id(0xc002),
  personQaHead: id(0xc003),
  personPrivacyOfficer: id(0xc001),
  authorizationDinA1: id(0xa001),
} as const;

/** Jeu de données synthétique initial des référentiels. */
export interface ReferentialSeed {
  organizations: OrganizationView[];
  partners: PartnerView[];
  substances: SubstanceView[];
  products: Omit<ProductView, 'presentations'>[];
  presentations: PresentationView[];
  persons: PersonView[];
  authorizations: AuthorizationView[];
}

/** Construit une copie fraîche du jeu de données synthétique. */
export function syntheticReferentialSeed(): ReferentialSeed {
  return {
    organizations: [
      {
        id: SEED_IDS.orgBiomed,
        legalName: 'Biomed (synthétique)',
        address: { line1: '1 rue Synthétique', city: 'Québec', province: 'QC', country: 'CA' },
        countryCode: 'CA',
        provinceCode: 'QC',
        roles: ['biomed'],
      },
      {
        id: SEED_IDS.orgPartnerIndia,
        legalName: 'Partenaire fictif Inde',
        address: { line1: '1 Synthetic Road', city: 'Ville fictive', country: 'IN' },
        countryCode: 'IN',
        roles: ['licensor'],
      },
      {
        id: SEED_IDS.orgHostingOntario,
        legalName: 'Hébergeur fictif Ontario',
        address: { line1: '1 Synthetic Street', city: 'Toronto', province: 'ON', country: 'CA' },
        countryCode: 'CA',
        provinceCode: 'ON',
        roles: ['hosting_provider'],
      },
    ],
    partners: [
      {
        id: SEED_IDS.partnerIndia,
        organizationId: SEED_IDS.orgPartnerIndia,
        partnerType: 'licensor',
        active: true,
      },
    ],
    substances: [
      {
        id: SEED_IDS.substanceA,
        innFr: 'synthétamine',
        innEn: 'synthetamine',
        rsdSchedule: 'none',
        symbol: 'none',
      },
      {
        id: SEED_IDS.substanceNarcotic,
        innFr: 'fictimorphone',
        innEn: 'fictimorphone',
        rsdSchedule: 'annex1_narcotic',
        symbol: 'N',
      },
    ],
    products: [
      {
        id: SEED_IDS.productA,
        brandName: 'SYNTHÉTAMINE (synthétique)',
        dosageForm: 'comprimé',
        route: 'orale',
        sterile: false,
        status: 'marketed',
        substanceIds: [SEED_IDS.substanceA],
      },
      {
        id: SEED_IDS.productB,
        brandName: 'FICTIMORPHONE (synthétique)',
        dosageForm: 'solution injectable',
        route: 'intraveineuse',
        sterile: true,
        status: 'authorized',
        substanceIds: [SEED_IDS.substanceNarcotic],
      },
      {
        id: SEED_IDS.productC,
        brandName: 'PRODUIT EN DÉVELOPPEMENT (synthétique)',
        dosageForm: 'capsule',
        route: 'orale',
        sterile: false,
        status: 'development',
        substanceIds: [SEED_IDS.substanceA],
      },
    ],
    presentations: [
      {
        id: SEED_IDS.presentationA1,
        productId: SEED_IDS.productA,
        strength: '10 mg',
        din: '99000001',
        dinStatus: 'marketed',
      },
      {
        id: SEED_IDS.presentationA2,
        productId: SEED_IDS.productA,
        strength: '20 mg',
        din: '99000002',
        dinStatus: 'assigned',
      },
      {
        id: SEED_IDS.presentationB1,
        productId: SEED_IDS.productB,
        strength: '1 mg/mL',
        din: '99000003',
        dinStatus: 'assigned',
      },
      {
        id: SEED_IDS.presentationC1,
        productId: SEED_IDS.productC,
        strength: '5 mg',
        dinStatus: 'pending',
      },
    ],
    persons: [
      {
        id: SEED_IDS.personPrivacyOfficer,
        organizationId: SEED_IDS.orgBiomed,
        fullName: 'Personne synthétique RP',
        title: 'Responsable de la protection des RP',
        workEmail: 'responsable-rp@exemple.test',
        regulatoryRoles: [{ id: id(0xd001), role: 'privacy_officer', validFrom: '2026-01-01' }],
      },
      {
        id: SEED_IDS.personPvHead,
        organizationId: SEED_IDS.orgBiomed,
        fullName: 'Personne synthétique PV',
        workEmail: 'pv@exemple.test',
        regulatoryRoles: [
          { id: id(0xd002), role: 'pv_head', validFrom: '2026-01-01' },
          { id: id(0xd003), role: 'qhp', validFrom: '2026-01-01', validTo: '2026-06-30' },
        ],
      },
      {
        id: SEED_IDS.personQaHead,
        organizationId: SEED_IDS.orgBiomed,
        fullName: 'Personne synthétique AQ',
        workEmail: 'aq@exemple.test',
        regulatoryRoles: [{ id: id(0xd004), role: 'qa_head', validFrom: '2026-01-01' }],
      },
    ],
    authorizations: [
      {
        id: SEED_IDS.authorizationDinA1,
        type: 'din',
        number: '99000001',
        status: 'active',
        holderOrganizationId: SEED_IDS.orgBiomed,
        productPresentationId: SEED_IDS.presentationA1,
        issuedAt: '2026-01-15',
      },
    ],
  };
}
