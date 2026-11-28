import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  Button,
  computeCountdown,
  Countdown,
  countdownTone,
  DOSSIER_STATUSES,
  SkipLink,
  STATUS_TONES,
  StatusBadge,
  TableHead,
  type CountdownInfo,
} from '../src/index.js';

const labels = (info: CountdownInfo) => ({
  short: `${info.state}:${info.days}`,
  full: `full-${info.state}-${info.days}`,
});

describe('computeCountdown (jours civils HE, affichage seulement)', () => {
  // 2026-11-28 10:00 HE = 15:00 UTC (heure normale de l'Est, UTC-5).
  const now = new Date('2026-11-28T15:00:00Z');

  it('J-5 pour une échéance dans cinq jours civils', () => {
    expect(computeCountdown('2026-12-04T04:59:00Z', now)).toMatchObject({
      state: 'upcoming',
      days: 5,
    });
  });

  it('J0 pour une échéance plus tard le même jour HE', () => {
    expect(computeCountdown('2026-11-29T04:59:00Z', now)).toMatchObject({
      state: 'due_today',
      days: 0,
    });
  });

  it('le changement de jour suit l’heure de l’Est, pas UTC', () => {
    // 2026-11-29 03:00 UTC = 2026-11-28 22:00 HE : toujours le même jour.
    expect(computeCountdown('2026-11-29T03:00:00Z', now).state).toBe('due_today');
    // 2026-11-29 05:00 UTC = 2026-11-29 00:00 HE : lendemain.
    expect(computeCountdown('2026-11-29T05:00:00Z', now)).toMatchObject({ days: 1 });
  });

  it('en retard dès que l’instant est dépassé, même le jour même (valeur prudente)', () => {
    expect(computeCountdown('2026-11-28T14:00:00Z', now)).toMatchObject({
      state: 'overdue',
      days: 0,
    });
    expect(computeCountdown('2026-11-25T15:00:00Z', now)).toMatchObject({
      state: 'overdue',
      days: 3,
    });
  });

  it('refuse une date invalide', () => {
    expect(() => computeCountdown('pas une date', now)).toThrow(RangeError);
  });

  it('ton selon l’urgence', () => {
    const at = (state: CountdownInfo['state'], days: number) =>
      countdownTone({ state, days, dueAtIso: '' });
    expect(at('overdue', 2)).toBe('danger');
    expect(at('due_today', 0)).toBe('danger');
    expect(at('upcoming', 2)).toBe('warning');
    expect(at('upcoming', 5)).toBe('info');
    expect(at('upcoming', 12)).toBe('neutral');
  });
});

describe('Countdown', () => {
  it('affiche le libellé court, masque-le aux lecteurs d’écran et annonce la phrase complète', () => {
    const html = renderToStaticMarkup(
      <Countdown
        dueAt="2026-12-04T04:59:00Z"
        now={new Date('2026-11-28T15:00:00Z')}
        labels={labels}
      />,
    );
    expect(html).toContain('<time dateTime="2026-12-04T04:59:00.000Z">');
    expect(html).toContain('<span aria-hidden="true">upcoming:5</span>');
    expect(html).toContain('<span class="sr-only">full-upcoming-5</span>');
    expect(html).toContain('data-state="upcoming"');
  });
});

describe('StatusBadge', () => {
  it('chaque état a un ton', () => {
    for (const status of DOSSIER_STATUSES) expect(STATUS_TONES[status]).toBeDefined();
  });

  it('affiche le libellé fourni', () => {
    const html = renderToStaticMarkup(<StatusBadge status="overdue" label="libellé" />);
    expect(html).toContain('data-status="overdue"');
    expect(html).toContain('libellé');
    expect(html).toContain('text-danger');
  });
});

describe('composants de base', () => {
  it('Button est de type « button » par défaut', () => {
    expect(renderToStaticMarkup(<Button>{'x'}</Button>)).toContain('type="button"');
    expect(renderToStaticMarkup(<Button type="submit">{'x'}</Button>)).toContain('type="submit"');
  });

  it('SkipLink pointe vers la zone principale', () => {
    expect(renderToStaticMarkup(<SkipLink targetId="contenu">{'x'}</SkipLink>)).toContain(
      'href="#contenu"',
    );
  });

  it('TableHead porte scope="col" par défaut', () => {
    expect(renderToStaticMarkup(<TableHead>{'x'}</TableHead>)).toContain('scope="col"');
  });
});
