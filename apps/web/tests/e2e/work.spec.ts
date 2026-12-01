import { messages } from '@biovigil/i18n';
import { expect, test, type Page } from '@playwright/test';
import { actAs, expectNoAxeViolations, MOCK_API } from './helpers/documents';

// Lot M0-48 (écrans E3, E4, E19) et M0-49 (accueil E2) sur l'API simulée : file « À faire
// aujourd'hui », prendre → terminer, échéances et aperçu du calcul, notifications.
const fr = messages.fr.core;
const en = messages.en.core;
const fill = (text: string, values: Record<string, string | number>) =>
  Object.entries(values).reduce((s, [k, v]) => s.replace(`{${k}}`, String(v)), text);

/** Crée une tâche de la file « qa » échue dans `inMinutes` (API simulée, en tant que pv_head). */
async function apiCreateQaTask(page: Page, inMinutes: number): Promise<string> {
  await actAs(page.context(), 'approver');
  const response = await page.request.post(`${MOCK_API}/tasks`, {
    data: {
      type: 'core.signature.step',
      entity: { module: 'm0', type: 'document_version', id: crypto.randomUUID() },
      assigneeRole: 'qa',
      dueAt: new Date(Date.now() + inMinutes * 60_000).toISOString(),
      priority: 'critical',
    },
  });
  expect(response.status()).toBe(201);
  const task = (await response.json()) as { number: string };
  await actAs(page.context(), 'reviewer');
  return task.number;
}

test('@REQ-M0-065 accueil AQ : file « À faire aujourd’hui » triée par échéance, prendre puis terminer', async ({
  page,
}) => {
  const number = await apiCreateQaTask(page, 5);
  await page.goto('/fr');
  const today = page.getByRole('region', { name: fr.widgets.today.title });
  await expect(today.getByTestId('today-overdue-count')).toContainText(/1|\d/);
  const rows = today.getByTestId('task-row');
  // Tri par échéance : la tâche en retard (graine) précède celle créée ici.
  await expect(rows.first()).toContainText(fr.countdown.overdue);
  const row = today.locator(`[data-task-number="${number}"]`);
  await expect(row).toContainText(fr.work.taskTypes.signature_step);
  await expect(row).toContainText(fill(fr.work.common.role, { role: fr.roles.qa }));
  await expect(row).toContainText(fr.countdown.dueToday);

  await row.getByRole('button', { name: fill(fr.work.actions.claimLabel, { number }) }).click();
  await expect(today.getByRole('status').first()).toContainText(
    fill(fr.work.actions.claimed, { number }),
  );
  await expect(row).toContainText(fr.work.common.me);
  await row.getByRole('button', { name: fill(fr.work.actions.completeLabel, { number }) }).click();
  const dialog = page.getByRole('dialog', {
    name: fill(fr.work.actions.completeTitle, { number }),
  });
  await dialog.getByLabel(fr.work.actions.outcome).fill('Signature vérifiée (synthétique)');
  await dialog.getByRole('button', { name: fr.work.actions.confirm }).click();
  await expect(today.locator(`[data-task-number="${number}"]`)).toHaveCount(0);
});

test('file de travail : onglets « Mes tâches », « Files de mes rôles », « En retard »', async ({
  page,
}) => {
  const number = await apiCreateQaTask(page, 120);
  await page.goto('/fr/tasks');
  await expect(page.getByRole('heading', { level: 1, name: fr.work.tasks.title })).toBeVisible();
  const tabs = page.getByRole('tablist', { name: fr.work.tasks.tabsLabel });
  await expect(tabs.getByRole('tab', { name: fr.work.tasks.tabs.mine })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.locator(`[data-task-number="${number}"]`)).toHaveCount(0);

  await tabs.getByRole('tab', { name: fr.work.tasks.tabs.roles }).click();
  await expect(page.locator(`[data-task-number="${number}"]`)).toBeVisible();
  // Filtre de priorité (côté client).
  await page.getByLabel(fr.work.tasks.filterPriority).selectOption('low');
  await expect(page.locator(`[data-task-number="${number}"]`)).toHaveCount(0);
  await page.getByLabel(fr.work.tasks.filterPriority).selectOption('');

  // Clavier : flèche droite vers « En retard ».
  await tabs.getByRole('tab', { name: fr.work.tasks.tabs.roles }).focus();
  await page.keyboard.press('ArrowRight');
  const overdue = tabs.getByRole('tab', { name: fr.work.tasks.tabs.overdue });
  await expect(overdue).toBeFocused();
  await expect(overdue).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('task-row').first()).toContainText(fr.countdown.overdue);
});

