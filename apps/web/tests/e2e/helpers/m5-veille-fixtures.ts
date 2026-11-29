/**
 * Réponses **synthétiques** de l'API de M5 pour les écrans de la veille et des concédants
 * (lots M5-35 à M5-38, E2), validées par les schémas des contrats avant l'envoi. Les requêtes
 * d'écriture sont consignées pour les vérifications de bout en bout. Aucune donnée de Biomed.
 */
import {
  m5AlertSchema,
  m5AuthorityQuestionSchema,
  m5ExternalProductSchema,
  m5LegacyImportReportSchema,
  m5LicensorDealSchema,
  m5ProductRegistrationSchema,
  m5ReferenceVersionSchema,
  m5RegulatoryItemSchema,
  m5SearchSchema,
  m5SourceSchema,
  m5WatchlistEntrySchema,
} from '@biovigil/contracts/m5';
import type { Page, Route } from '@playwright/test';
import { PRESENTATION, PRODUCT } from './m5-fixtures';

const uuid = (n: number) => `019acb00-0000-7000-9000-${n.toString(16).padStart(12, '0')}`;
const NOW = '2027-02-01T15:00:00.000Z';
export const DEAL = uuid(0x7001);
const ALERT = uuid(0x7002);
const ITEM = uuid(0x7003);
const QUESTION = uuid(0x7004);
const SOURCE = uuid(0x7005);
const SEARCH = uuid(0x7006);
const FILE = uuid(0x7007);
const RUN = uuid(0x7008);

const DILIGENCE = [
  'BDPP_STATUS',
  'PATENT_DATA_PROT',
  'FTO_OPINION',
  'SITE_LOCATION',
  'QA_AUDIT',
  'QUALITY_AGREEMENT',
  'PV_AGREEMENT',
  'SUPPLY_AGREEMENT',
  'PRICING',
  'TERM_EXCLUSIVITY',
];

export const deal = m5LicensorDealSchema.parse({
  id: DEAL,
  partnerId: null,
  candidateName: 'SYNTH Pharma Inc.',
  productId: PRODUCT,
  profile: 'mid_size',
  stage: 'contacted',
  priority: 5,
  licensorDrugCodes: [900001],
  licensorDins: ['99000901'],
  manufacturesInCanada: null,
  mraCountry: null,
  ndaSignedAt: null,
  loiSignedAt: null,
  agreementSignedAt: null,
  agreementDocumentId: null,
  loaReceivedAt: null,
  loaDocumentId: null,
  nextStep: 'Relance SYNTH',
  nextStepDueAt: '2027-02-15T15:00:00.000Z',
  ownerUserId: null,
  abandonReason: null,
  contacts: [
    {
      id: uuid(0x7101),
      fullName: { masked: true, kind: 'contact' },
      email: { masked: true, kind: 'contact' },
      phone: null,
      roleTitle: 'Directeur SYNTH',
    },
  ],
  diligence: DILIGENCE.map((itemCode) => ({
    itemCode,
    status: itemCode === 'QA_AUDIT' ? 'ok' : 'todo',
    dueAt: null,
    evidenceDocumentId: null,
  })),
  createdAt: NOW,
  updatedAt: NOW,
});

const watchEntry = m5WatchlistEntrySchema.parse({
  id: uuid(0x7201),
  kind: 'ingredient',
  value: 'synthetamine',
  label: 'Synthétamine',
  productId: null,
  substanceId: null,
  role: 'our_molecule',
  sourceCodes: [],
  active: true,
});

const product = m5ExternalProductSchema.parse({
  drugCode: 900001,
  din: '99000901',
  brandName: 'SYNTH-GEN',
  companyName: 'SYNTH PHARMA',
  status: 'Marketed',
  statusDate: '2027-01-05',
  schedules: [],
  ingredients: [{ name: 'SYNTHETAMINE', strength: '30', unit: 'MG' }],
  lastSeenAt: NOW,
});

