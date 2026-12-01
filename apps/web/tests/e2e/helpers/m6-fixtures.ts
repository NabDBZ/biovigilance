/**
 * Réponses **synthétiques** de l'API de M6 pour les écrans des soumissions (lots M6-23 à M6-26),
 * validées par les schémas des contrats avant l'envoi. Les écritures sont consignées pour les
 * vérifications de bout en bout. Aucune donnée de Biomed, aucune adresse ni aucun numéro réel.
 */
import {
  m6BoardSchema,
  m6CertificateViewSchema,
  m6CompanyProfileViewSchema,
  m6DossierIdRequestViewSchema,
  m6DossierViewSchema,
  m6EnrollmentViewSchema,
} from '@biovigil/contracts/m6';
import type { Page, Route } from '@playwright/test';

export const uuid = (n: number) => `019acb00-0000-7000-9000-${n.toString(16).padStart(12, '0')}`;

/** Instant relatif à maintenant (les comptes à rebours sont calculés à l'écran). */
export const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

const PROFILE = uuid(0x6001);
const ORG = uuid(0x6002);
export const DOSSIER = uuid(0x6003);
const REQUEST = uuid(0x6004);

export const profile = m6CompanyProfileViewSchema.parse({
  id: PROFILE,
  organizationId: ORG,
  hcCompanyId: 'SYNTH-0001',
  repCoLastSentAt: '2027-01-10T15:00:00.000Z',
  createdAt: '2027-01-01T15:00:00.000Z',
  updatedAt: '2027-01-10T15:00:00.000Z',
  contacts: [
    {
      id: uuid(0x6010),
      companyProfileId: PROFILE,
      role: 'regulatory_primary',
      fullName: 'Contact Synthétique',
      email: 'contact@exemple.invalid',
      phone: '555-0100',
      validFrom: '2027-01-01T00:00:00.000Z',
      masked: false,
    },
    {
      id: uuid(0x6011),
      companyProfileId: PROFILE,
      role: 'ocs_official_individual',
      authority: 'HC_OCS',
      fullName: 'Masqué',
      email: 'masque@exemple.invalid',
      validFrom: '2027-01-01T00:00:00.000Z',
      masked: true,
    },
  ],
});

export const dossiers = [
  m6DossierViewSchema.parse({
    id: DOSSIER,
    dossierCode: 'p123456',
    format: 'non_ectd',
    kind: 'human_drug',
    lastSequence: 3,
    status: 'active',
    createdAt: '2027-01-02T15:00:00.000Z',
    inFlightTransmissionId: uuid(0x6030),
  }),
];

export const dossierRequest = m6DossierIdRequestViewSchema.parse({
  id: REQUEST,
  plannedFilingDate: '2027-03-15',
  status: 'draft',
  createdAt: '2027-01-12T15:00:00.000Z',
});

export const enrollments = [
  m6EnrollmentViewSchema.parse({
    id: uuid(0x6020),
    kind: 'fda_esg_account_prod',
    environment: 'production',
    status: 'in_progress',
    evidenceDocumentIds: [],
  }),
  m6EnrollmentViewSchema.parse({
    id: uuid(0x6021),
    kind: 'shortages_site',
    status: 'production',
    expiresAt: inHours(24 * 20),
    evidenceDocumentIds: [uuid(0x6099)],
  }),
];

export const certificates = [
  m6CertificateViewSchema.parse({
    id: uuid(0x6022),
    purpose: 'as2_own',
    environment: 'production',
    subjectDn: 'CN=synthetique.invalid,O=Synth',
    issuerDn: 'CN=Synth CA,O=Synth',
    serialNumber: '01',
    fingerprintSha256: 'a'.repeat(64),
    notBefore: '2026-06-01T00:00:00.000Z',
    notAfter: inHours(24 * 45),
    status: 'active',
  }),
];

export const boardItems = m6BoardSchema.parse({
  items: [
    {
      kind: 'transmission',
      id: uuid(0x6030),
      label: 'HC_OCS · portal · 019acb00',
      status: 'manual_pending',
      authority: 'HC_OCS',
      channel: 'portal',
      dueAt: inHours(20),
      owner: { role: 'qp_rsd' },
      nextAction: 'record_proof',
      href: `/submissions/transmissions/${uuid(0x6030)}`,
    },
    {
      kind: 'submission',
      id: uuid(0x6031),
      label: 'HC_MHPD · M2',
      status: 'package_validated',
      authority: 'HC_MHPD',
      channel: 'CESG_USP',
      dueAt: inHours(-3),
      owner: { role: 'regulatory_affairs' },
      nextAction: 'sign',
      href: `/submissions/packages/${uuid(0x6040)}`,
    },
    {
      kind: 'enrollment',
      id: uuid(0x6020),
      label: 'fda_esg_account_prod (production)',
      status: 'in_progress',
      dueAt: null,
      owner: { role: 'regulatory_affairs' },
      nextAction: 'advance_enrollment',
      href: '/submissions/enrollments',
    },
  ],
});

/** Écritures consignées pendant un test. */
export interface M6Calls {
  profile: unknown[];
  dossiers: unknown[];
  dossierRequests: unknown[];
  enrollments: { kind: string; body: unknown }[];
}

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

/** Intercepte l'API de M6 (profil, dossiers, démarches, tableau de suivi). */
export async function mockM6Api(page: Page): Promise<M6Calls> {
  const calls: M6Calls = { profile: [], dossiers: [], dossierRequests: [], enrollments: [] };
  await page.route('**/api/v1/m6/**', async (r) => {
    const req = r.request();
    const method = req.method();
    const p = new URL(req.url()).pathname.replace('/api/v1/m6', '');
    if (p === '/board') {
      const section = new URL(req.url()).searchParams.get('section');
      const items = boardItems.items.filter(
        (i) =>
          !section ||
          (section === 'enrollments' && i.kind === 'enrollment') ||
          (section === 'dossiers' && i.kind === 'dossier_id_request') ||
          (section === 'transmissions' && i.kind === 'transmission') ||
          (section === 'submissions' && i.kind === 'submission'),
      );
      return json(r, { items });
    }
    if (p === '/company-profile') {
      if (method === 'PUT') {
        calls.profile.push(req.postDataJSON());
        return json(r, profile);
      }
      return json(r, profile);
    }
    if (p === '/dossiers') {
      if (method === 'POST') {
        calls.dossiers.push(req.postDataJSON());
        return json(r, dossiers[0], 201);
      }
      return json(r, { items: dossiers, total: 1 });
    }
    if (p === '/dossier-id-requests') {
      if (method === 'POST') {
        calls.dossierRequests.push(req.postDataJSON());
        return json(
          r,
          { request: dossierRequest, deadlineId: uuid(0x6005), taskId: uuid(0x6006) },
          201,
        );
      }
      return json(r, { items: [dossierRequest], total: 1 });
    }
    if (p === '/enrollments') return json(r, enrollments);
    if (p.startsWith('/enrollments/') && method === 'PUT') {
      calls.enrollments.push({ kind: p.split('/')[2] ?? '', body: req.postDataJSON() });
      return json(r, enrollments[0]);
    }
    if (p === '/certificates') return json(r, certificates);
    return json(r, { error: { code: 'NOT_FOUND' } }, 404);
  });
  return calls;
}
