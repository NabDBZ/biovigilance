// M7-05 : analyseur de REQ sur la spec de référence (corpus OQ figé). Données synthétiques.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  diffRequirements,
  gitBlobHash,
  moduleOfCode,
  moduleOfSpec,
  normalizeStatus,
  parseSpecRequirements,
  splitRow,
} from '../src/req-parser/index.js';

const FIXTURE = path.join(import.meta.dirname, 'fixtures/repo/docs/specs/modules/M4_reference.md');
const SPEC = 'docs/specs/modules/M4_reference.md';
const content = readFileSync(FIXTURE, 'utf8');

describe('analyseur de REQ (M7-05)', () => {
  it('@REQ-M7-007 lit seulement les lignes des tableaux de la section 2', () => {
    const { requirements, errors } = parseSpecRequirements(SPEC, content, 'b'.repeat(40));
    expect(errors).toEqual([]);
    expect(requirements.map((r) => r.code)).toEqual([
      'REQ-M4-010',
      'REQ-M4-011',
      'REQ-M4-012',
      'REQ-M4-013',
      'REQ-M4-014',
      'REQ-M4-015',
      'REQ-M4-020',
    ]);
  });

  it('@REQ-M7-007 normalise statut, source « idem », mise en forme et barre échappée', () => {
    const { requirements } = parseSpecRequirements(SPEC, content, 'b'.repeat(40));
    const by = new Map(requirements.map((r) => [r.code, r]));
    expect(by.get('REQ-M4-010')).toMatchObject({
      module: 'm4',
      text: 'Rappel : aviser Santé Canada.',
      basis: 'GUI-0039',
      timing: '24 h',
      sourceUrl: 'https://exemple.test/gui-0039',
      status: 'confirmed',
      specPath: SPEC,
      specGitBlob: 'b'.repeat(40),
    });
    expect(by.get('REQ-M4-011')).toMatchObject({
      text: 'Stratégie de rappel en 72 h.',
      sourceUrl: 'https://exemple.test/gui-0039',
      status: 'confirmed',
      statusRaw: 'confirmé ; détail à confirmer',
    });
    expect(by.get('REQ-M4-012')!.timing).toBeNull();
    expect(by.get('REQ-M4-013')).toMatchObject({
      text: 'Seuil interne de perte | explicable.',
      sourceUrl: 'https://exemple.test/rad',
      status: 'confirmed',
    });
    expect(by.get('REQ-M4-014')!.status).toBe('to_confirm');
    expect(by.get('REQ-M4-015')!.status).toBe('withdrawn');
    expect(by.get('REQ-M4-020')!.sourceUrl).toBe('https://exemple.test/rsd');
  });

  it('signale clairement une spec mal formée (doublon, autre module, cellules, en-tête)', () => {
    const bad = [
      '## 2. Exigences',
      '| REQ-M4-001 | sans en-tête | | | | confirmé |',
      '| REQ | Exigence | Base | Délai | Source | Statut |',
      '|---|---|---|---|---|---|',
      '| REQ-M4-001 | a | b | c | d | confirmé |',
      '| REQ-M4-001 | doublon | b | c | d | confirmé |',
      '| REQ-M1-001 | autre module | b | c | d | confirmé |',
      '| REQ-M4-002 | a | b | c | d | e | confirmé |',
    ].join('\n');
    const { requirements, errors } = parseSpecRequirements(SPEC, bad, 'c'.repeat(40));
    expect(requirements.map((r) => r.code)).toEqual(['REQ-M4-001']);
    expect(errors.map((e) => [e.line, e.message.split(' : ')[1]])).toEqual([
      [2, "ligne hors d'un tableau à en-tête « REQ | Exigence | … | Statut »"],
      [6, 'code en double dans la spec'],
      [7, "code d'un autre module que la spec (M4)"],
      [8, '7 cellules au lieu de 6 (barre verticale non échappée ?)'],
    ]);
  });

  it('statuts, cellules et module de la spec', () => {
    expect(normalizeStatus('**à confirmer**')).toBe('to_confirm');
    expect(normalizeStatus('confirmé (résumé ISPE)')).toBe('confirmed');
    expect(normalizeStatus('Retiré')).toBe('withdrawn');
    expect(normalizeStatus('hérité')).toBe('to_confirm');
    expect(splitRow('| a | b \\| c | d |')).toEqual(['a', 'b | c', 'd']);
    expect(moduleOfSpec('docs/specs/modules/M7_qualite_validation.md')).toBe('m7');
    expect(moduleOfSpec('docs/specs/04_registres.md')).toBeUndefined();
  });

  it('@REQ-M7-007 fonction transverse IA : REQ-IA-NNN lus dans la section « Exigences » de la spec IA', () => {
    const spec = [
      '# IA-01 — fonction transverse (synthétique)',
      '## 2. Gabarit',
      '| Section | Contenu |',
      '|---|---|',
      '| asr.1 | Introduction |',
      '## 13. Exigences de la fonction (REQ-IA)',
      '| REQ | Exigence | Base | Source | Statut |',
      '|---|---|---|---|---|',
      '| REQ-IA-001 | Flag désactivé par défaut | IA-01 §8 | IA-01 §10 | exigence interne |',
      '| ~~REQ-IA-002~~ | Ancienne exigence | IA-01 | — | retiré |',
      '| REQ-M2-001 | Code d’un module dans la spec IA | — | — | confirmé |',
      '## 14. Suite',
      '| REQ | Exigence | Base | Source | Statut |',
      '|---|---|---|---|---|',
      '| REQ-IA-003 | Hors section des exigences | — | — | confirmé |',
    ].join('\n');
    const path_ = 'docs/specs/ia/IA-01_synthetique.md';
    expect(moduleOfSpec(path_)).toBe('ia');
    const { requirements, errors } = parseSpecRequirements(path_, spec, 'c'.repeat(40));
    expect(requirements.map((r) => [r.code, r.module, r.status])).toEqual([
      ['REQ-IA-001', 'ia', 'confirmed'],
      ['REQ-IA-002', 'ia', 'withdrawn'],
    ]);
    expect(errors.map((e) => e.message)).toEqual([
      "REQ-M2-001 : code d'un autre module que la spec (IA)",
    ]);
    // Dans une spec de module, seule la §2 compte et un REQ-IA y est une erreur de spec.
    const m2 = parseSpecRequirements(
      'docs/specs/modules/M2_x.md',
      [
        '## 2. Exigences réglementaires',
        '| REQ | Exigence | Statut |',
        '|---|---|---|',
        '| REQ-IA-004 | x | confirmé |',
        '## 13. Exigences non fonctionnelles',
        '| REQ | Exigence | Statut |',
        '|---|---|---|',
        '| REQ-M2-002 | hors §2 | confirmé |',
      ].join('\n'),
      'd'.repeat(40),
    );
    expect(m2.requirements).toEqual([]);
    expect(m2.errors.map((e) => e.message)).toEqual([
      "REQ-IA-004 : code d'un autre module que la spec (M2)",
    ]);
    expect(moduleOfCode('REQ-M8-001')).toBe('m8');
    expect(moduleOfCode('REQ-IA-017')).toBe('ia');
    expect(moduleOfCode('REQ-XX-001')).toBeUndefined();
  });

  it('@REQ-M7-005 détecte ajouts, changements, retraits et disparitions', () => {
    const { requirements } = parseSpecRequirements(SPEC, content, 'b'.repeat(40));
    const previous = [
      { code: 'REQ-M4-010', status: 'confirmed' as const, text: 'ancien texte' },
      { code: 'REQ-M4-011', status: 'confirmed' as const },
      { code: 'REQ-M4-015', status: 'confirmed' as const },
      { code: 'REQ-M4-030', status: 'confirmed' as const },
      { code: 'REQ-M4-031', status: 'withdrawn' as const },
    ];
    expect(diffRequirements(previous, requirements)).toEqual({
      added: ['REQ-M4-012', 'REQ-M4-013', 'REQ-M4-014', 'REQ-M4-020'],
      changed: ['REQ-M4-010'],
      withdrawn: ['REQ-M4-015'],
      disappeared: ['REQ-M4-030'],
    });
  });

  it('empreinte git identique à `git hash-object`', () => {
    // `printf 'hello\n' | git hash-object --stdin`
    expect(gitBlobHash('hello\n')).toBe('ce013625030ba8dba906f756967f9e9ca394464a');
  });
});
