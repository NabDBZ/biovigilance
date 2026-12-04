import { AI_ASSISTANT_AUTHOR_ID } from '@biovigil/documents/editor/ai-draft';
import {
  AI_QA_DEFAULT_CHECKLIST,
  aiCitationOpenedViewSchema,
  aiDraftRunViewSchema,
  aiDraftSourcePreviewSchema,
  aiReviewViewSchema,
  type AiReviewView,
} from '@biovigil/contracts/ai';
import { m2ReportDetailSchema } from '@biovigil/contracts/m2';
import { messages } from '@biovigil/i18n';
import { expect, test, type Page, type Route } from '@playwright/test';
import { createHash } from 'node:crypto';
import {
  DEMO_HASHES,
  DEMO_IDS,
  DEMO_MONOGRAPH_LINES,
  demoPassageDetails,
} from '../../../app/[locale]/(safety)/m2/_components/ai-sources/demo-fixture';
import { grantAiAccess } from '../helpers/ai';
import { actAs, apiCreateDraft, expectNoAxeViolations, uniqueTitle } from '../helpers/documents';
import { buildSyntheticPdf } from '../helpers/synthetic-pdf';

// IA-01 lots L7 et L8 — rédaction assistée et relecture du RSA dans l'espace de travail du rapport :
// brouillon demandé (sources confirmées, une décochée), avancement, suggestions acceptées dans
// l'éditeur, citation ouverte dans la visionneuse (page, fil de section, intégrité ; journalisée),
// « Relue » par l'auteur puis « QA faite » par une autre personne (AQ), barrière levée : la mise
// en revue devient possible, avec la mention IA qui sera inscrite à chaque signature.
// API de M2 simulée avec état (sortie du FakeProvider reproduite), réponses validées par les
// contrats ; document servi par l'API simulée de M0. Produit fictif « Velquorastat ».
const uuid = (n: number) => `019acb70-0000-7000-9000-${n.toString(16).padStart(12, '0')}`;
const REPORT = uuid(0x7001);
const RUN = uuid(0x7002);
const AUTHOR_UID = uuid(0x70a1);
const NOW = '2026-12-04T15:00:00.000Z';
const SHA = 'c'.repeat(64);
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const details = demoPassageDetails(sha);
const pdf = Buffer.from(buildSyntheticPdf(DEMO_MONOGRAPH_LINES));
const fr = messages.fr.m2.ai_review;
const frViewer = messages.fr.m2.ai_draft.sources.viewer;
const DISCLOSURE = 'Rédaction assistée par IA : oui, modèle synth-1, consignes asr-hc-v1';
const frEditor = messages.fr.core.editor;

/** Brouillon de la section 6.5 tel que l'injecte le lot L5 (suggestions de l'assistant). */
function draftDocument() {
  const suggestion = (id: string) => ({
    type: 'insertion',
    attrs: { id, author: AI_ASSISTANT_AUTHOR_ID, authorName: 'Assistant IA', at: NOW },
  });
  return {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 2, sectionId: 'asr.6.5' },
        content: [{ type: 'text', text: '6.5 Hépatotoxicité' }],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'SYNTH : la monographie de Velquorastat recommande un suivi hépatique ',
            marks: [suggestion('s-1')],
          },
          {
            type: 'text',
            text: '[PM §Hepatotoxicity]',
            marks: [
              suggestion('s-1'),
              {
                type: 'citation',
                attrs: {
                  passageId: DEMO_IDS.hepatotoxicity,
                  sourceDocumentId: DEMO_IDS.monograph,
                  sourceType: 'monograph',
                  quote:
                    'Monitor liver function tests before treatment and periodically thereafter.',
                  sha256: DEMO_HASHES.hepatotoxicity,
                  label: '[PM §Hepatotoxicity]',
                },
              },
            ],
          },
          { type: 'text', text: '.', marks: [suggestion('s-1')] },
        ],
      },
    ],
  };
}

function countSuggestions(node: unknown): number {
  const n = node as { marks?: { type: string }[]; content?: unknown[] };
  const own = (n.marks ?? []).some((m) => m.type === 'insertion' || m.type === 'deletion') ? 1 : 0;
  return own + (n.content ?? []).reduce<number>((a, c) => a + countSuggestions(c), 0);
}

