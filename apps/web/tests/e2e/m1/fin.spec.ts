import { messages } from '@biovigil/i18n';
import { expect, test } from '@playwright/test';
import { expectNoAxeViolations } from '../helpers/documents';
import { M1_IDS } from '../../m1/handlers';
import { FIN_IDS, LITERATURE_INTAKES, mockFin, signChallenge } from './fin-fixtures';
import { mockM1Api } from './fixtures';

// Écrans du lot « M1 fin 2 » : rendu, comportement et axe-core sans violation, FR et EN.
test.describe.configure({ timeout: 90_000 });

for (const locale of ['fr', 'en'] as const) {
  const t = messages[locale].m1;

  test(`@REQ-M1-010 littérature (${locale}) : validité en attente et cas créé`, async ({
    page,
  }) => {
    await mockFin(page, [['GET', '/api/v1/m1/intakes', LITERATURE_INTAKES]]);
    await page.goto(`/${locale}/pv/literature`);
    await expect(page.getByRole('heading', { level: 1, name: t.literature.title })).toBeVisible();
    await expect(page.getByTestId('literature-row')).toHaveCount(2);
    await expect(page.getByText(t.literature.validityPending)).toBeVisible();
    await expect(page.getByRole('link', { name: t.literature.openCase })).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test(`@REQ-M1-016 @REQ-M1-040 annulation (${locale}) : signature puis annulation`, async ({
    page,
    baseURL,
  }) => {
    const state = await mockM1Api(page, baseURL ?? '');
    state.status = 'acknowledged';
    const calls = await mockFin(page, [
      ['POST', '/nullify/sign-challenge', signChallenge(baseURL ?? '', locale), 201],
      [
        'POST',
        `/cases/${M1_IDS.case}/nullify`,
        { caseId: M1_IDS.case, versionNo: 2, signatureId: FIN_IDS.signature },
        201,
      ],
    ]);
    await page.goto(`/${locale}/pv/cases/${M1_IDS.case}`);
    await page.getByRole('link', { name: t.caseActions.nullify }).click();
    await expect(page.getByRole('heading', { level: 1, name: t.nullify.title })).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByLabel(t.nullify.master).fill(FIN_IDS.case2);
    await page.getByLabel(t.nullify.reason).fill('SYNTH doublon confirmé');
    await page.getByRole('button', { name: t.nullify.sign }).click();
    await expect(page.getByTestId('sign-done')).toContainText(t.sign.doneNullify);
    expect(calls.some((c) => c.includes('/nullify ') && c.includes('SYNTH doublon'))).toBe(true);
  });

  test(`@REQ-M1-041 @REQ-M1-024 situations spéciales (${locale}) : alerte à M4`, async ({
    page,
    baseURL,
  }) => {
    await mockM1Api(page, baseURL ?? '');
    const calls = await mockFin(page, [
      [
        'POST',
        `/cases/${M1_IDS.case}/flags`,
        { caseId: M1_IDS.case, versionNo: 1, notified: ['diversion'], alreadyNotified: [] },
        201,
      ],
    ]);
    await page.goto(`/${locale}/pv/cases/${M1_IDS.case}`);
    await page.getByRole('link', { name: t.caseActions.flags }).click();
    await expect(page.getByRole('heading', { level: 1, name: t.flags.title })).toBeVisible();
    await expect(page.getByText(t.flags.none)).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByLabel(t.flags.situation).selectOption('diversion');
    await page.getByRole('button', { name: t.flags.add }).click();
    await expect(page.getByTestId('flag-notice')).toHaveText(t.flags.notified);
    expect(calls.some((c) => c.includes('/flags') && c.includes('diversion'))).toBe(true);
  });

  test(`@REQ-M1-016 doublons (${locale}) : score, règles, décision`, async ({ page }) => {
    const candidate = {
      id: FIN_IDS.duplicate,
      caseAId: FIN_IDS.case2,
      caseBId: FIN_IDS.case,
      score: 80,
      ruleHits: ['patient_initials', 'product', 'pt'],
      decision: 'pending',
    };
    const calls = await mockFin(page, [
      ['GET', '/api/v1/m1/duplicates', { items: [candidate], total: 1 }],
      ['POST', `/duplicates/${FIN_IDS.duplicate}/decision`, { ...candidate, decision: 'pending' }],
    ]);
    await page.goto(`/${locale}/pv/duplicates`);
    await expect(page.getByRole('heading', { level: 1, name: t.duplicates.title })).toBeVisible();
    await expect(page.getByTestId('duplicate-row')).toHaveCount(1);
    await expect(
      page.getByText(t.duplicates.ruleNames.patient_initials, { exact: false }),
    ).toBeVisible();
    await page.getByRole('button', { name: t.duplicates.decide }).click();
    await page.getByLabel(t.duplicates.rationale).fill('SYNTH même patient');
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: t.duplicates.submit }).click();
    await expect
      .poll(() => calls.some((c) => c.includes('/decision') && c.includes('duplicate')))
      .toBe(true);
  });

  test(`@REQ-M1-014 suivis (${locale}) : planifier, envoyer, arrêt justifié`, async ({ page }) => {
    const row = {
      id: FIN_IDS.followUp,
      caseId: FIN_IDS.case,
      attemptNo: 1,
      channel: 'email',
      questionCodes: ['outcome'],
      plannedAt: '2027-03-04T15:00:00.000Z',
      dueAt: '2027-03-08T04:59:59.000Z',
      status: 'planned',
    };
    const calls = await mockFin(page, [
      ['GET', `/cases/${FIN_IDS.case}/follow-ups`, { priority: 1, items: [row] }],
      ['POST', `/cases/${FIN_IDS.case}/follow-ups`, row, 201],
      ['PATCH', `/follow-ups/${FIN_IDS.followUp}`, { ...row, status: 'sent' }],
    ]);
    await page.goto(`/${locale}/pv/cases/${FIN_IDS.case}/follow-ups`);
    await expect(page.getByRole('heading', { level: 1, name: t.followUps.title })).toBeVisible();
    await expect(page.getByTestId('followup-row')).toHaveCount(1);
    await expect(page.getByTestId('followup-priority')).toContainText('1');
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: t.followUps.markSent }).click();
    await expect
      .poll(() => calls.some((c) => c.startsWith('PATCH') && c.includes('"sent"')))
      .toBe(true);
    await page.getByRole('button', { name: t.followUps.create }).click();
    await expect
      .poll(() =>
        calls.some(
          (c) =>
            c.startsWith('POST') && c.includes('lot_number') === false && c.includes('outcome'),
        ),
      )
      .toBe(true);
    await page.getByRole('button', { name: t.followUps.stop }).click();
    await expect(page.getByRole('button', { name: t.followUps.confirmStop })).toBeDisabled();
    await page.getByLabel(t.followUps.stopReason).fill('SYNTH déclarant injoignable');
    await expect(page.getByRole('button', { name: t.followUps.confirmStop })).toBeEnabled();
    await expectNoAxeViolations(page);
  });

  test(`@REQ-M1-017 imports de partenaires (${locale}) : rapport sans PII`, async ({ page }) => {
    const calls = await mockFin(page, [
      [
        'POST',
        '/intakes/import/e2b',
        {
          intakes: [{ id: FIN_IDS.intake, intakeNumber: 'BIO-INT-2027-000150' }],
          format: 'R3',
          messageCount: 1,
          issues: [{ ruleId: 'HC_WARN_1', severity: 'warning', path: '/c/1' }],
        },
        201,
      ],
    ]);
    await page.goto(`/${locale}/pv/imports`);
    await expect(page.getByRole('heading', { level: 1, name: t.imports.title })).toBeVisible();
    await page.getByLabel(t.imports.fileId).fill(FIN_IDS.exchange);
    await page.getByLabel(t.imports.partnerId).fill(FIN_IDS.partner);
    await page.getByRole('button', { name: t.imports.import }).click();
    await expect(page.getByTestId('import-report')).toContainText('BIO-INT-2027-000150');
    await expect(page.getByTestId('import-report')).toContainText('HC_WARN_1');
    expect(calls.some((c) => c.includes('/import/e2b') && c.includes(FIN_IDS.partner))).toBe(true);
    await expectNoAxeViolations(page);
  });

  test(`@REQ-M1-017 concédants (${locale}) : retard, refus de transfert, réconciliation signée`, async ({
    page,
    baseURL,
  }) => {
    let recs: unknown[] = [
      {
        id: FIN_IDS.exchange,
        partnerId: FIN_IDS.partner,
        periodStart: '2027-03-01',
        periodEnd: '2027-03-31',
        biomedCount: 2,
        partnerCount: 2,
        discrepancies: [{ partnerCaseNo: 'RUSAN-0777', issue: 'missing_at_biomed' }],
        status: 'open',
        signed: false,
      },
    ];
    const calls = await mockFin(page, [
      [
        'GET',
        `/partners/${FIN_IDS.partner}/sdea-terms`,
        {
          items: [
            {
              id: FIN_IDS.version,
              partnerId: FIN_IDS.partner,
              agreementDocumentId: FIN_IDS.org,
              effectiveFrom: '2027-01-01T00:00:00.000Z',
              productIds: [],
              inboundSeriousDays: 2,
              inboundNonSeriousDays: 30,
              outboundSeriousDays: 2,
              outboundNonSeriousDays: 30,
              dayType: 'calendar',
              exchangeFormat: 'e2b_r3',
              literatureOwner: 'biomed',
              foreignCasesScope: 'SYNTH',
              reconciliationFrequency: 'monthly',
              hcSubmitter: 'biomed',
            },
          ],
        },
      ],
      [
        'GET',
        `/partners/${FIN_IDS.partner}/exchanges`,
        {
          items: [
            {
              id: FIN_IDS.exchange,
              partnerId: FIN_IDS.partner,
              caseId: FIN_IDS.case,
              direction: 'inbound',
              partnerCaseNo: 'RUSAN-0001',
              dueAt: '2027-03-04T04:59:59.000Z',
              exchangedAt: '2027-03-05T15:00:00.000Z',
              method: 'e2b',
              lateDays: 2,
            },
          ],
        },
      ],
      [
        'POST',
        `/cases/${FIN_IDS.case}/exchanges`,
        { error: { code: 'TRANSFER_NOT_AUTHORIZED' } },
        403,
      ],
      [
        'GET',
        `/partners/${FIN_IDS.partner}/reconciliations`,
        {
          get items() {
            return recs;
          },
        },
      ],
      ['POST', '/sign-challenge', signChallenge(baseURL ?? '', locale), 201],
      ['POST', `/partners/reconciliations/${FIN_IDS.exchange}/sign`, { signed: true }],
    ]);
    await page.route('**/api/v1/m1/partners/reconciliations/**', async (route) => {
      if (route.request().url().endsWith('/sign'))
        recs = [{ ...(recs[0] as object), signed: true }];
      await route.fallback();
    });
    await page.goto(`/${locale}/pv/partners`);
    await expect(page.getByRole('heading', { level: 1, name: t.partners.title })).toBeVisible();
    await page.getByLabel(t.partners.partnerId).fill(FIN_IDS.partner);
    await page.getByRole('button', { name: t.partners.open }).click();
    await expect(page.getByTestId('terms-list')).toContainText('2');
    await expect(page.getByTestId('exchange-row')).toContainText('RUSAN-0001');
    await expect(
      page.getByTestId('exchange-row').getByText(locale === 'fr' ? '2 j' : '2 d'),
    ).toBeVisible();
    await expect(page.getByTestId('reconciliation-row')).toContainText('RUSAN-0777');
    await expectNoAxeViolations(page);
    // Refus de transfert : message explicite, rien n'est enregistré.
    await page.getByLabel(t.partners.caseId).fill(FIN_IDS.case);
    await page.getByRole('button', { name: t.partners.record }).click();
    await expect(page.locator('p[role="alert"]')).toContainText(
      t.common.errors.TRANSFER_NOT_AUTHORIZED,
    );
    await expect(page.getByTestId('exchange-ok')).toHaveCount(0);
    // Signature du rapport de réconciliation.
    await page.getByRole('button', { name: t.partners.sign }).click();
    await expect(page.getByTestId('sign-done')).toContainText(t.sign.doneReconciliation);
    expect(calls.some((c) => c.includes('/reconciliations/') && c.includes('/sign '))).toBe(true);
  });

  test(`@REQ-M1-022 @REQ-M1-029 exports (${locale}) : CIOMS I et liste linéaire`, async ({
    page,
  }) => {
    const result = (format: string) => ({
      exportId: FIN_IDS.exchange,
      fileId: FIN_IDS.version,
      format,
      fileSha256: 'a'.repeat(64),
    });
    const calls = await mockFin(page, [
      ['GET', `/cases/${FIN_IDS.case}/exports/cioms`, result('docx')],
      ['GET', '/exports/line-listing', result('csv')],
    ]);
    await page.goto(`/${locale}/pv/cases/${FIN_IDS.case}/export`);
    await expect(page.getByRole('heading', { level: 1, name: t.exports.ciomsTitle })).toBeVisible();
    await page.getByRole('main').getByLabel(t.exports.language).selectOption('en');
    await page.getByLabel(t.exports.format).selectOption('docx');
    await page.getByRole('button', { name: t.exports.export }).click();
    await expect(page.getByTestId('export-result')).toContainText('a'.repeat(64));
    expect(calls.some((c) => c.includes('lang=en') && c.includes('format=docx'))).toBe(true);
    await expectNoAxeViolations(page);
    await page.goto(`/${locale}/pv/exports`);
    await expect(
      page.getByRole('heading', { level: 1, name: t.exports.listingTitle }),
    ).toBeVisible();
    await page.getByLabel(t.exports.from).fill('2027-03-01');
    await page.getByLabel(t.exports.to).fill('2027-03-31');
    await page.getByLabel(t.exports.seriousFilter).selectOption('true');
    await page.getByRole('button', { name: t.exports.export }).click();
    await expect(page.getByTestId('export-result')).toBeVisible();
    expect(calls.some((c) => c.includes('line-listing') && c.includes('serious=true'))).toBe(true);
    await expectNoAxeViolations(page);
  });

  test(`@REQ-M1-035 @REQ-M1-018 tableau de bord (${locale}) : taux, causes, J-5 et J-2`, async ({
    page,
  }) => {
    const calls = await mockFin(page, [
      [
        'GET',
        '/dashboards/readiness',
        { ready: false, missing: ['HC_CV_SENDER_ID'], format: 'R2' },
      ],
      [
        'GET',
        '/dashboards/compliance',
        {
          from: '2027-01-01',
          to: '2027-03-31',
          groupBy: 'month',
          targetOnTimeRate: 1,
          groups: [
            {
              key: '2027-03',
              reportable: 4,
              submittedOnTime: 3,
              onTimeRate: 0.75,
              late: 1,
              medianDay0ToSubmissionDays: 8.5,
              ackRejectionRate: 0.25,
            },
          ],
          lateCauses: [{ cause: 'ack_rejection', count: 1, lateDays: 2 }],
          dueSoon: { atJ5: 2, atJ2: 1 },
          partnerTimeliness: [],
          openFollowUps: 3,
          pregnanciesInFollowUp: 1,
          volumeByChannel: [{ channel: 'email', count: 5 }],
          controlledSubstanceCases: 1,
          specialSituations: [],
          byRule: [],
        },
      ],
    ]);
    await page.goto(`/${locale}/pv/dashboard`);
    await expect(page.getByRole('heading', { level: 1, name: t.dashboard.title })).toBeVisible();
    await expect(page.getByTestId('group-row')).toContainText('75 %');
    await expect(page.getByTestId('due-j5')).toHaveText('2');
    await expect(page.getByTestId('due-j2')).toHaveText('1');
    await expect(page.getByTestId('causes')).toContainText('2');
    await expect(page.getByTestId('readiness-warning')).toContainText('HC_CV_SENDER_ID');
    await expectNoAxeViolations(page);
    await page.getByRole('main').getByLabel(t.dashboard.groupBy).selectOption('rule');
    await page.getByRole('button', { name: t.dashboard.apply }).click();
    await expect.poll(() => calls.some((c) => c.includes('groupBy=rule'))).toBe(true);
  });

  test(`@REQ-M1-032 @REQ-M1-034 paramètres (${locale}) : indicateurs en lecture seule`, async ({
    page,
  }) => {
    await mockFin(page, [
      [
        'GET',
        '/config/flags',
        {
          flags: [
            { key: 'm1.hc_cv_format', value: 'R2', prudentDefault: 'R2', isDefault: true },
            {
              key: 'm1.cv_db_import_enabled',
              value: false,
              prudentDefault: true,
              isDefault: false,
            },
          ],
        },
      ],
    ]);
    await page.goto(`/${locale}/pv/settings`);
    await expect(page.getByRole('heading', { level: 1, name: t.settings.title })).toBeVisible();
    await expect(page.getByTestId('flag-row')).toHaveCount(2);
    await expect(page.getByTestId('flag-row').nth(1)).toContainText(t.settings.changed);
    await expect(page.getByRole('main').getByRole('button')).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test(`@REQ-M1-022 mode dégradé (${locale}) : saisie a posteriori avec la date réelle`, async ({
    page,
  }) => {
    const episode = {
      id: FIN_IDS.exchange,
      startedAt: '2027-03-05T14:00:00.000Z',
      reason: 'SYNTH exercice',
      drill: true,
      declaredById: FIN_IDS.org,
    };
    const calls = await mockFin(page, [
      ['GET', '/fallback', { open: episode, entries: [], report: null, episodeId: episode.id }],
      ['POST', `/episodes/${FIN_IDS.exchange}/paper-intakes`, { id: FIN_IDS.intake }, 201],
      [
        'POST',
        `/episodes/${FIN_IDS.exchange}/close`,
        {
          episodeId: episode.id,
          paperIntakes: 1,
          ciomsSent: 0,
          pendingValidation: 1,
          maxEntryDelayHours: 49,
        },
      ],
    ]);
    await page.goto(`/${locale}/pv/fallback`);
    await expect(page.getByRole('heading', { level: 1, name: t.fallback.title })).toBeVisible();
    await expect(page.getByTestId('episode-open')).toBeVisible();
    await page.getByLabel(t.fallback.receivedAt).fill('2027-03-06T10:30');
    await page.getByLabel(t.fallback.summary).fill('SYNTH télécopie');
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: t.fallback.record }).click();
    await expect
      .poll(() => calls.some((c) => c.includes('paper-intakes') && c.includes('2027-03-06T')))
      .toBe(true);
    await page.getByRole('button', { name: t.fallback.close }).click();
    await expect(page.getByTestId('episode-report')).toContainText('1');
  });

  test(`@REQ-M1-020 @REQ-M1-021 récit (${locale}) : éditeur TipTap et enregistrement`, async ({
    page,
    baseURL,
  }) => {
    await mockM1Api(page, baseURL ?? '');
    const calls = await mockFin(page, [['PUT', '/narrative', { ok: true }]]);
    await page.goto(`/${locale}/pv/cases/${M1_IDS.case}?tab=narrative`);
    const en = page.getByTestId('narrative-en').locator('.ProseMirror');
    await expect(en).toBeVisible();
    await en.click();
    await page.keyboard.type('SYNTH somnolence reported after the first dose.');
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: t.workspace.narrative.save }).click();
    await expect
      .poll(() => calls.some((c) => c.startsWith('PUT') && c.includes('somnolence reported')))
      .toBe(true);
  });
}
