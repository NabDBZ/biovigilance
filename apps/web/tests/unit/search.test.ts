import { describe, expect, it } from 'vitest';
import {
  paramsFromQuery,
  queryFromParams,
  snippetSegments,
  toQuery,
} from '../../app/[locale]/(core)/search/_lib/search-api';

describe('recherche (E12)', () => {
  it('extraits : segments surlignés, texte désechappé, aucun HTML injecté', () => {
    expect(snippetSegments('a <b>m&eacute;thyl</b> &lt;script&gt;')).toEqual([
      { text: 'a ', mark: false },
      { text: 'm&eacute;thyl', mark: true },
      { text: ' <script>', mark: false },
    ]);
  });

  it('URL ↔ requête : filtres conservés, DIN invalides ignorés', () => {
    const q = queryFromParams(new URLSearchParams('q=pnf&dins=99000001,abc&sort=date_desc&x=1'));
    expect(q).toEqual({ q: 'pnf', dins: ['99000001'], sort: 'date_desc' });
    expect(paramsFromQuery(q)).toBe('q=pnf&dins=99000001&sort=date_desc');
    expect(toQuery({ q: '  ' }).q).toBeUndefined();
  });
});
