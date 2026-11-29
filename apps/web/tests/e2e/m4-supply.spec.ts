import { messages } from '@biovigil/i18n';
import { m4DashboardSchema, m4RecallSchema, m4WorkItemListSchema } from '@biovigil/contracts/m4';
import { expect, test, type Page } from '@playwright/test';
import { actAs, expectNoAxeViolations } from './helpers/documents';

// Jalons D3 et D4 (lots M4-17 à M4-20) : tableau de bord, file de travail (état, échéance avec
// compte à rebours à la minute, responsable, prochaine action), poste de commande d'un rappel
// (verrou du lancement sans copie des communications), incidents RSD. API de M4 interceptée avec
// des réponses synthétiques validées par les contrats ; axe-core sans violation en FR et en EN.
const uuid = (n: number) => `019acb00-0000-7000-9000-${n.toString(16).padStart(12, '0')}`;
const RECALL = uuid(0x4a01);
const INCIDENT = uuid(0x4a02);
const SOON = () => new Date(Date.now() + (23 * 60 + 10) * 60_000).toISOString();
const LATER = () => new Date(Date.now() + 71 * 3600_000).toISOString();

const deadline = (id: number, rule: string, dueAt: string, status = 'open') => ({
  id: uuid(id),
  rule,
  ruleVersion: 1,
  entity: { module: 'm4', type: 'recall', id: RECALL },
  day0: '2027-03-10',
  dueAt,
  status,
  escalationLevel: 0,
  ...(status === 'met' ? { metAt: new Date(Date.now() - 3600_000).toISOString() } : {}),
});

async function mockM4Api(page: Page) {
  const workItems = m4WorkItemListSchema.parse({
    items: [
      {
        kind: 'recall',
        id: RECALL,
        number: 'BIO-RAP-2027-0001',
        status: 'hc_notified',
        nextAction: 'send_strategy_and_comms_copy',
        ownerRole: 'qa',
        deadline: {
          rule: 'M4_RECALL_HC_STRATEGY_72H',
          dueAt: LATER(),
          status: 'open',
          hourly: true,
        },
      },
      {
        kind: 'rsd_incident',
        id: INCIDENT,
        number: 'BIO-RSDINC-2027-0001',
        status: 'detected',
        nextAction: 'qualify_or_report_police',
        ownerRole: 'qp_rsd',
        deadline: { rule: 'M4_RSD_THEFT_POLICE_24H', dueAt: SOON(), status: 'open', hourly: true },
      },
    ],
  });
  const dashboard = m4DashboardSchema.parse({
    generatedAt: new Date().toISOString(),
    indicators: [
      { key: 'deadlines.due_24h', value: 1, status: 'warning' },
      { key: 'recalls.open', value: 1, status: 'ok' },
      { key: 'rsd.incidents_open', value: 1, status: 'warning' },
    ],
    openDeadlines: [],
  });
  const recall = m4RecallSchema.parse({
    id: RECALL,
    number: 'BIO-RAP-2027-0001',
    hhaId: uuid(0x4a03),
    recallClass: 'I',
    hcAssignedClass: null,
    levels: ['wholesaler', 'hospital'],
    retailExclusionJustification: null,
    reason: 'Contamination particulaire (synthétique).',
    problemIdentifiedAt: '2027-03-09T15:00:00.000Z',
    decisionAt: '2027-03-10T19:05:00.000Z',
    plannedStartAt: '2027-03-14T13:00:00.000Z',
    startedAt: null,
    plannedEndAt: '2027-04-30T21:00:00.000Z',
    endedAt: null,
    orderedByMinister: false,
    orderReceivedAt: null,
    publicCommunication: true,
    causesShortage: false,
    shortageId: null,
    hcReference: null,
    hcPhoneNotifiedAt: null,
    capaRef: null,
    status: 'hc_notified',
    closedAt: null,
    lots: [],
    hcReports: [
      {
        id: uuid(0x4a04),
        recallId: RECALL,
        type: 'initial_24h',
        deadlineId: uuid(0x4b01),
        documentVersionId: uuid(0x4a05),
        submissionId: uuid(0x4a06),
        sentAt: new Date(Date.now() - 3600_000).toISOString(),
        hcRequestReceivedAt: null,
      },
    ],
    deadlines: [
      deadline(0x4b01, 'M4_RECALL_HC_INITIAL_24H', SOON(), 'met'),
      deadline(0x4b02, 'M4_RECALL_HC_STRATEGY_72H', LATER()),
    ],
  });
  await page.route('**/api/v1/m4/**', async (route) => {
    const url = new URL(route.request().url());
    const body = url.pathname.endsWith('/work-items')
      ? workItems
      : url.pathname.endsWith('/dashboard')
        ? dashboard
        : url.pathname.endsWith(`/recalls/${RECALL}`)
          ? recall
          : undefined;
    if (!body) return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } });
    return route.fulfill({ status: 200, json: body });
  });
}

for (const locale of ['fr', 'en'] as const) {
  const m = messages[locale].m4;
  test.describe(`M4 (${locale})`, () => {
    test.beforeEach(async ({ page }) => {
      await actAs(page.context(), 'author');
      await mockM4Api(page);
    });

    test(`E1-E2 file de travail : état, compte à rebours à la minute, responsable, prochaine action (${locale})`, async ({
      page,
    }) => {
      await page.goto(`/${locale}/m4`);
      await expect(
        page.getByRole('heading', { level: 1, name: m.screens.dashboard.title }),
      ).toBeVisible();
      const table = page.getByTestId('work-items');
      await expect(table.getByText('BIO-RAP-2027-0001')).toBeVisible();
      await expect(table.getByText(m.statuses.hc_notified)).toBeVisible();
      await expect(table.getByText(m.rules.M4_RSD_THEFT_POLICE_24H)).toBeVisible();
      await expect(table.getByText(m.roles.qp_rsd)).toBeVisible();
      await expect(table.getByText(m.actions.qualify_or_report_police)).toBeVisible();
      await expect(
        table.getByTestId('countdown').filter({ hasText: /^2[23] h \d+ min/ }),
      ).toHaveCount(1);
      await expect(
        table.getByTestId('countdown').filter({ hasText: /^7[01] h \d+ min/ }),
      ).toHaveCount(1);
      await expectNoAxeViolations(page);
    });

    test(`E5 poste de commande : lancement verrouillé sans copie des communications (${locale})`, async ({
      page,
    }) => {
      await page.goto(`/${locale}/m4/recalls/${RECALL}`);
      await expect(page.getByRole('heading', { level: 1 })).toContainText('BIO-RAP-2027-0001');
      await expect(page.getByTestId('launch-lock')).toHaveText(
        m.errors.M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY,
      );
      await expect(page.getByRole('button', { name: m.recall.launchButton })).toBeDisabled();
      await expect(page.getByTestId('recall-deadlines')).toContainText(
        m.rules.M4_RECALL_HC_STRATEGY_72H,
      );
      await expectNoAxeViolations(page);
    });

    test(`E10 incidents RSD : police 24 h (${locale})`, async ({ page }) => {
      await page.goto(`/${locale}/m4/rsd`);
      await expect(
        page.getByRole('heading', { level: 1, name: m.screens.rsd_incident.title }),
      ).toBeVisible();
      await expect(page.getByText('BIO-RSDINC-2027-0001')).toBeVisible();
      await expect(page.getByText('BIO-RAP-2027-0001')).toHaveCount(0);
      await expectNoAxeViolations(page);
    });
  });
}
