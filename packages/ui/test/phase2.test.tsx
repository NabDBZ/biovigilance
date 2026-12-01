// @vitest-environment jsdom
import axe from 'axe-core';
import { Bold, Italic, List } from 'lucide-react';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  Button,
  controlClasses,
  DataTable,
  DescriptionList,
  EmptyState,
  FilterBar,
  FormField,
  LoadingState,
  Section,
  Toolbar,
  ToolbarButton,
  ToolbarGroup,
} from '../src/index.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Composants partagés de la phase 2 (« L'Officine lumineuse ») : rendu, sémantique, clavier, axe.
const render = (ui: ReactElement) => renderToStaticMarkup(ui);

async function expectNoAxeViolations(ui: ReactElement) {
  document.documentElement.lang = 'fr';
  document.body.innerHTML = `<main>${render(ui)}</main>`;
  const results = await axe.run(document.body, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    rules: { 'color-contrast': { enabled: false } },
  });
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`),
  ).toEqual([]);
}

interface Row {
  id: string;
  name: string;
  count: number;
}
const rows: Row[] = [
  { id: 'a', name: 'Alpha', count: 2 },
  { id: 'b', name: 'Bêta', count: 5 },
];

describe('Section', () => {
  it('nomme la région par son titre et respecte le niveau demandé', () => {
    const html = render(
      <Section id="s" title="Identification" description="Qui a déclaré" headingLevel={3}>
        <p>{'Contenu'}</p>
      </Section>,
    );
    expect(html).toContain('aria-labelledby="s-title"');
    expect(html).toMatch(/<h3 id="s-title"[^>]*>Identification<\/h3>/);
    expect(html).toContain('Qui a déclaré');
  });
});

describe('DataTable', () => {
  const columns = [
    { id: 'name', header: 'Nom', cell: (r: Row) => r.name, rowHeader: true },
    { id: 'count', header: 'Nombre', cell: (r: Row) => r.count, align: 'end' as const },
    { id: 'act', header: 'Actions', cell: () => 'x', srOnlyHeader: true },
  ];

  it('rend légende, en-têtes de colonne et de ligne, attributs de ligne', () => {
    const html = render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        caption="Liste"
        rowProps={(r) => ({ 'data-testid': `row-${r.id}` })}
      />,
    );
    expect(html).toContain('<caption');
    expect(html).toContain('scope="row"');
    expect(html).toContain('data-testid="row-b"');
    expect(html).toContain('<span class="sr-only">Actions</span>');
  });

  it('affiche l’état vide à la place du tableau', () => {
    const html = render(
      <DataTable
        columns={columns}
        rows={[]}
        rowKey={(r) => r.id}
        empty={<EmptyState title="Aucune ligne" />}
      />,
    );
    expect(html).not.toContain('<table');
    expect(html).toContain('Aucune ligne');
  });
});

describe('Toolbar', () => {
  it('outils nommés, groupés, info-bulle visible et état basculé', () => {
    const html = render(
      <Toolbar label="Mise en forme">
        <ToolbarGroup label="Texte">
          <ToolbarButton icon={<Bold />} label="Gras" shortcut="Ctrl+B" pressed />
        </ToolbarGroup>
      </Toolbar>,
    );
    expect(html).toContain('role="toolbar"');
    expect(html).toMatch(/role="group"[^>]*aria-label="Texte"/);
    expect(html).toContain('aria-label="Gras"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-keyshortcuts="Ctrl+B"');
  });

  it('les flèches déplacent le focus d’un outil à l’autre (avec bouclage)', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    act(() =>
      root.render(
        <Toolbar label="Outils">
          <ToolbarGroup label="A">
            <ToolbarButton icon={<Bold />} label="Gras" />
            <ToolbarButton icon={<Italic />} label="Italique" />
          </ToolbarGroup>
          <ToolbarGroup label="B">
            <ToolbarButton icon={<List />} label="Liste" />
          </ToolbarGroup>
        </Toolbar>,
      ),
    );
    const buttons = host.querySelectorAll('button');
    buttons[0]!.focus();
    const key = (k: string) =>
      act(() => {
        document.activeElement!.dispatchEvent(
          new KeyboardEvent('keydown', { key: k, bubbles: true }),
        );
      });
    key('ArrowRight');
    expect(document.activeElement).toBe(buttons[1]);
    key('ArrowRight');
    expect(document.activeElement).toBe(buttons[2]);
    key('ArrowRight');
    expect(document.activeElement).toBe(buttons[0]);
    key('End');
    expect(document.activeElement).toBe(buttons[2]);
    act(() => root.unmount());
    host.remove();
  });
});

describe('FilterBar, LoadingState, DescriptionList', () => {
  it('FilterBar : groupe nommé et résumé annoncé', () => {
    const html = render(
      <FilterBar label="Filtrer" summary="3 résultats">
        <span>{'x'}</span>
      </FilterBar>,
    );
    expect(html).toContain('role="group" aria-label="Filtrer"');
    expect(html).toContain('aria-live="polite"');
  });

  it('LoadingState est une région d’état', () => {
    expect(render(<LoadingState label="Chargement…" />)).toContain('role="status"');
  });

  it('DescriptionList rend des paires dt/dd', () => {
    const html = render(<DescriptionList items={[{ term: 'Numéro', description: 'BIO-1' }]} />);
    expect(html).toMatch(/<dt[^>]*>Numéro<\/dt><dd[^>]*>BIO-1<\/dd>/);
  });
});

describe('axe-core : composants de la phase 2', () => {
  it('section, filtres, tableau, barre d’outils, fiche, chargement', async () => {
    await expectNoAxeViolations(
      <>
        <h1>{'Page'}</h1>
        <FilterBar
          label="Filtrer la liste"
          summary="2 lignes"
          actions={<Button>{'Effacer'}</Button>}
        >
          <FormField id="q" label="Nom">
            <input id="q" className={controlClasses} />
          </FormField>
        </FilterBar>
        <Section id="sec" title="Lignes" variant="flush">
          <DataTable
            columns={[
              { id: 'n', header: 'Nom', cell: (r: Row) => r.name, rowHeader: true },
              { id: 'c', header: 'Nombre', cell: (r: Row) => r.count, align: 'end' },
            ]}
            rows={rows}
            rowKey={(r) => r.id}
            caption="Lignes"
          />
        </Section>
        <Toolbar label="Mise en forme">
          <ToolbarGroup label="Texte">
            <ToolbarButton icon={<Bold aria-hidden />} label="Gras" />
            <ToolbarButton icon={<Italic aria-hidden />} label="Italique" pressed={false} />
          </ToolbarGroup>
        </Toolbar>
        <DescriptionList items={[{ term: 'Numéro', description: 'BIO-1' }]} />
        <LoadingState label="Chargement…" size="block" />
      </>,
    );
  });
});
