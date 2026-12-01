// @vitest-environment jsdom
import axe from 'axe-core';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  Avatar,
  Badge,
  BrandMark,
  Breadcrumb,
  Button,
  Callout,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  controlClasses,
  DeadlineChip,
  deadlineUrgency,
  EmptyState,
  fieldDescribedBy,
  FormField,
  HelpHint,
  initialsOf,
  KpiTile,
  PageHeader,
  StatusBadge,
  StepIndicator,
  SubNav,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TabPanel,
  Tabs,
} from '../src/index.js';

// Système de design « L'Officine lumineuse » : rendu, sémantique et axe-core (règles WCAG 2.1 AA ;
// le contraste est vérifié par le tableau du thème, jsdom ne calculant pas les styles).
function render(ui: ReactElement): string {
  return renderToStaticMarkup(ui);
}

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

const noop = () => undefined;

describe('DeadlineChip', () => {
  it('urgence selon les jours civils', () => {
    expect(deadlineUrgency('overdue', 2)).toBe('overdue');
    expect(deadlineUrgency('due_today', 0)).toBe('today');
    expect(deadlineUrgency('upcoming', 2)).toBe('soon');
    expect(deadlineUrgency('upcoming', 5)).toBe('upcoming');
    expect(deadlineUrgency('upcoming', 9)).toBe('later');
  });

  it('libellé en clair + icône + élément time ; phrase complète pour les lecteurs d’écran', () => {
    const html = render(
      <DeadlineChip
        urgency="overdue"
        label="En retard de 2 jours"
        detail="4 déc."
        dateTime="2026-12-04T04:59:00.000Z"
        srLabel="En retard de 2 jours depuis le 4 décembre"
      />,
    );
    expect(html).toContain('data-urgency="overdue"');
    expect(html).toContain('<svg');
    expect(html).toContain('<time dateTime="2026-12-04T04:59:00.000Z">');
    expect(html).toContain(
      '<span class="sr-only">En retard de 2 jours depuis le 4 décembre</span>',
    );
    expect(html).toContain('aria-hidden="true">En retard de 2 jours</span>');
  });
});

describe('composants du système', () => {
  it('StatusBadge porte une icône propre à l’état en plus du texte', () => {
    const html = render(<StatusBadge status="signed" label="Signé" />);
    expect(html).toContain('<svg');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('Signé');
  });

  it('Badge : icône du ton sur demande', () => {
    expect(render(<Badge tone="warning">{'x'}</Badge>)).not.toContain('<svg');
    expect(
      render(
        <Badge tone="warning" icon>
          {'x'}
        </Badge>,
      ),
    ).toContain('<svg');
  });

  it('Button : toutes les tailles offrent 44 px', () => {
    for (const size of ['sm', 'md'] as const)
      expect(render(<Button size={size}>{'x'}</Button>)).toContain('min-h-11');
    expect(render(<Button size="lg">{'x'}</Button>)).toContain('min-h-13');
  });

  it('PageHeader rend un seul h1 et le sur-titre', () => {
    const html = render(<PageHeader eyebrow="Rubrique" title="Titre" description="Aide" />);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain('Rubrique');
  });

  it('StepIndicator marque l’étape courante', () => {
    const html = render(
      <StepIndicator
        label="Avancement"
        steps={[
          { id: 'a', label: 'Saisie' },
          { id: 'b', label: 'Codage' },
          { id: 'c', label: 'Revue' },
        ]}
        current={1}
        srCompleted="terminée"
        srCurrent="en cours"
      />,
    );
    expect(html).toContain('aria-current="step"');
    expect(html).toContain('(terminée)');
    expect(html).toContain('(en cours)');
  });

  it('SubNav : page courante marquée, sans lien souligné', () => {
    const html = render(
      <SubNav
        label="Section"
        items={[
          { href: '/a', label: 'A', current: true },
          { href: '/b', label: 'B' },
        ]}
      />,
    );
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('no-underline');
  });

  it('FormField relie aide et erreur au contrôle', () => {
    expect(fieldDescribedBy('f', { hint: 'h', error: 'e' })).toBe('f-hint f-error');
    expect(fieldDescribedBy('f', {})).toBeUndefined();
    const html = render(
      <FormField id="f" label="Nom" hint="Aide" error="Corrigez" requiredLabel="obligatoire">
        <input id="f" className={controlClasses} aria-describedby="f-hint f-error" />
      </FormField>,
    );
    expect(html).toContain('id="f-hint"');
    expect(html).toContain('id="f-error"');
  });

  it('Avatar : initiales sans la mention entre parenthèses', () => {
    expect(initialsOf('Camille Rédactrice (synthétique)')).toBe('CR');
  });

  it('KpiTile devient un lien quand href est fourni', () => {
    expect(render(<KpiTile label="En retard" value={2} href="/x" tone="danger" />)).toContain(
      'href="/x"',
    );
  });
});

describe('axe-core : aucune violation WCAG 2.1 AA', () => {
  it('écran composé (en-tête, carte, table, puces, onglets, aide, encadré, état vide)', async () => {
    await expectNoAxeViolations(
      <>
        <PageHeader
          variant="hero"
          eyebrow="Bonjour"
          title="Que dois-je faire maintenant ?"
          description="Vos priorités du jour."
          breadcrumb={
            <Breadcrumb
              label="Fil d'Ariane"
              items={[{ href: '/', label: 'Accueil' }, { label: 'Cas' }]}
            />
          }
          actions={<Button>{'Nouveau cas'}</Button>}
        />
        <BrandMark />
        <Avatar name="Camille R" />
        <SubNav label="Pharmacovigilance" items={[{ href: '/a', label: 'Cas', current: true }]} />
        <KpiTile label="En retard" value={2} hint="à traiter" tone="danger" href="/x" />
        <Card aria-labelledby="c-title">
          <CardHeader>
            <CardTitle id="c-title">{'Carte'}</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableCaption>{'Cas'}</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>{'Numéro'}</TableHead>
                  <TableHead>{'Échéance'}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell>{'BIO-1'}</TableCell>
                  <TableCell>
                    <DeadlineChip urgency="soon" label="Dans 2 jours" />
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <Tabs
          label="Onglets"
          idBase="t"
          value="a"
          onValueChange={noop}
          items={[
            { id: 'a', label: 'Général' },
            { id: 'b', label: 'Codage' },
          ]}
        />
        <TabPanel idBase="t" value="a">
          <p>{'Contenu'}</p>
        </TabPanel>
        <p>
          {'Jour 0'}
          <HelpHint label="Qu'est-ce que le jour 0 ?">{'Date de connaissance.'}</HelpHint>
        </p>
        <Callout tone="danger" title="Échec de l'enregistrement" role="alert">
          {'Réessayez.'}
        </Callout>
        <FormField id="f" label="Nom" hint="Aide">
          <input id="f" className={controlClasses} aria-describedby="f-hint" />
        </FormField>
        <StepIndicator
          label="Avancement"
          steps={[
            { id: 'a', label: 'Saisie' },
            { id: 'b', label: 'Revue' },
          ]}
          current={0}
          srCompleted="terminée"
          srCurrent="en cours"
        />
        <EmptyState title="Rien à faire" description="Tout est à jour." illustration="done" />
      </>,
    );
  });
});
