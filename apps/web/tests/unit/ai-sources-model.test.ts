/**
 * IA-01 §6, lot L6 — logique de la visionneuse de sources : groupement du panneau, fil de
 * section, contrôle d'intégrité et calcul du surlignage à partir des décalages (`page-text-v1`).
 */
import { messages } from '@biovigil/i18n';
import { listCitations } from '@biovigil/documents/editor';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  DEMO_DOCUMENT,
  DEMO_HASHES,
  DEMO_IDS,
  DEMO_MONOGRAPH_PAGES,
  demoPassageDetails,
} from '../../app/[locale]/(safety)/m2/_components/ai-sources/demo-fixture';
import {
  buildPageText,
  buildSectionTrail,
  checkCitationIntegrity,
  excerpt,
  formatTrail,
  groupCitations,
  humanizeSection,
  mapRangeToItems,
  pageHighlightRange,
  parseAggregateQuote,
  quoteMatches,
  rebuildPassage,
  sha256Hex,
  splitHighlight,
  splitRevision,
  viewerModeOf,
} from '../../app/[locale]/(safety)/m2/_components/ai-sources/model';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const details = demoPassageDetails(sha);
const detailOf = (id: string) => {
  const d = details[id];
  if (!d) throw new Error(id);
  return d;
};
const citations = listCitations(DEMO_DOCUMENT);
const citationOf = (passageId: string, sha256?: string) => {
  const c = citations.find(
    (o) => o.attrs.passageId === passageId && (!sha256 || o.attrs.sha256 === sha256),
  );
  if (!c) throw new Error(passageId);
  return c.attrs;
};
const fill = (s: string, p: Record<string, string | number>) =>
  s.replace(/\{(\w+)\}/g, (_, k: string) => String(p[k] ?? ''));

describe('panneau Sources : groupement', () => {
  it('regroupe par Littérature, Monographie, Santé Canada, Données internes avec les comptes', () => {
    const groups = groupCitations(citations);
    expect(groups.map((g) => [g.group, g.count])).toEqual([
      ['literature', 2],
      ['monograph', 3],
      ['health_canada', 1],
      ['internal', 1],
    ]);
    const monograph = groups[1]!.sources;
    expect(monograph).toHaveLength(1);
    expect(monograph[0]!.count).toBe(3);
    // Deux citations distinctes ; l'appel « Hepatotoxicity » répété compte deux occurrences.
    expect(monograph[0]!.citations.map((c) => [c.attrs.label, c.occurrences])).toEqual([
      ['[PM §Hepatotoxicity]', 2],
      ['[PM §Renal]', 1],
    ]);
    expect(groups[0]!.sources.map((s) => s.sourceDocumentId)).toEqual([
      DEMO_IDS.pubmed,
      DEMO_IDS.missingSource,
    ]);
    const internal = groups[3]!.sources[0]!;
    expect(internal.key).toBe(`snapshot:${DEMO_HASHES.snapshot}`);
    expect(internal.snapshotSha256).toBe(DEMO_HASHES.snapshot);
    expect(internal.firstPassageId).toBeNull();
  });

  it('omet les groupes vides et renvoie une liste vide sans citation', () => {
    expect(groupCitations([])).toEqual([]);
    const onlyNotice = citations.filter((c) => c.attrs.sourceType === 'hc_public_notice');
    expect(groupCitations(onlyNotice).map((g) => g.group)).toEqual(['health_canada']);
  });

  it('abrège un extrait sans couper un mot', () => {
    expect(excerpt('court')).toBe('court');
    const long = excerpt('mot '.repeat(60), 40);
    expect(long.length).toBeLessThanOrEqual(40);
    expect(long.endsWith('mot…')).toBe(true);
  });
});

