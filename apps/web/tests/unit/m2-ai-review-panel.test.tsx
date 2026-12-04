// @vitest-environment jsdom
/**
 * IA-01 lot L7 — panneau de relecture IA (rendu React dans jsdom, API simulée par `fetch`) :
 * bouton conditionnel, liste des sections et statuts, liste de contrôle QA (cases, contrôle
 * automatique en échec), séparation des tâches, barrière, et aucune violation axe en FR et en EN.
 * Données synthétiques (produit fictif « Velquorastat »).
 */
import type { AiReviewView } from '@biovigil/contracts/ai';
import { messages, type Locale } from '@biovigil/i18n';
import axe from 'axe-core';
import { NextIntlClientProvider } from 'next-intl';
import { act, type ReactElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  AiReviewPanel,
  type AiReviewPanelProps,
} from '../../app/[locale]/(safety)/m2/_components/ai-review/ai-review-panel';
import { AUTHOR_ID, QA_ID, REPORT_ID, reviewView, sectionView } from './m2-ai-review-fixtures';

// Navigation de next-intl (routeur de Next absent dans jsdom) : simple lien.
vi.mock('../../i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
  const proto = HTMLDialogElement.prototype as HTMLDialogElement & { __bv?: boolean };
  if (!proto.__bv) {
    proto.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    proto.close = function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
    proto.__bv = true;
  }
});

const AUTHOR = new Set(['m2.ai_draft.read', 'm2.ai_draft.request', 'm2.ai_draft.review']);
const QA = new Set(['m2.ai_draft.read', 'm2.ai_draft.qa']);
const ALL = new Set([...AUTHOR, ...QA]);

interface Call {
  method: string;
  path: string;
  body: unknown;
}

/** API simulée : `GET …/ai-review` rend `view`, `POST …/status` rend `after`. */
function mockApi(view: AiReviewView, after?: AiReviewView): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url, 'http://localhost').pathname;
      const method = init?.method ?? 'GET';
      calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      const json =
        method === 'POST' && path.endsWith('/status') && after
          ? after
          : path.endsWith('/ai-review')
            ? view
            : { error: { code: 'NOT_FOUND' } };
      const ok = !('error' in json);
      return new Response(JSON.stringify(json), {
        status: ok ? 200 : 404,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
  return calls;
}

let root: Root | null = null;
let host: HTMLElement | null = null;

async function flush() {
  for (let i = 0; i < 5; i += 1) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}

async function mount(ui: ReactElement, locale: Locale = 'fr') {
  document.documentElement.lang = locale;
  host = document.createElement('main');
  document.body.append(host);
  const r = createRoot(host);
  root = r;
  await act(async () => {
    r.render(
      <NextIntlClientProvider
        locale={locale}
        messages={messages[locale]}
        timeZone="America/Toronto"
      >
        {ui}
      </NextIntlClientProvider>,
    );
  });
  await flush();
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  vi.unstubAllGlobals();
});

function panel(over: Partial<AiReviewPanelProps> = {}): ReactElement {
  return (
    <AiReviewPanel
      report={{ id: REPORT_ID, documentId: null, format: 'hc_asr', status: 'drafting' }}
      permissions={AUTHOR}
      meId={AUTHOR_ID}
      onOpenCitation={() => undefined}
      refreshKey={0}
      onDocumentChanged={() => undefined}
      {...over}
    />
  );
}

const q = (sel: string) => document.querySelector(sel);
const fr = messages.fr.m2.ai_review;

describe('bouton « Préparer un brouillon avec l’assistant »', () => {
  it('montré avec flag, permission, RSA en rédaction', async () => {
    mockApi(reviewView());
    await mount(panel());
    expect(q('[data-testid="ai-prepare"]')?.textContent).toContain(fr.prepare);
  });

  it('REQ-IA-001 caché quand le flag est éteint (relecture toujours possible), le statut ou la permission ne conviennent pas', async () => {
    mockApi(reviewView({ enabled: false }));
    await mount(panel());
    expect(q('[data-testid="ai-prepare"]')).toBeNull();
    expect(q('[data-testid="ai-section-list"]')).not.toBeNull();
    act(() => root?.unmount());

    mockApi(reviewView());
    await mount(
      panel({ report: { id: REPORT_ID, documentId: null, format: 'hc_asr', status: 'in_review' } }),
    );
    expect(q('[data-testid="ai-prepare"]')).toBeNull();
    act(() => root?.unmount());

    mockApi(reviewView());
    await mount(panel({ permissions: QA, meId: QA_ID }));
    expect(q('[data-testid="ai-prepare"]')).toBeNull();
  });

  it('rien n’est rendu ni appelé sans la permission de lecture ; rien sans flag ni brouillon', async () => {
    const calls = mockApi(reviewView());
    await mount(panel({ permissions: new Set() }));
    expect(host?.innerHTML).toBe('');
    expect(calls).toHaveLength(0);
    act(() => root?.unmount());

    mockApi(reviewView({ enabled: false, aiAssisted: false, latestRun: null, sections: [] }));
    await mount(panel());
    expect(q('[data-testid="ai-review"]')).toBeNull();
  });
});