type Who = 'author' | 'reviewer';

/** API de M2 simulée, avec état (rapport, exécution, statut de la section, ouvertures). */
class AiState {
  user: Who = 'author';
  doc: unknown = { type: 'doc', content: [{ type: 'paragraph' }] };
  revision = 1;
  runPolls = -1;
  excluded: string[] = [];
  opened = 0;
  status: 'ai_draft' | 'in_review' | 'reviewed' | 'qa_done' | null = null;
  reviewedBy: string | null = null;
  qaBy: string | null = null;

  constructor(readonly documentId: string) {}

  runState() {
    return this.runPolls < 0 ? null : this.runPolls < 1 ? 'running' : 'completed';
  }

  run() {
    const state = this.runState() ?? 'queued';
    return aiDraftRunViewSchema.parse({
      id: RUN,
      reportId: REPORT,
      kind: 'full',
      state,
      sections: ['asr.6.5'],
      excludedSourceDocumentIds: this.excluded,
      requestedBy: AUTHOR_UID,
      provider: 'fake',
      modelId: 'synth-1',
      promptVersion: 'asr-hc-v1',
      snapshotId: uuid(0x7003),
      snapshotSha256: SHA,
      regenerationHintSha256: null,
      inputTokens: 0,
      outputTokens: 0,
      durationMs: null,
      failureReason: null,
      createdAt: NOW,
      startedAt: NOW,
      finishedAt: state === 'completed' ? NOW : null,
      results:
        state === 'completed'
          ? [
              {
                id: uuid(0x7004),
                runId: RUN,
                sectionId: 'asr.6.5',
                state: 'generated',
                output: null,
                rejected: [],
                sentenceCount: 1,
                rejectedCount: 0,
                failureReason: null,
                inputs: [],
                inputSha256: SHA,
                instructionsSha256: SHA,
                inputTokens: 0,
                outputTokens: 0,
                createdAt: NOW,
              },
            ]
          : [],
    });
  }

  view(): AiReviewView {
    const drafted = this.runState() === 'completed';
    const suggestions = countSuggestions(this.doc);
    const blockers: AiReviewView['gate']['blockers'] = [];
    if (drafted && this.status !== 'qa_done') {
      blockers.push({ code: 'section_not_qa_done', sectionId: 'asr.6.5' });
    }
    if (suggestions > 0) blockers.push({ code: 'unresolved_suggestions' });
    if (this.runState() === 'running') blockers.push({ code: 'draft_in_progress' });
    return aiReviewViewSchema.parse({
      reportId: REPORT,
      enabled: true,
      aiAssisted: this.runPolls >= 0,
      latestRun:
        this.runPolls >= 0
          ? {
              id: RUN,
              kind: 'full',
              state: this.runState(),
              sections: ['asr.6.5'],
              done: drafted ? ['asr.6.5'] : [],
            }
          : null,
      disclosure: drafted
        ? {
            modelIds: ['synth-1'],
            promptVersions: ['asr-hc-v1'],
            text: DISCLOSURE,
            language: 'fr',
          }
        : null,
      sections: drafted
        ? [
            {
              sectionId: 'asr.6.5',
              status: this.status,
              lastGeneratedAt: NOW,
              lastGenerationState: 'generated',
              reviewedBy: this.reviewedBy,
              reviewedAt: this.reviewedBy ? NOW : null,
              qaBy: this.qaBy,
              qaAt: this.qaBy ? NOW : null,
              unresolvedSuggestions: suggestions,
              citations: { total: 1, opened: this.opened > 0 ? 1 : 0 },
              changedSinceQa: false,
              checklist: AI_QA_DEFAULT_CHECKLIST.map((i) => ({
                code: i.code,
                auto: i.auto ?? null,
                label: null,
                state:
                  i.auto === 'citations_opened'
                    ? this.opened > 0
                      ? 'passed'
                      : 'failed'
                    : i.auto
                      ? 'passed'
                      : 'manual',
                details: [],
              })),
              history: [],
            },
          ]
        : [],
      gate: { ready: blockers.length === 0, blockers },
    });
  }
}

