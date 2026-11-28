import { describe, expect, it } from 'vitest';
import {
  BUILTIN_CODE_LISTS,
  CodeListError,
  CodeListRegistry,
  defaultCodeLists,
  loadCodeListsCsv,
} from '../src/codelists/index.js';

describe('listes de codes', () => {
  it('REQ-M1-024 : G.k.10.r contient les codes cités par la spec', () => {
    for (const c of ['1', '2', '7', '8', '9', '10', '11']) {
      expect(defaultCodeLists.has('additionalInfo', c)).toBe(true);
    }
    expect(defaultCodeLists.label('additionalInfo', '2')).toBe('Overdose');
  });

  it('REQ-M1-038 : aucune liste intégrée n’est marquée vérifiée tant que le package ICH n’est pas chargé', () => {
    expect(BUILTIN_CODE_LISTS.every((l) => !l.verified)).toBe(true);
    expect(defaultCodeLists.unverified().length).toBe(BUILTIN_CODE_LISTS.length);
  });

  it('lève une erreur pour une liste inconnue', () => {
    expect(() => defaultCodeLists.has('nope', '1')).toThrow(CodeListError);
    expect(defaultCodeLists.label('nope', '1')).toBeUndefined();
    expect(defaultCodeLists.get('outcome')?.element).toBe('E.i.7');
    expect(defaultCodeLists.ids()).toContain('drugRole');
  });

  it('charge un CSV normalisé et remplace la liste intégrée', () => {
    const csv =
      '\uFEFFlist_id,code,label\r\nstudyType,1,"Clinical trials"\nstudyType,4,"Other, ""new"""\nnewList,A,Alpha\n\n';
    const lists = loadCodeListsCsv(csv, { newList: 'X.9' });
    expect(lists).toHaveLength(2);
    expect(lists[0]?.verified).toBe(true);
    expect(lists[0]?.element).toBe('C.5.4');
    expect(lists[1]?.element).toBe('X.9');
    const reg = defaultCodeLists.withLists(lists);
    expect(reg.has('studyType', '4')).toBe(true);
    expect(reg.has('studyType', '2')).toBe(false);
    expect(reg.label('studyType', '4')).toBe('Other, "new"');
    expect(reg.unverified()).not.toContain('studyType');
    expect(new CodeListRegistry([]).ids()).toEqual([]);
    const unk = loadCodeListsCsv('list_id,code,label\nzz,1,a', {}, 'unverified');
    expect(unk[0]?.element).toBe('?');
    expect(unk[0]?.verified).toBe(false);
  });

  it('refuse un CSV mal formé', () => {
    expect(() => loadCodeListsCsv('a,b\n')).toThrow(/en-tête/);
    expect(() => loadCodeListsCsv('')).toThrow(/en-tête/);
    expect(() => loadCodeListsCsv('list_id,code,label\nx,1\n')).toThrow(/3 colonnes/);
    expect(() => loadCodeListsCsv('list_id,code,label\n,1,a\n')).toThrow(/vide/);
    expect(() => loadCodeListsCsv('list_id,code,label\nx,1,a\nx,1,b\n')).toThrow(/double/);
    expect(() => loadCodeListsCsv('list_id,code,label\nx,1,"a\n')).toThrow(/guillemet/);
  });
});
