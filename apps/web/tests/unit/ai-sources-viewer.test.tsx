// @vitest-environment jsdom
/**
 * IA-01 §6, lot L6 — panneau Sources et visionneuse (rendu React dans jsdom) : ouverture depuis le
 * panneau, fil de section, intégrité, résumé PubMed (mention NCBI, REQ-M3-020), avis, donnée
 * interne, source introuvable, retour du focus, et aucune violation axe (WCAG 2.1 A/AA) dans le
 * dialogue en FR et en EN.
 */
import { messages, type Locale } from '@biovigil/i18n';
import type { AiSourcePassageDetail } from '@biovigil/contracts/ai';
import axe from 'axe-core';
import { NextIntlClientProvider } from 'next-intl';
import { createHash } from 'node:crypto';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  DEMO_DOCUMENT,
  DEMO_IDS,
  demoPassageDetails,
} from '../../app/[locale]/(safety)/m2/_components/ai-sources/demo-fixture';
import { M2ApiError } from '../../app/[locale]/(safety)/m2/_lib/api-client';
import {
  AiSourcesPanel,
  useCitationOpener,
  type PassageLoader,
} from '../../app/[locale]/(safety)/m2/_components/ai-sources';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const details = demoPassageDetails(sha);

beforeAll(() => {
  // jsdom n'implémente pas encore `showModal` : le comportement natif (piège du focus, Échap) est
  // vérifié par l'e2e ; ici on simule l'ouverture et l'événement `cancel`.
  const proto = HTMLDialogElement.prototype as HTMLDialogElement & { __bv?: boolean };
  if (!proto.__bv) {
    proto.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    proto.close = function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
    proto.__bv = true;
  }
  Element.prototype.scrollIntoView = function scrollIntoView() {};
});

const loader: PassageLoader = (id) => {
  const d = details[id];
  return d
    ? Promise.resolve(structuredClone(d) as AiSourcePassageDetail)
    : Promise.reject(new M2ApiError('NOT_FOUND', 404));
};

function Harness({ load = loader, onViewed }: { load?: PassageLoader; onViewed?: () => void }) {
  const opener = useCitationOpener({
    loadPassage: load,
    pdfUrlFor: () => null,
    ...(onViewed ? { onViewed } : {}),
  });
  return (
    <main>
      <h1>{'Velquorastat'}</h1>
      <AiSourcesPanel
        document={DEMO_DOCUMENT}
        reportId={DEMO_IDS.report}
        onOpenCitation={opener.onOpen}
        loadPassage={loader}
      />
      {opener.viewer}
    </main>
  );
}

let root: Root | null = null;
let host: HTMLElement | null = null;

