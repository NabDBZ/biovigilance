// Réponses synthétiques de l'API de M3 pour les tests Playwright (interception `page.route`) :
// articles fictifs, identifiants synthétiques, aucune donnée réelle.
import type { Page, Route } from '@playwright/test';

const id = (n: number) => `019ad500-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
export const IDS = {
  substance: id(1),
  strategy: id(2),
  pubmed: id(3),
  article: id(4),
  run: id(5),
  outcome: id(6),
  summary: id(7),
};
const soon = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

const strategy = {
  id: IDS.strategy,
  substanceId: IDS.substance,
  version: 1,
  status: 'active',
  frequencyDays: 7,
  riskJustification: null,
  relevanceCriteria: 'SYNTH',
  includeClass: true,
  effectiveFrom: '2027-01-01',
  effectiveTo: null,
  documentId: null,
  approvedVersionId: null,
  authorId: id(10),
  approverId: id(11),
  terms: [
    { id: id(20), category: 'inn', value: 'oxycodone' },
    { id: id(21), category: 'indexed_term', value: '"Oxycodone"[MeSH]' },
    { id: id(22), category: 'brand_name', value: 'Bio-Oxycodone' },
    { id: id(23), category: 'drug_class', value: 'Opioids' },
  ],
  queries: [
    {
      id: id(24),
      strategyId: IDS.strategy,
      sourceId: IDS.pubmed,
      queryText: 'oxycodone[tiab]',
      queryHash: 'a'.repeat(64),
    },
  ],
  createdAt: '2027-01-01T15:00:00.000Z',
  updatedAt: '2027-01-01T15:00:00.000Z',
};

const run = {
  id: IDS.run,
  strategyId: IDS.strategy,
  queryId: id(24),
  sourceId: IDS.pubmed,
  windowFrom: '2027-01-01',
  windowTo: '2027-01-07',
  dateField: 'edat',
  scheduledFor: '2027-01-08T07:00:00.000Z',
  startedAt: '2027-01-08T07:00:00.000Z',
  completedAt: '2027-01-08T07:01:00.000Z',
  executedById: null,
  status: 'completed',
  reportedCount: 1,
  retrievedCount: 1,
  newCount: 1,
  duplicateCount: 0,
  splitParentRunId: null,
  attempts: 1,
  error: null,
  rawAttachmentId: id(30),
  evidenceAttachmentId: null,
  searchRecordId: id(31),
  countMismatchJustification: null,
  deadlineId: null,
};

const outcome = {
  id: IDS.outcome,
  articleId: IDS.article,
  substanceId: IDS.substance,
  presentationIds: [],
  type: 'valid_case',
  patientIndex: 1,
  patientDescriptor: null,
  missingCriterion: null,
  exclusionCriterion: null,
  presumedOwnProduct: true,
  day0: '2027-01-08',
  day0Basis: 'notice_retrieval',
  day0OverrideReason: null,
  summary: null,
  meddraPtCode: null,
  meddraVersion: null,
  proposedById: id(10),
  confirmedById: id(11),
  confirmedAt: '2027-01-09T15:00:00.000Z',
  handoffStatus: 'sent',
  m1CaseId: id(40),
  m2SignalId: null,
};

const article = {
  id: IDS.article,
  pmid: '99000001',
  doi: '10.9999/synthetic.001',
  embasePui: null,
  title: 'Synthetic overdose of oxycodone during pregnancy',
  abstract: 'Fictitious abstract: oxycodone misuse in a synthetic patient.',
  authors: [{ last: 'Synth' }],
  correspondingAuthorContact: null,
  journal: 'Synthetic Journal',
  pubYear: 2027,
  pubDate: null,
  language: 'eng',
  publicationTypes: ['Case Reports'],
  isConferenceAbstract: false,
  retracted: false,
  firstRetrievedAt: '2027-01-08T07:00:00.000Z',
  receivedByContractorAt: null,
  contractorPartnerId: null,
  metadataVersion: 1,
  screenings: [
    {
      id: id(50),
      articleId: IDS.article,
      substanceId: IDS.substance,
      level: 'L2',
      reviewerId: id(10),
      decidedAt: '2027-01-09T14:00:00.000Z',
      l1Decision: null,
      notRelevantReason: null,
      rationale: 'SYNTH',
      criteriaChecklist: [
        { patientIndex: 1, reporter: true, patient: true, product: true, reaction: true },
      ],
      qcSampled: false,
      qcReviewerId: null,
      qcDecision: null,
      qcAgree: null,
      qcAt: null,
      supersededById: null,
    },
  ],
  outcomes: [outcome],
  copyIds: [],
};

export const dashboard = {
  today: '2027-01-15',
  from: '2026-10-17',
  items: [
    {
      kind: 'screening_l1',
      id: IDS.article,
      substanceId: IDS.substance,
      label: 'Synthetic overdose of oxycodone during pregnancy',
      state: 'to_screen_l1',
      dueAt: soon(2),
      deadlineStatus: 'open',
      ownerRole: 'pv_specialist',
      nextAction: 'screen_l1',
      href: '/m3/screening/l1',
    },
    {
      kind: 'case',
      id: IDS.outcome,
      substanceId: IDS.substance,
      label: 'valid_case #1',
      state: 'sent',
      dueAt: soon(-1),
      deadlineStatus: 'open',
      ownerRole: 'pv_specialist',
      nextAction: 'await_m1_case',
      href: `/m3/screening/l2/${IDS.article}`,
    },
    {
      kind: 'strategy',
      id: IDS.strategy,
      substanceId: IDS.substance,
      label: 'v1',
      state: 'active',
      dueAt: soon(300),
      deadlineStatus: 'open',
      ownerRole: 'pv_head',
      nextAction: 'review_strategy',
      href: `/m3/strategies/${IDS.strategy}`,
    },
  ],
  calendar: [
    {
      substanceId: IDS.substance,
      sourceId: IDS.pubmed,
      sourceCode: 'pubmed',
      frequencyDays: 7,
      runs: [
        { id: IDS.run, windowFrom: '2027-01-01', windowTo: '2027-01-07', status: 'completed' },
      ],
      gaps: [],
      nextExpected: '2027-01-14',
    },
  ],
};

export const queueItem = {
  articleId: IDS.article,
  substanceId: IDS.substance,
  level: 'L1',
  title: article.title,
  firstRetrievedAt: article.firstRetrievedAt,
  dueAt: soon(2),
  dedupeStatus: 'new',
};

/** Intercepte les appels de l'API de M3 ; renvoie la liste des décisions de tri reçues. */
export async function mockM3Api(page: Page): Promise<{ screenings: unknown[] }> {
  const received: { screenings: unknown[] } = { screenings: [] };
  let queue = [queueItem];
  await page.route('**/api/v1/m3/**', async (route: Route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/v1/m3', '');
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (path === '/dashboard') return json(dashboard);
    if (path === '/strategies') return json({ items: [strategy], total: 1 });
    if (path === '/runs') return json({ items: [run], total: 1 });
    if (path === '/screening/queue')
      return json({
        items: url.searchParams.get('level') === 'L1' ? queue : [],
        total: queue.length,
      });
    if (path === `/articles/${IDS.article}`) return json(article);
    if (path === '/outcomes') return json({ items: [outcome], total: 1 });
    if (path === '/period-summaries')
      return json({
        items: [
          {
            id: IDS.summary,
            substanceId: IDS.substance,
            periodStart: '2027-06-15',
            periodEnd: '2028-06-14',
            coverageOk: true,
            readyAt: '2028-06-20T15:00:00.000Z',
            documentVersionId: id(60),
          },
        ],
        total: 1,
      });
    if (path === '/screening' && route.request().method() === 'POST') {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      received.screenings.push(body);
      queue = [];
      return json(
        {
          id: id(70),
          articleId: IDS.article,
          substanceId: IDS.substance,
          level: 'L1',
          reviewerId: id(10),
          decidedAt: new Date().toISOString(),
          l1Decision: body.l1Decision,
          notRelevantReason: body.notRelevantReason ?? null,
          rationale: body.rationale,
          criteriaChecklist: null,
          qcSampled: false,
          qcReviewerId: null,
          qcDecision: null,
          qcAgree: null,
          qcAt: null,
          supersededById: null,
        },
        201,
      );
    }
    return json({ error: { code: 'NOT_FOUND' } }, 404);
  });
  return received;
}