test('@REQ-M0-065 échéances : liste, détails de la règle et aperçu du calcul (jour 0 non compté)', async ({
  page,
}) => {
  await actAs(page.context(), 'reviewer');
  await page.goto('/fr/deadlines');
  await expect(
    page.getByRole('heading', { level: 1, name: fr.work.deadlines.title }),
  ).toBeVisible();
  const first = page.getByTestId('deadline-row').first();
  // Langage clair : le code de la règle n'apparaît plus dans la liste, seulement dans les détails.
  await expect(first).not.toContainText('CORE_SIGNATURE_STEP');
  await first.getByRole('button', { expanded: false }).click();
  const details = page.getByTestId('deadline-details');
  await expect(details).toContainText('CORE_SIGNATURE_STEP');
  await expect(details).toContainText(fr.work.deadlines.legalBasis);
  await expect(details).toContainText(
    fill(fr.work.deadlines.computationKinds.calendar_days, { value: 3 }),
  );

  // Jour 0 = 2 novembre 2026 : 3 jours civils, jour 0 non compté → 5 novembre 23 h 59 HE.
  await page.getByLabel(fr.work.deadlines.preview.day0, { exact: true }).fill('2026-11-02');
  await page.getByRole('button', { name: fr.work.deadlines.preview.submit }).click();
  const result = page.getByTestId('deadline-preview-result');
  await expect(result).toContainText('5 nov. 2026');
  await expect(result).toContainText('23 h 59');
});

test('notifications : boîte de réception, marquer comme lue, préférences', async ({ page }) => {
  await actAs(page.context(), 'reviewer');
  await page.goto('/fr/notifications');
  await expect(
    page.getByRole('heading', { level: 1, name: fr.work.notifications.title }),
  ).toBeVisible();
  const row = page.getByTestId('notification-row').first();
  await expect(row).toContainText(fr.work.notifications.templates.core_deadline_reminder);
  const mark = row.getByRole('button', { name: /./ });
  if ((await mark.count()) > 0) await mark.click();
  await expect(row).toContainText(fr.work.notifications.read);
  await expect(page.getByText(fr.work.notifications.emailDisabled)).toBeVisible();
  await page
    .getByLabel(
      `${fr.work.notifications.digest} : ${fr.work.notifications.templates.core_deadline_reminder}`,
    )
    .selectOption('daily');
  await page.getByRole('button', { name: fr.work.notifications.save }).click();
  await expect(page.getByText(fr.work.notifications.saved)).toBeVisible();
});

for (const locale of ['fr', 'en'] as const) {
  const m = locale === 'fr' ? fr : en;
  for (const [path, heading] of [
    ['', m.home.title],
    ['/tasks', m.work.tasks.title],
    ['/deadlines', m.work.deadlines.title],
    ['/notifications', m.work.notifications.title],
  ] as const) {
    test(`axe-core : aucune violation WCAG 2.1 AA sur ${path || '/'} (${locale})`, async ({
      page,
    }) => {
      await actAs(page.context(), 'reviewer');
      await page.goto(`/${locale}${path}`);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await expect(
        page.getByRole('status').filter({ hasText: m.documents.common.loading }),
      ).toHaveCount(0);
      await expectNoAxeViolations(page);
    });
  }
}

test('accueil par rôle : indicateurs AQ et documents à signer pour l’AQ, pas pour l’auteur', async ({
  page,
}) => {
  await actAs(page.context(), 'reviewer');
  await page.goto('/fr');
  const qa = page.getByRole('region', { name: fr.widgets.qa.title });
  await expect(qa).toBeVisible();
  await expect(qa.getByTestId('qa-pending-signatures')).toHaveText(/^\d+$/);
  await expect(qa.getByTestId('qa-chain')).not.toHaveText(fr.widgets.qa.unavailable);
  await expect(qa.getByTestId('qa-chain')).not.toHaveText(fr.widgets.qa.never);
  await expect(qa.getByTestId('qa-restore')).toHaveText(/^\d+ jours?$/);
  await expect(qa.getByTestId('qa-imports')).toHaveText(/^\d+$/);
  await expect(qa.getByTestId('qa-chain-failed')).toHaveCount(0);
  const toSign = page.getByRole('region', { name: fr.widgets.toSign.title });
  await expect(toSign.getByTestId('to-sign-list')).toContainText('Synthetic internal memo');
  await expect(page.getByRole('region', { name: fr.widgets.notifications.title })).toBeVisible();

  await actAs(page.context(), 'author');
  await page.goto('/fr');
  await expect(page.getByRole('region', { name: fr.widgets.recent.title })).toBeVisible();
  await expect(page.getByRole('region', { name: fr.widgets.qa.title })).toHaveCount(0);
});

for (const locale of ['fr', 'en'] as const) {
  test(`indicateurs AQ : « jamais effectuée » et échec visible (${locale})`, async ({ page }) => {
    const msg = locale === 'fr' ? fr : en;
    await page.route('**/api/v1/m0/qa-indicators', (route) =>
      route.fulfill({
        json: {
          lastChainVerification: { at: '2026-11-30T07:00:00.000Z', ok: false },
          lastRestoreTest: null,
          pendingImportItems: 3,
        },
      }),
    );
    await actAs(page.context(), 'reviewer');
    await page.goto(`/${locale}`);
    const qa = page.getByRole('region', { name: msg.widgets.qa.title });
    await expect(qa.getByTestId('qa-chain-failed')).toHaveText(msg.widgets.qa.failed);
    await expect(qa.getByTestId('qa-restore')).toHaveText(msg.widgets.qa.never);
    await expect(qa.getByTestId('qa-imports')).toHaveText('3');
    await expectNoAxeViolations(page);
  });
}