const alert = (status: 'new' | 'actionable') =>
  m5AlertSchema.parse({
    id: ALERT,
    type: 'new_din',
    severity: 'high',
    status,
    title: 'Nouveau DIN SYNTH sur Synthétamine',
    summary: 'SYNTH-GEN (SYNTH PHARMA) : Marketed.',
    entityType: 'M5ExternalDrugProduct',
    entityId: '900001',
    watchlistEntryId: watchEntry.id,
    productId: null,
    dealId: null,
    runId: null,
    triagedById: null,
    triagedAt: null,
    decisionReason: null,
    taskId: null,
    triageDueAt: '2027-02-02T05:00:00.000Z',
    createdAt: NOW,
    updatedAt: NOW,
  });

const regItem = (status: 'detected' | 'screened') =>
  m5RegulatoryItemSchema.parse({
    id: ITEM,
    sourceId: SOURCE,
    externalId: 'gz-synth-1',
    title: 'Règlement SYNTH modifiant le RSD',
    url: 'https://exemple.test/gz',
    jurisdiction: 'federal',
    docKind: 'regulation_proposed',
    publishedAt: NOW,
    effectiveDate: null,
    commentDeadline: '2027-02-26',
    detectedAt: NOW,
    matchedKeywords: ['substances désignées'],
    scope: 2,
    nature: 2,
    urgency: 1,
    score: 5,
    impact: 'high',
    impactRationale: null,
    affectedAreas: [],
    affectedModules: [],
    affectedAuthorizationIds: [],
    status,
    assessedById: null,
    assessedAt: null,
    reviewDocVersionId: null,
  });

const question = (status: 'draft' | 'sent') =>
  m5AuthorityQuestionSchema.parse({
    id: QUESTION,
    code: 'M5-Q-SYNTH-1',
    authority: 'HC_PDD',
    contact: null,
    question: 'Question synthétique ?',
    status,
    sentAt: status === 'sent' ? NOW : null,
    answeredAt: null,
    answerSummary: null,
    answerDocumentId: null,
    blockingMilestoneIds: [],
  });

const source = m5SourceSchema.parse({
  id: SOURCE,
  code: 'S09',
  connectorKey: 'recalls',
  name: 'Rappels et avis de sécurité',
  baseUrl: 'https://recalls-rappels.canada.ca/',
  format: 'json',
  publisherFrequency: 'quotidienne',
  pollCron: '0 6 * * *',
  licence: 'OGL-Canada-2.0',
  attribution: 'Contient de l’information visée par la Licence du gouvernement ouvert – Canada',
  enabled: false,
  lastSuccessAt: null,
  lastFailureAt: null,
  consecutiveFailures: 2,
  verification: 'confirmed',
});

const search = m5SearchSchema.parse({
  searchRecordId: SEARCH,
  sourceDetail: 'bdpp_web',
  queryText: 'SYNTHETAMINE 30 mg',
  endpointUrl: null,
  performedBy: 'user',
  performedAt: NOW,
  responseSha256: null,
  resultSummary: '1 produit commercialisé',
  conclusion: null,
  legacy: false,
  verification: 'to_confirm',
  items: [],
});

const fee = m5ReferenceVersionSchema.parse({
  id: uuid(0x7301),
  kind: 'fee',
  code: 'HC_FEE_ADMIN_SUB',
  version: 1,
  labelFr: 'Présentation administrative (SYNTH)',
  labelEn: 'Administrative submission (SYNTH)',
  amountCad: '1049.00',
  totalDays: null,
  effectiveFrom: '2027-04-01',
  effectiveTo: null,
  sourceUrl: 'https://exemple.test/frais',
  verification: 'confirmed',
  searchRecordId: null,
  proposedById: uuid(0x7302),
  verifiedById: uuid(0x7303),
  verifiedAt: NOW,
  status: 'active',
});

const registration = m5ProductRegistrationSchema.parse({
  productId: PRODUCT,
  presentations: [{ presentationId: PRESENTATION, din: null, strength: '36 mg' }],
  authorizations: [],
  milestones: [],
  licensorPartnerId: null,
  currentLabellingDocumentVersionId: null,
});