describe('REQ-IA-013 fil de section', () => {
  it('construit « Monographie <titre> (rév. <date>) › Part I › … › Hepatotoxicity · p. 9 »', () => {
    const d = detailOf(DEMO_IDS.hepatotoxicity);
    const trail = buildSectionTrail(d.document, d.passage);
    expect(trail.root).toEqual({
      key: 'monograph_rev',
      params: { title: 'Velquorastat 25 mg tablets', date: '2026-03-18' },
    });
    expect(trail.sections).toEqual(['Part I', 'Warnings and Precautions', 'Hepatotoxicity']);
    for (const locale of ['fr', 'en'] as const) {
      const m = messages[locale].m2.ai_draft.sources.viewer.trail;
      const text = formatTrail(
        fill(m.monograph_rev, trail.root.params),
        trail.sections,
        fill(m.page, { page: trail.pageStart }),
      );
      expect(text).toBe(
        locale === 'fr'
          ? 'Monographie Velquorastat 25 mg tablets (rév. 2026-03-18) › Part I › Warnings and Precautions › Hepatotoxicity · p. 9'
          : 'Monograph Velquorastat 25 mg tablets (rev. 2026-03-18) › Part I › Warnings and Precautions › Hepatotoxicity · p. 9',
      );
    }
  });

  it('résumé PubMed, avis et monographie sans date de révision', () => {
    const pub = detailOf(DEMO_IDS.casePresentation);
    expect(buildSectionTrail(pub.document, pub.passage)).toMatchObject({
      root: { key: 'pubmed_abstract' },
      sections: ['Abstract', 'Case presentation'],
      pageStart: 1,
      pageEnd: 1,
    });
    const mono = buildSectionTrail(
      { type: 'monograph', title: 'Velquorastat', language: 'en', origin: {} },
      { sectionPath: ['PART II'], pageStart: 3, pageEnd: 4 },
    );
    expect(mono.root).toEqual({ key: 'monograph', params: { title: 'Velquorastat' } });
    expect([mono.pageStart, mono.pageEnd]).toEqual([3, 4]);
  });

  it('monographie : date de révision de l’API (`revisedOn`) prioritaire, titre analysé en repli', () => {
    const passage = { sectionPath: ['PART I'], pageStart: 2, pageEnd: 2 };
    const base = { type: 'monograph' as const, language: 'en' as const, origin: {} };
    // Champ de l'API, titre sans date.
    expect(
      buildSectionTrail({ ...base, title: 'Velquorastat', revisedOn: '2026-03-18' }, passage).root,
    ).toEqual({ key: 'monograph_rev', params: { title: 'Velquorastat', date: '2026-03-18' } });
    // Même date en fin de titre : retirée du titre (pas de doublon).
    expect(
      buildSectionTrail(
        { ...base, title: 'Velquorastat (rév. 2026-03-18)', revisedOn: '2026-03-18' },
        passage,
      ).root,
    ).toEqual({ key: 'monograph_rev', params: { title: 'Velquorastat', date: '2026-03-18' } });
    // Date du titre différente : l'API fait foi, le titre reste intact.
    expect(
      buildSectionTrail(
        { ...base, title: 'Velquorastat (rév. 2021-10-18)', revisedOn: '2026-03-18' },
        passage,
      ).root,
    ).toEqual({
      key: 'monograph_rev',
      params: { title: 'Velquorastat (rév. 2021-10-18)', date: '2026-03-18' },
    });
    // Repli : `revisedOn` nul ou absent → date lue en fin de titre.
    for (const revisedOn of [null, undefined]) {
      expect(
        buildSectionTrail({ ...base, title: 'Velquorastat (rév. 2021-10-18)', revisedOn }, passage)
          .root,
      ).toEqual({ key: 'monograph_rev', params: { title: 'Velquorastat', date: '2021-10-18' } });
    }
    // Hors monographie, `revisedOn` est sans effet.
    expect(
      buildSectionTrail(
        { ...base, type: 'hc_public_notice', title: 'Avis fictif', revisedOn: '2026-03-18' },
        passage,
      ).root,
    ).toEqual({ key: 'hc_public_notice', params: { title: 'Avis fictif' } });
  });

  it('remet en casse lisible les titres en capitales (EN : titre, FR : phrase)', () => {
    expect(humanizeSection('WARNINGS AND PRECAUTIONS', 'en')).toBe('Warnings and Precautions');
    expect(humanizeSection('PART II', 'en')).toBe('Part II');
    expect(humanizeSection('MISES EN GARDE ET PRÉCAUTIONS', 'fr')).toBe(
      'Mises en garde et précautions',
    );
    expect(humanizeSection('Hepatotoxicity', 'en')).toBe('Hepatotoxicity');
    expect(humanizeSection('Case presentation', 'en')).toBe('Case presentation');
  });

  it('sépare la date de révision du titre', () => {
    expect(splitRevision('Velquorastat (rév. 2021-10-18)')).toEqual({
      title: 'Velquorastat',
      revisedOn: '2021-10-18',
    });
    expect(splitRevision('Velquorastat revised 2021-10-18')).toEqual({
      title: 'Velquorastat',
      revisedOn: '2021-10-18',
    });
    expect(splitRevision('Velquorastat')).toEqual({ title: 'Velquorastat', revisedOn: null });
  });
});

