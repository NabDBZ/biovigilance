import { messages } from '@biovigil/i18n';
import { describe, expect, it } from 'vitest';
import {
  SUBPAGE_LABEL_KEYS,
  isIdentifierSegment,
  resolveTrail,
} from '../../app/[locale]/(core)/_shell/breadcrumb-trail';

const lookup = (locale: 'fr' | 'en', key: string): unknown =>
  key
    .split('.')
    .reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], messages[locale]);

const entries = [
  { href: '/', label: 'Accueil' },
  { href: '/m3', label: 'Veille' },
  { href: '/m4', label: 'Rappels' },
  { href: '/submissions', label: 'Soumissions' },
  { href: '/quality', label: 'Qualité' },
  { href: '/stats', label: 'Statistiques' },
  { href: '/documents', label: 'Documents' },
];
const trail = (pathname: string) =>
  resolveTrail({
    pathname,
    entries,
    home: 'Accueil',
    detail: 'Détail',
    subpageLabel: (key) => `«${key}»`,
  });

describe('fil d’Ariane : listes nommées, « Détail » pour un enregistrement', () => {
  it('chaque sous-page connue a un libellé FR et EN', () => {
    for (const key of Object.values(SUBPAGE_LABEL_KEYS)) {
      expect(typeof lookup('fr', key), key).toBe('string');
      expect(typeof lookup('en', key), key).toBe('string');
    }
  });

  it.each([
    ['/m3/strategies', 'm3.nav.strategies'],
    ['/m4/shortages', 'm4.screens.shortage.title'],
    ['/submissions/profile', 'm6.nav.profile'],
    ['/quality/capa', 'm7.quality.sections.capa'],
    ['/stats/products', 'm8.nav.products'],
  ])('%s : page de liste, pas « Détail »', (path, key) => {
    const items = trail(path)!;
    expect(items.map((i) => i.label)).not.toContain('Détail');
    expect(items[items.length - 1]).toEqual({ label: `«${key}»` });
    expect(items[1]?.href).toBe(`/${path.split('/')[1]}`);
  });

  it('un enregistrement reste « Détail », sous sa liste quand elle existe', () => {
    expect(trail('/m3/strategies/019acb00-0000-7000-8000-000000000001')).toEqual([
      { href: '/', label: 'Accueil' },
      { href: '/m3', label: 'Veille' },
      { href: '/m3/strategies', label: '«m3.nav.strategies»' },
      { label: 'Détail' },
    ]);
    expect(trail('/documents/019acb00-0000-7000-8000-000000000001')?.map((i) => i.label)).toEqual([
      'Accueil',
      'Documents',
      'Détail',
    ]);
    expect(trail('/m3/screening/l2/019acb00-0000-7000-8000-000000000002')?.at(-1)).toEqual({
      label: 'Détail',
    });
    expect(
      trail('/m4/recalls/019acb00-0000-7000-8000-000000000003/consignees')?.map((i) => i.label),
    ).toEqual(['Accueil', 'Rappels', 'Détail', '«m4.full.consignees.title»']);
  });

  it('rubrique exacte, accueil et hors rubrique', () => {
    expect(trail('/m3')).toEqual([{ href: '/', label: 'Accueil' }, { label: 'Veille' }]);
    expect(trail('/')).toBeNull();
    expect(trail('/inconnu')).toBeNull();
  });

  it('identifiants', () => {
    expect(isIdentifierSegment('019acb00-0000-7000-8000-000000000001')).toBe(true);
    expect(isIdentifierSegment('42')).toBe(true);
    expect(isIdentifierSegment('BIO-ICSR-2028-000123')).toBe(true);
    expect(isIdentifierSegment('strategies')).toBe(false);
    expect(isIdentifierSegment('l2')).toBe(false);
  });
});