/** Requêtes d'écriture reçues. */
export interface VeilleCalls {
  triage: unknown[];
  regActions: string[];
  questions: unknown[];
  searches: unknown[];
  runs: string[];
  uploads: unknown[];
  files: number;
  deals: unknown[];
  imports: unknown[];
}

/** Intercepte l'API de M5 (écrans de la veille et des concédants). */
export async function mockM5VeilleApi(page: Page): Promise<VeilleCalls> {
  const calls: VeilleCalls = {
    triage: [],
    regActions: [],
    questions: [],
    searches: [],
    runs: [],
    uploads: [],
    files: 0,
    deals: [],
    imports: [],
  };
  const state = { triaged: false, screened: false, sent: false };
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route('**/api/v1/m0/files', (r) => {
    calls.files += 1;
    return json(r, { fileId: FILE, sha256: 'a'.repeat(64) }, 201);
  });
  await page.route('**/api/v1/m0/referentials/product**', (r) =>
    json(r, {
      items: [
        {
          id: PRODUCT,
          brandName: 'SYNTH Méthylphénidate ER',
          dosageForm: 'comprimé',
          route: 'orale',
          sterile: false,
          status: 'development',
          substanceIds: [],
          presentations: [
            { id: PRESENTATION, productId: PRODUCT, strength: '36 mg', dinStatus: 'pending' },
          ],
        },
      ],
    }),
  );
  await page.route('**/api/v1/m5/**', async (r) => {
    const req = r.request();
    const method = req.method();
    const p = new URL(req.url()).pathname.replace('/api/v1/m5', '');
    if (p === `/products/${PRODUCT}/registration`) return json(r, registration);
    if (p === '/licensor-deals') return json(r, { items: [deal], total: 1 });
    if (p === `/licensor-deals/${DEAL}`) {
      if (method === 'PATCH') {
        calls.deals.push(req.postDataJSON());
        return json(r, { ...deal, stage: 'nda_signed' });
      }
      return json(r, deal);
    }
    if (p === '/watchlist') {
      if (method === 'POST') return json(r, watchEntry, 201);
      return json(r, { items: [watchEntry], total: 1 });
    }
    if (p === '/watch/products') return json(r, { items: [product], total: 1 });
    if (p === '/alerts')
      return json(r, { items: [alert(state.triaged ? 'actionable' : 'new')], total: 1 });
    if (p === `/alerts/${ALERT}/triage`) {
      calls.triage.push(req.postDataJSON());
      state.triaged = true;
      return json(r, alert('actionable'));
    }
    if (p === '/regulatory-items')
      return json(r, { items: [regItem(state.screened ? 'screened' : 'detected')], total: 1 });
    if (p.startsWith(`/regulatory-items/${ITEM}/`)) {
      calls.regActions.push(p.split('/').pop() ?? '');
      state.screened = true;
      return json(r, regItem('screened'));
    }
    if (p === '/authority-questions')
      return json(r, { items: [question(state.sent ? 'sent' : 'draft')], total: 1 });
    if (p === `/authority-questions/${QUESTION}`) {
      calls.questions.push(req.postDataJSON());
      state.sent = true;
      return json(r, question('sent'));
    }
    if (p === '/searches') {
      if (method === 'POST') {
        calls.searches.push(req.postDataJSON());
        return json(r, search, 201);
      }
      return json(r, { items: [search], total: 1 });
    }
    if (p === '/sources') return json(r, { items: [source], total: 1 });
    if (p === '/sources/S09/run') {
      calls.runs.push('S09');
      return json(r, { runId: RUN });
    }
    if (p === '/sources/S09/upload') {
      calls.uploads.push(req.postDataJSON());
      return json(r, { runId: RUN });
    }
    if (p === '/reference/fees') return json(r, [fee]);
    if (p === '/reference/standards') return json(r, []);
    if (p === '/imports/legacy') {
      calls.imports.push(req.postDataJSON());
      return json(
        r,
        m5LegacyImportReportSchema.parse({
          importId: null,
          dryRun: true,
          counts: [],
          anomalies: [{ file: 'revision.md', code: 'file_missing' }],
        }),
      );
    }
    return r.fulfill({ status: 404, body: '{}' });
  });
  return calls;
}