describe('REQ-IA-013 surlignage à partir des décalages', () => {
  it('portion de page : page unique, début, milieu et fin d’un passage sur plusieurs pages', () => {
    const single = { pageStart: 9, pageEnd: 9, charStart: 80, charEnd: 253 };
    expect(pageHighlightRange(single, 9, 400)).toEqual({ start: 80, end: 253 });
    expect(pageHighlightRange(single, 8, 400)).toBeNull();
    const multi = { pageStart: 2, pageEnd: 4, charStart: 10, charEnd: 5 };
    expect(pageHighlightRange(multi, 2, 30)).toEqual({ start: 10, end: 30 });
    expect(pageHighlightRange(multi, 3, 12)).toEqual({ start: 0, end: 12 });
    expect(pageHighlightRange(multi, 4, 30)).toEqual({ start: 0, end: 5 });
    // Décalages hors page : bornés au texte de la page.
    expect(pageHighlightRange({ ...single, charEnd: 999 }, 9, 100)).toEqual({
      start: 80,
      end: 100,
    });
  });

  it('reconstruit le texte de page pdf.js et répartit la portion entre les éléments', () => {
    const items = [
      { str: 'Hepatotoxicity', hasEOL: true },
      { str: 'Transient elevations ', hasEOL: false },
      { str: 'of liver enzymes', hasEOL: true },
      { str: 'Hypersensitivity', hasEOL: false },
    ];
    const page = buildPageText(items);
    expect(page).toBe('Hepatotoxicity\nTransient elevations of liver enzymes\nHypersensitivity');
    const start = page.indexOf('elevations');
    const end = page.indexOf('enzymes') + 'enzymes'.length;
    expect(mapRangeToItems(items, { start, end })).toEqual([
      { index: 1, start: 10, end: 21 },
      { index: 2, start: 0, end: 16 },
    ]);
    // Le saut de ligne ajouté après un élément `hasEOL` n'est attribué à aucun élément.
    const across = mapRangeToItems(items, { start: 10, end: 20 });
    expect(across).toEqual([
      { index: 0, start: 10, end: 14 },
      { index: 1, start: 0, end: 5 },
    ]);
  });

  it('les décalages de la monographie fictive retrouvent le passage dans le texte des pages', () => {
    const d = detailOf(DEMO_IDS.hepatotoxicity);
    const page = DEMO_MONOGRAPH_PAGES[8]!;
    const range = pageHighlightRange(d.passage, 9, page.length);
    expect(splitHighlight(page, range).marked).toBe(d.passage.text);
    expect(rebuildPassage(d)).toBe(d.passage.text);
    expect(splitHighlight('abc', null)).toEqual({ before: 'abc', marked: '', after: '' });
  });
});