function report(documentId: string) {
  return m2ReportDetailSchema.parse({
    id: REPORT,
    number: 'BIO-ASR-2027-0007',
    type: 'asr',
    scheduleId: null,
    substanceId: uuid(0x7005),
    presentationIds: [],
    format: 'hc_asr',
    periodStart: '2026-06-15',
    periodEnd: '2027-06-14',
    dataLockedAt: '2027-06-15T04:00:00.000Z',
    status: 'drafting',
    documentId,
    finalVersionId: null,
    noteToReviewerVersionId: null,
    rsiDocumentVersionId: null,
    licensorPbrerAttachmentId: null,
    foreignReviewAttachmentIds: [],
    sigChangeConclusion: 'none',
    sigChangeRationale: 'SYNTH : aucun enjeu émergent.',
    language: 'fr',
    hcRequestId: null,
    submissionId: null,
    retentionUntil: '2052-06-15',
    createdAt: '2026-06-15T12:00:00.000Z',
    updatedAt: '2027-06-20T12:00:00.000Z',
    deadlines: [],
  });
}

const fail = (route: Route, status: number, code: string) =>
  route.fulfill({ status, json: { error: { code } } });

async function mockApis(page: Page, s: AiState) {
  // Contenu du document de travail (lecture et enregistrement depuis l'éditeur).
  await page.route('**/api/v1/m0/document-versions/*/content', async (route) => {
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON() as { tiptapJson: unknown };
      s.doc = body.tiptapJson;
      s.revision += 1;
      return route.fulfill({ json: { revision: s.revision } });
    }
    return route.fulfill({ json: { tiptapJson: s.doc, revision: s.revision } });
  });
  await page.route('**/api/v1/m2/**', async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    const post = req.method() === 'POST';
    const passage = /\/ai\/passages\/([0-9a-f-]{36})$/.exec(p)?.[1];
    if (passage) {
      const d = details[passage];
      return d ? route.fulfill({ json: d }) : fail(route, 404, 'NOT_FOUND');
    }
    if (p.endsWith(`/ai/sources/${DEMO_IDS.monograph}/file`)) {
      return route.fulfill({ body: pdf, contentType: 'application/pdf' });
    }
    if (p.endsWith(`/reports/${REPORT}`)) return route.fulfill({ json: report(s.documentId) });
    if (p.endsWith('/ai-draft-sources')) {
      return route.fulfill({
        json: aiDraftSourcePreviewSchema.parse({
          items: [
            {
              id: DEMO_IDS.monograph,
              type: 'monograph',
              title: 'Monographie de Velquorastat (SYNTH)',
              language: 'en',
              publishedOn: '2026-03-18',
            },
            {
              id: DEMO_IDS.pubmed,
              type: 'pubmed_abstract',
              title: 'Velquorastat and liver enzymes: a synthetic case report',
              language: 'en',
              publishedOn: '2026-05-02',
            },
          ],
        }),
      });
    }
    if (post && p.endsWith('/ai-drafts')) {
      const body = req.postDataJSON() as { excludeSourceDocumentIds?: string[] };
      s.excluded = body.excludeSourceDocumentIds ?? [];
      s.runPolls = 0;
      return route.fulfill({ status: 202, json: s.run() });
    }
    if (p.endsWith(`/ai-drafts/${RUN}`)) {
      const run = s.run();
      if (run.state === 'running') {
        s.runPolls += 1;
      }
      if (s.runState() === 'completed' && s.status === null) {
        s.doc = draftDocument();
        s.status = 'ai_draft';
      }
      return route.fulfill({ json: run });
    }
    if (p.endsWith('/ai-review')) return route.fulfill({ json: s.view() });
    if (post && p.endsWith('/ai-review/citations/opened')) {
      s.opened += 1;
      return route.fulfill({
        status: 201,
        json: aiCitationOpenedViewSchema.parse({ id: uuid(0x7100 + s.opened), openedAt: NOW }),
      });
    }
    const status = /\/ai-review\/sections\/asr\.6\.5\/status$/.test(p);
    if (post && status) {
      const body = req.postDataJSON() as { status: string; confirmedItems?: string[] };
      if (body.status === 'reviewed') {
        if (countSuggestions(s.doc) > 0) return fail(route, 422, 'VALIDATION');
        s.status = 'reviewed';
        s.reviewedBy = s.user === 'author' ? AUTHOR_UID : uuid(0x70a2);
      } else if (body.status === 'qa_done') {
        // Séparation des tâches : la QA est refusée à la personne qui a relu.
        if (s.user === 'author') return fail(route, 403, 'FORBIDDEN');
        const all = AI_QA_DEFAULT_CHECKLIST.every((i) => body.confirmedItems?.includes(i.code));
        if (!all || s.opened === 0) return fail(route, 422, 'VALIDATION');
        s.status = 'qa_done';
        s.qaBy = uuid(0x70a2);
      } else {
        s.status = 'in_review';
      }
      return route.fulfill({ json: s.view() });
    }
    return fail(route, 404, 'NOT_FOUND');
  });
}