async function mount(ui: ReactElement, locale: Locale = 'fr') {
  document.documentElement.lang = locale;
  host = document.createElement('div');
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

async function flush() {
  for (let i = 0; i < 5; i += 1) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

const panel = () => document.querySelector('[data-testid="ai-sources-panel"]') as HTMLElement;
const dialog = () => document.querySelector('dialog') as HTMLDialogElement;

function citationButton(label: string, nth = 0): HTMLButtonElement {
  const buttons = [...panel().querySelectorAll('button')].filter((b) =>
    b.textContent?.includes(label),
  );
  const b = buttons[nth];
  if (!b) throw new Error(`citation ${label} absente`);
  return b as HTMLButtonElement;
}

async function open(label: string) {
  const button = citationButton(label);
  button.focus();
  await act(async () => button.click());
  await flush();
  return button;
}

async function expectNoAxeViolations(container: Element) {
  const results = await axe.run(container, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    // jsdom ne calcule pas les couleurs (contrastes vérifiés par l'e2e et DIRECTION_VISUELLE).
    rules: { 'color-contrast': { enabled: false } },
  });
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`),
  ).toEqual([]);
}

describe('panneau Sources', () => {
  it('liste les sources par groupe avec le nombre de citations et le titre de chaque source', async () => {
    await mount(<Harness />);
    const groups = [...panel().querySelectorAll('section[data-group]')].map((s) => [
      s.getAttribute('data-group'),
      s.querySelector('h3')?.textContent,
    ]);
    expect(groups).toEqual([
      ['literature', 'Littérature2 citations'],
      ['monograph', 'Monographie3 citations'],
      ['health_canada', 'Santé Canada1 citation'],
      ['internal', 'Données internes1 citation'],
    ]);
    expect(panel().textContent).toContain('Velquorastat 25 mg tablets (rev. 2026-03-18)');
    expect(panel().textContent).toContain('Source introuvable');
    expect(panel().textContent).toContain('7 citations');
  });

  it('état vide quand le document ne contient aucune citation', async () => {
    await mount(
      <AiSourcesPanel
        document={{ type: 'doc', content: [] }}
        reportId={DEMO_IDS.report}
        onOpenCitation={() => {}}
        loadPassage={loader}
      />,
      'en',
    );
    expect(panel().textContent).toContain('No citations yet');
  });
});

describe('visionneuse', () => {
  it('REQ-IA-013 REQ-IA-014 monographie : fil de section, extrait vérifié, passage surligné (non dépendant de la couleur)', async () => {
    const onViewed = vi.fn();
    await mount(<Harness onViewed={onViewed} />);
    await open('[PM §Hepatotoxicity]');
    const d = dialog();
    expect(d.hasAttribute('open')).toBe(true);
    expect(d.querySelector('h2')?.textContent).toBe('Source de la citation [PM §Hepatotoxicity]');
    expect(d.querySelector('[data-testid="section-trail"]')?.textContent).toBe(
      'Monographie Velquorastat 25 mg tablets (rév. 2026-03-18)Part IWarnings and PrecautionsHepatotoxicity·p. 9',
    );
    expect(d.querySelector('[data-testid="integrity"]')?.textContent).toContain('Extrait vérifié');
    const mark = d.querySelector('mark[data-passage-mark]');
    expect(mark?.textContent).toBe(details[DEMO_IDS.hepatotoxicity]?.passage.text);
    expect(mark?.className).toContain('bv-passage-mark');
    expect(d.textContent).toContain('Début du passage cité');
    expect(d.textContent).toContain('Fin du passage cité');
    expect(onViewed).toHaveBeenCalledTimes(1);
    await expectNoAxeViolations(document.body);
  });

  it('REQ-IA-014 source modifiée depuis la rédaction : avertissement', async () => {
    await mount(<Harness />, 'en');
    await open('[PM §Renal]');
    const text = dialog().querySelector('[data-testid="integrity"]')?.textContent ?? '';
    expect(text).toContain('Source changed since drafting');
    expect(text).not.toContain('Excerpt verified');
  });

  it('REQ-IA-013 résumé PubMed : rubrique surlignée, lien PubMed et mention NCBI (REQ-M3-020)', async () => {
    await mount(<Harness />);
    await open('[1]');
    const d = dialog();
    const link = d.querySelector('a[href="https://pubmed.ncbi.nlm.nih.gov/99999901/"]');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toContain('noopener');
    expect(d.querySelector('[data-testid="ncbi-notice"]')?.textContent).toContain('NCBI');
    expect(d.querySelector('mark')?.textContent).toContain('A synthetic patient developed');
    expect(d.querySelector('[data-testid="section-trail"]')?.textContent).toContain(
      'Case presentation',
    );
    await expectNoAxeViolations(document.body);
  });

  it('avis de Santé Canada : texte, lien d’origine et date', async () => {
    await mount(<Harness />, 'en');
    await open('[HC]');
    const d = dialog();
    expect(
      d.querySelector('a[href="https://example.org/velquorastat-information-update"]'),
    ).not.toBeNull();
    expect(d.textContent).toContain('November 30, 2026');
    await expectNoAxeViolations(document.body);
  });

  it('donnée interne : agrégat, valeur et empreinte de l’instantané', async () => {
    await mount(<Harness />);
    await open('[Data]');
    const d = dialog();
    expect(d.textContent).toContain('interval_case_count');
    expect(d.textContent).toContain('12');
    expect(d.textContent).toContain(
      '7c44e674ea3dd81a7221a5ab89492b3e12acdf336057785903dac7573b15491a',
    );
    await expectNoAxeViolations(document.body);
  });

  it('source introuvable : message clair ; erreur réseau : bouton Réessayer', async () => {
    await mount(<Harness />);
    await open('[2]');
    expect(dialog().querySelector('[role="alert"]')?.textContent).toContain('Source introuvable');

    act(() => root?.unmount());
    host?.remove();
    let calls = 0;
    const flaky: PassageLoader = (id) =>
      calls++ === 0 ? Promise.reject(new M2ApiError('NETWORK', 0)) : loader(id);
    await mount(<Harness load={flaky} />, 'en');
    await open('[HC]');
    const alert = dialog().querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('could not be loaded');
    const retry = [...dialog().querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Try again'),
    );
    await act(async () => retry?.click());
    await flush();
    expect(dialog().querySelector('[data-testid="integrity"]')?.textContent).toContain(
      'Excerpt verified',
    );
  });

  it('REQ-IA-013 fermeture (Échap = événement cancel) : le focus revient à la citation qui a ouvert', async () => {
    await mount(<Harness />);
    const opener = await open('[HC]');
    expect(dialog().hasAttribute('open')).toBe(true);
    (document.querySelector('dialog button') as HTMLButtonElement).focus();
    await act(async () => {
      dialog().dispatchEvent(new Event('cancel', { cancelable: true }));
    });
    await flush();
    expect(dialog().hasAttribute('open')).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  it('aucune violation axe dans le dialogue en anglais', async () => {
    await mount(<Harness />, 'en');
    await open('[PM §Hepatotoxicity]');
    expect(dialog().getAttribute('aria-labelledby')).toBeTruthy();
    await expectNoAxeViolations(document.body);
  });
});

describe('surlignage dans la couche texte de pdf.js', () => {
  it('découpe les éléments touchés et encadre le passage de libellés pour lecteurs d’écran', async () => {
    const { applyTextLayerHighlight } = await import(
      '../../app/[locale]/(safety)/m2/_components/ai-sources/highlight-dom'
    );
    const layer = document.createElement('div');
    const divs = ['Hepatotoxicity', 'Transient elevations ', 'of liver enzymes'].map((str) => {
      const span = document.createElement('span');
      span.textContent = str;
      layer.append(span);
      return span;
    });
    const first = applyTextLayerHighlight(
      divs,
      [
        { index: 1, start: 10, end: 21 },
        { index: 2, start: 0, end: 16 },
      ],
      { start: 'Début du passage cité', end: 'Fin du passage cité' },
    );
    const marks = [...layer.querySelectorAll('.bv-passage-mark')].map((m) => m.textContent);
    expect(marks).toEqual(['elevations ', 'of liver enzymes']);
    expect(first?.textContent).toBe('elevations ');
    expect(divs[1]?.textContent).toBe('Transient Début du passage citéelevations ');
    expect(divs[2]?.textContent).toBe('of liver enzymesFin du passage cité');
    expect(layer.querySelectorAll('.bv-sr-only')).toHaveLength(2);
    expect(applyTextLayerHighlight(divs, [], { start: 's', end: 'e' })).toBeNull();
  });
});