describe('REQ-IA-014 contrôle d’intégrité', () => {
  it('« Extrait vérifié » quand l’empreinte recalculée correspond à celle de la citation', async () => {
    const r = await checkCitationIntegrity(
      citationOf(DEMO_IDS.hepatotoxicity),
      detailOf(DEMO_IDS.hepatotoxicity),
    );
    expect(r).toEqual({
      status: 'verified',
      hashMatches: true,
      rebuiltMatches: true,
      serverOk: true,
      quoteFound: true,
    });
  });

  it('« Source modifiée » quand l’empreinte de la citation ne correspond plus', async () => {
    const r = await checkCitationIntegrity(citationOf(DEMO_IDS.renal), detailOf(DEMO_IDS.renal));
    expect(r.status).toBe('modified');
    expect(r.hashMatches).toBe(false);
    expect(r.quoteFound).toBe(true);
  });

  it('« Source modifiée » si le texte des pages ou le serveur ne concordent plus', async () => {
    const d = detailOf(DEMO_IDS.casePresentation);
    const c = citationOf(DEMO_IDS.casePresentation);
    const altered = {
      ...d,
      pages: d.pages.map((p) => ({ ...p, text: p.text.replace('transient', 'TRANSIENT') })),
    };
    expect((await checkCitationIntegrity(c, altered)).status).toBe('modified');
    expect((await checkCitationIntegrity(c, { ...d, integrityOk: false })).status).toBe('modified');
    const broken = { ...d, passage: { ...d.passage, pageEnd: 3 } };
    expect((await checkCitationIntegrity(c, broken)).rebuiltMatches).toBe(false);
  });

  it('compare l’extrait cité au passage (espaces normalisés)', async () => {
    expect(
      quoteMatches(
        'Monitor liver function tests before treatment',
        'Monitor liver function tests\nbefore treatment and',
      ),
    ).toBe(true);
    expect(quoteMatches('Monitor kidney', 'Monitor liver')).toBe(false);
    expect(quoteMatches('  ', 'x')).toBe(false);
    const r = await checkCitationIntegrity(
      { ...citationOf(DEMO_IDS.hepatotoxicity), quote: 'invented sentence' },
      detailOf(DEMO_IDS.hepatotoxicity),
    );
    expect(r.quoteFound).toBe(false);
  });

  it('SHA-256 Web Crypto identique à celui du serveur ; empreintes figées de la démonstration', async () => {
    expect(await sha256Hex('é')).toBe(sha('é'));
    for (const key of ['hepatotoxicity', 'renal', 'casePresentation', 'noticeBody'] as const) {
      expect(detailOf(DEMO_IDS[key]).passage.sha256).toBe(DEMO_HASHES[key]);
    }
  });
});

describe('types de source', () => {
  it('mode d’affichage selon le type et l’extracteur', () => {
    expect(viewerModeOf(detailOf(DEMO_IDS.hepatotoxicity).document)).toBe('pdf');
    expect(viewerModeOf(detailOf(DEMO_IDS.casePresentation).document)).toBe('abstract');
    expect(viewerModeOf(detailOf(DEMO_IDS.noticeBody).document)).toBe('notice');
    expect(viewerModeOf({ type: 'snapshot_aggregate', extractor: 'x' })).toBe('data');
    expect(viewerModeOf({ type: 'pmc_oa_article', extractor: 'pmc-xml' })).toBe('text');
  });

  it('agrégat : nom et valeur lus dans l’extrait « nom: valeur »', () => {
    expect(parseAggregateQuote('interval_case_count: 12')).toEqual({
      name: 'interval_case_count',
      value: '12',
    });
    expect(parseAggregateQuote('12')).toEqual({ name: null, value: '12' });
  });
});