async function as(page: Page, s: AiState, who: Who) {
  s.user = who;
  await actAs(page.context(), who);
  await page.unroute('**/api/v1/m0/me');
  await grantAiAccess(
    page,
    who === 'author'
      ? ['m2.ai_draft.read', 'm2.ai_draft.request', 'm2.ai_draft.review']
      : ['m2.ai_draft.read', 'm2.ai_draft.qa'],
  );
}

test('REQ-IA-005 REQ-IA-008 REQ-IA-009 REQ-IA-010 REQ-IA-011 REQ-IA-012 REQ-IA-013 REQ-IA-014 IA-01 L7/L8 : brouillon de l’assistant, Relue puis QA faite par deux personnes, mise en revue possible', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const document = await apiCreateDraft(page, uniqueTitle('RSA Velquorastat SYNTH'));
  const s = new AiState(document.id);
  await mockApis(page, s);
  await as(page, s, 'author');

  // 1. Demande d'un brouillon : sources confirmées (l'article est décoché).
  await page.goto(`/fr/m2/reports/${REPORT}`);
  const panel = page.getByTestId('ai-review');
  await panel.getByRole('button', { name: fr.prepare }).click();
  const dialog = page.getByRole('dialog', { name: fr.sources.title });
  await expect(dialog.getByRole('checkbox')).toHaveCount(2);
  await expectNoAxeViolations(page);
  await dialog.getByRole('checkbox', { name: /synthetic case report/ }).uncheck();
  await expect(dialog.getByTestId('ai-sources-count')).toContainText('1');
  await dialog.getByRole('button', { name: fr.sources.confirm }).click();
  await expect(dialog).toBeHidden();
  expect(s.excluded).toEqual([DEMO_IDS.pubmed]);

  // 2. Avancement jusqu'au brouillon prêt ; section en « Brouillon IA », barrière fermée.
  await expect(page.getByTestId('ai-run-state')).toHaveText(fr.progress.runStates.completed, {
    timeout: 20_000,
  });
  const section = page.getByTestId('ai-section-review');
  await expect(section.getByTestId('ai-section-status')).toHaveAttribute('data-status', 'ai_draft');
  await expect(page.getByTestId('ai-gate')).toHaveAttribute('data-ready', 'false');
  await expect(page.getByTestId('ai-prepare')).toBeVisible();
  // Mention IA annoncée dès le brouillon : elle figurera au manifeste de chaque signature.
  await expect(page.getByTestId('ai-disclosure')).toContainText(DISCLOSURE);
  await expectNoAxeViolations(page);

  // 3. Suggestions acceptées dans l'éditeur, puis enregistrement.
  await section.getByRole('link', { name: fr.actions.openEditor }).click();
  const suggestions = page.getByTestId('suggestions');
  // Auteur et date de chaque suggestion : libellé traduit, jamais la clé brute (L8).
  await expect(suggestions).toContainText('Assistant IA');
  await expect(suggestions).not.toContainText('core.editor.suggestions');
  await expect(suggestions).toBeVisible();
  while (
    (await suggestions.getByRole('button', { name: frEditor.suggestions.accept }).count()) > 0
  ) {
    await suggestions.getByRole('button', { name: frEditor.suggestions.accept }).first().click();
  }
  await expect(page.getByText(frEditor.suggestions.empty)).toBeVisible();
  await page.getByRole('button', { name: messages.fr.core.documents.edit.save }).click();
  await expect.poll(() => countSuggestions(s.doc)).toBe(0);

  // 4. Citation ouverte dans la visionneuse (journalisée), puis « Relue » par l'auteur.
  await page.goto(`/fr/m2/reports/${REPORT}`);
  await expect(section.getByTestId('ai-section-suggestions')).toHaveText(fr.sections.noSuggestions);
  await section
    .getByTestId('ai-sources-panel')
    .getByRole('button', { name: /\[PM §Hepatotoxicity\]/ })
    .click();
  const viewer = page.getByRole('dialog', { name: /\[PM §Hepatotoxicity\]/ });
  await expect(viewer).toBeVisible();
  // Page exacte, fil de section et contrôle d'intégrité de l'extrait.
  await expect(viewer.getByTestId('section-trail')).toContainText('Hepatotoxicity');
  await expect(viewer.getByTestId('section-trail')).toContainText('p. 9');
  await expect(viewer.getByTestId('integrity')).toContainText(frViewer.integrity.verified);
  await expect(viewer.locator('.bv-pdf-page')).toHaveAttribute('data-page-number', '9');
  await expect(viewer.locator('.textLayer .bv-passage-mark').first()).toBeVisible();
  await expect.poll(() => s.opened).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  await section.getByRole('button', { name: fr.actions.markReviewed }).click();
  await expect(section.getByTestId('ai-section-status')).toHaveAttribute('data-status', 'reviewed');
  await expect(section.getByRole('button', { name: fr.actions.markQa })).toHaveCount(0);

  // 5. « QA faite » par une autre personne (AQ) : toute la liste de contrôle cochée.
  await as(page, s, 'reviewer');
  await page.goto(`/fr/m2/reports/${REPORT}`);
  await expect(page.getByTestId('ai-prepare')).toHaveCount(0);
  const qa = section.getByRole('button', { name: fr.actions.markQa });
  await expect(qa).toBeDisabled();
  for (const box of await section.getByTestId('ai-qa-checklist').getByRole('checkbox').all()) {
    await box.check();
  }
  await expect(qa).toBeEnabled();
  await expectNoAxeViolations(page);
  await qa.click();
  await expect(section.getByTestId('ai-section-status')).toHaveAttribute('data-status', 'qa_done');

  // 6. Barrière levée : le rapport peut être soumis en revue ; les signatures `authored`,
  // `reviewed` et `approved` (circuit M2, `@biovigil/esign`) porteront la mention IA.
  await expect(page.getByTestId('ai-gate')).toHaveAttribute('data-ready', 'true');
  await expect(page.getByTestId('ai-gate')).toContainText(fr.gate.ready);
  const disclosure = page.getByTestId('ai-disclosure');
  await expect(disclosure).toContainText(fr.disclosure.title);
  await expect(disclosure).toContainText(DISCLOSURE);
  await expectNoAxeViolations(page);
});

test('REQ-IA-001 IA-01 L7 : écran en anglais sans violation ; démonstration L6 masquée sans le flag', async ({
  page,
}) => {
  const document = await apiCreateDraft(page, uniqueTitle('ASR Velquorastat SYNTH'));
  const s = new AiState(document.id);
  s.runPolls = 1;
  s.doc = draftDocument();
  s.status = 'ai_draft';
  await mockApis(page, s);
  await as(page, s, 'author');
  await page.goto(`/en/m2/reports/${REPORT}`);
  const en = messages.en.m2.ai_review;
  await expect(page.getByTestId('ai-section-review')).toContainText(
    en.section.replace('{number}', '6.5'),
  );
  await expect(page.getByTestId('ai-gate')).toContainText(en.gate.blocked);
  await expectNoAxeViolations(page);

  await page.unroute('**/api/v1/m0/me');
  await page.goto('/fr/m2/ai/sources-demo');
  await expect(page.getByTestId('ai-unavailable')).toHaveText(fr.unavailable);
});
