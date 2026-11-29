/** Sources synthétiques des fournisseurs M0 (aucune donnée réelle ; DIN `99xxxxxx`). */
import type {
  AuthorizationView,
  OrganizationView,
  PersonView,
  PresentationView,
  ProductView,
  SubstanceView,
  UUID,
} from '@biovigil/contracts';
import type { M0MergeSources } from '../../src/merge/index.js';

const id = (n: number) => `0190a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}` as UUID;

export const IDS = {
  org: id(0xb001),
  product: id(0x7001),
  substanceA: id(0x5001),
  substanceN: id(0x5002),
  presentation: id(0x7101),
  authorization: id(0xa001),
  person: id(0xc002),
  version: id(0xd001),
  user: id(0xe001),
} as const;

export function syntheticSources(now = new Date('2026-11-28T15:30:00Z')) {
  const organization: OrganizationView = {
    id: IDS.org,
    legalName: 'Biomed (synthétique)',
    neq: '1234567890',
    address: {
      line1: '1 rue Synthétique',
      city: 'Québec',
      province: 'QC',
      postalCode: 'G1A 0A0',
      country: 'CA',
    },
    countryCode: 'CA',
    provinceCode: 'QC',
    roles: ['biomed'],
  };
  const substances: Record<string, SubstanceView> = {
    [IDS.substanceA]: {
      id: IDS.substanceA,
      innFr: 'synthétamine',
      innEn: 'synthetamine',
      rsdSchedule: 'none',
      symbol: 'none',
    },
    [IDS.substanceN]: {
      id: IDS.substanceN,
      innFr: 'fictimorphone',
      innEn: 'fictimorphone',
      rsdSchedule: 'annex1_narcotic',
      symbol: 'N',
    },
  };
  const product: ProductView = {
    id: IDS.product,
    brandName: 'SYNTHÉTAMINE (synthétique)',
    dosageForm: 'comprimé',
    route: 'orale',
    sterile: false,
    status: 'marketed',
    substanceIds: [IDS.substanceA, IDS.substanceN],
    presentations: [],
  };
  const presentation: PresentationView = {
    id: IDS.presentation,
    productId: IDS.product,
    strength: '10 mg',
    din: '99000001',
    dinStatus: 'marketed',
    marketDate: '2026-03-01',
  };
  const authorization: AuthorizationView = {
    id: IDS.authorization,
    type: 'din',
    number: '99000001',
    status: 'active',
    holderOrganizationId: IDS.org,
    issuedAt: '2026-01-15',
  };
  const persons: PersonView[] = [
    {
      id: IDS.person,
      organizationId: IDS.org,
      fullName: 'Personne Synthétique',
      title: 'Responsable PV (synthétique)',
      regulatoryRoles: [{ id: id(0xc102), role: 'pv_head', validFrom: '2026-01-01' }],
    },
  ];
  const sources: M0MergeSources & {
    presentation: PresentationView;
  } = {
    presentation,
    getOrganization: async () => organization,
    getProduct: async () => product,
    getSubstance: async (sid) => substances[sid] as SubstanceView,
    getPresentation: async () => sources.presentation,
    getAuthorization: async () => authorization,
    listPersonsByRole: async (role) =>
      persons.filter((p) => p.regulatoryRoles.some((r) => r.role === role)),
    getDocumentVersion: async () => ({
      number: 'BIO-SOP-PV-001',
      version: '1.0',
      title: 'Procédure synthétique',
      effectiveAt: '2026-12-01T05:00:00.000Z',
    }),
    getUserDisplayName: async () => 'Utilisateur synthétique',
    now: () => now,
  };
  return sources;
}