describe('relecture et QA d’une section', () => {
  it('états : statut de la section, suggestions restantes, barrière fermée', async () => {
    mockApi(reviewView({ sections: [sectionView({ unresolvedSuggestions: 3 })] }));
    await mount(panel());
    expect(q('[data-testid="ai-section-status"]')?.getAttribute('data-status')).toBe('ai_draft');
    expect(q('[data-testid="ai-section-suggestions"]')?.textContent).toContain('3');
    expect(q('[data-testid="ai-gate"]')?.getAttribute('data-ready')).toBe('false');
    expect(q('[data-action="markReviewed"]')).not.toBeNull();
    expect(q('[data-action="markQa"]')).toBeNull();
  });

  it('REQ-IA-009 QA faite : bouton actif seulement quand tout est coché ; envoi des items confirmés ; barrière levée', async () => {
    const reviewed = sectionView({ status: 'reviewed', reviewedBy: AUTHOR_ID });
    const done = reviewView({
      sections: [sectionView({ status: 'qa_done', reviewedBy: AUTHOR_ID, qaBy: QA_ID })],
      gate: { ready: true, blockers: [] },
    });
    const calls = mockApi(reviewView({ sections: [reviewed] }), done);
    await mount(panel({ permissions: QA, meId: QA_ID }));
    const button = q('[data-action="markQa"]') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    const boxes = [
      ...document.querySelectorAll<HTMLInputElement>('[data-testid="ai-qa-checklist"] input'),
    ];
    expect(boxes).toHaveLength(5);
    const last = boxes.pop();
    for (const box of boxes) await act(async () => box.click());
    expect(button.disabled).toBe(true);
    await act(async () => last?.click());
    expect(button.disabled).toBe(false);
    await act(async () => button.click());
    await flush();
    const post = calls.find((c) => c.method === 'POST');
    expect(post?.path).toBe(`/api/v1/m2/reports/${REPORT_ID}/ai-review/sections/asr.6.5/status`);
    expect(post?.body).toEqual({
      status: 'qa_done',
      confirmedItems: reviewed.checklist.map((i) => i.code),
    });
    expect(q('[data-testid="ai-section-status"]')?.getAttribute('data-status')).toBe('qa_done');
    expect(q('[data-testid="ai-gate"]')?.getAttribute('data-ready')).toBe('true');
    expect(q('[data-testid="ai-section-notice"]')?.textContent).toBe(fr.actions.saved);
  });

  it('contrôle automatique en échec : case désactivée, « À corriger » et éléments en cause', async () => {
    const s = sectionView({ status: 'reviewed', reviewedBy: AUTHOR_ID });
    s.checklist = s.checklist.map((i) =>
      i.code === 'no_to_justify' ? { ...i, state: 'failed', details: ['2'] } : i,
    );
    mockApi(reviewView({ sections: [s] }));
    await mount(panel({ permissions: QA, meId: QA_ID }));
    const item = q('[data-qa-item="no_to_justify"]');
    expect((item?.querySelector('input') as HTMLInputElement).disabled).toBe(true);
    expect(item?.querySelector('[data-qa-state]')?.textContent).toBe(fr.checklist.states.failed);
    expect(item?.textContent).toContain('2');
  });

  it('REQ-IA-010 séparation des tâches : le relecteur ne voit pas « QA faite » et en est informé', async () => {
    mockApi(reviewView({ sections: [sectionView({ status: 'reviewed', reviewedBy: AUTHOR_ID })] }));
    await mount(panel({ permissions: ALL, meId: AUTHOR_ID }));
    expect(q('[data-action="markQa"]')).toBeNull();
    expect(host?.textContent).toContain(fr.sections.sod);
  });
});

describe('accessibilité (axe, WCAG 2.1 A/AA)', () => {
  for (const locale of ['fr', 'en'] as const) {
    it(`panneau sans violation (${locale})`, async () => {
      mockApi(
        reviewView({ sections: [sectionView({ status: 'reviewed', reviewedBy: AUTHOR_ID })] }),
      );
      await mount(panel({ permissions: QA, meId: QA_ID }), locale);
      const results = await axe.run(host as HTMLElement, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
        rules: { 'color-contrast': { enabled: false } },
      });
      expect(results.violations.map((v) => v.id)).toEqual([]);
      expect(host?.textContent).toContain(messages[locale].m2.ai_review.title);
    });
  }
});
