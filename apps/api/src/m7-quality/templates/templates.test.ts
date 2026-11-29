import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { caiNoticeDraft, personsNoticeDraft } from './privacy-notices.js';
import { M7_TEMPLATES, toTiptap } from './validation-templates.js';

const DIR = join(import.meta.dirname, '../../../../../docs/validation/templates');

describe('REQ-M7-005 REQ-M7-013 REQ-M7-023 gabarits de M7 (§10.1)', () => {
  it('18 gabarits, rendus en FR et en EN, champs fusionnés sous m7.', () => {
    expect(M7_TEMPLATES).toHaveLength(18);
    expect(new Set(M7_TEMPLATES.map((t) => t.code)).size).toBe(18);
    for (const t of M7_TEMPLATES) {
      for (const lang of ['fr', 'en'] as const) {
        const doc = toTiptap(t, lang);
        const json = JSON.stringify(doc);
        expect(json).toContain(t.title[lang]);
        for (const sec of t.sections) for (const f of sec.fields) expect(f).toMatch(/^m7\./);
      }
    }
    expect(M7_TEMPLATES.find((t) => t.code === 'TPL-M7-VSR')?.signatures).toEqual([
      'reviewed',
      'approved',
    ]);
  });

  it('les fichiers de docs/validation/templates sont à jour', () => {
    for (const t of M7_TEMPLATES) {
      for (const lang of ['fr', 'en'] as const) {
        const file = JSON.parse(
          readFileSync(join(DIR, `${t.code}.${lang}.json`), 'utf8'),
        ) as unknown;
        expect(file, `${t.code}.${lang}`).toEqual(toTiptap(t, lang));
      }
    }
  });

  it('REQ-M7-037 avis Loi 25 en anglais', () => {
    const f = {
      occurredFrom: null,
      occurredTo: null,
      awareAt: new Date('2026-12-07T14:00:00Z'),
      affectedCount: 2,
      affectedCountApprox: true,
    };
    const p = { infoDescription: 'a', circumstances: 'b', riskAssessment: '', measures: '' };
    const cai = caiNoticeDraft(f, p, 'en');
    expect(cai.elements.find((e) => e.key === 'affectedCount')?.value).toBe('2 (approximate)');
    expect(cai.toComplete).toEqual([
      'organization',
      'contact',
      'riskAssessment',
      'personsNoticeMeasures',
      'measures',
      'personsNotice',
    ]);
    expect(personsNoticeDraft(f, p, 'en').elements[2]?.value).toBe('unknown – unknown');
  });
});
