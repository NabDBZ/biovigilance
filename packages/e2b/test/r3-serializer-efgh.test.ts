import { describe, expect, it } from 'vitest';
import { serializeR3, serializeR3Element } from '../src/r3/serializer/index.js';
import { kids, parseXml, path, attr, text } from '../src/xml/parser.js';
import type { XmlElement } from '../src/xml/builder.js';
import { CS, OBS } from '../src/r3/hl7.js';
import { syntheticBatch, syntheticIcsr } from './support/synthetic.js';
import { richIcsr } from './support/rich.js';

function findAll(e: XmlElement, pred: (x: XmlElement) => boolean): XmlElement[] {
  const out: XmlElement[] = [];
  const walk = (x: XmlElement) => {
    if (pred(x)) out.push(x);
    kids(x).forEach(walk);
  };
  walk(e);
  return out;
}
const byName = (n: string) => (x: XmlElement) => x.name === n;
const obsCode = (code: string) => (x: XmlElement) =>
  x.name === 'observation' &&
  attr(kids(x, 'code')[0], 'code') === code &&
  attr(kids(x, 'code')[0], 'codeSystem') === CS.observation;

describe('sérialiseur R3 — sections E, F, G, H', () => {
  const xml = serializeR3(syntheticBatch(richIcsr()));
  const root = parseXml(xml);
  const inv = path(root, 'PORR_IN049016UV', 'controlActProcess', 'subject', 'investigationEvent')!;
  const reactions = () =>
    kids(path(inv, 'component', 'adverseEventAssessment', 'subject1', 'primaryRole'), 'subjectOf2')
      .flatMap((s) => kids(s, 'observation'))
      .filter(obsCode(OBS.reaction));

  it('REQ-M1-037 : H.1 est le texte de investigationEvent et n’est pas vide', () => {
    expect(text(path(inv, 'text'))).toBe('SYNTHETIC narrative for a fictional patient.');
  });

  it('REQ-M1-021 : E.i.1.1a mot pour mot avec sa langue, E.i.1.2 traduction', () => {
    const r = reactions();
    expect(r).toHaveLength(2);
    const v = kids(r[0]!, 'value')[0]!;
    expect(attr(v, 'codeSystem')).toBe(CS.meddra);
    expect(attr(v, 'codeSystemVersion')).toBe('29.1');
    expect(text(kids(v, 'originalText')[0])).toBe('SYNTHETIC hospitalisée pour éruption');
    expect(attr(kids(v, 'originalText')[0], 'language')).toBe('fre');
    expect(findAll(r[0]!, obsCode(OBS.translation))).toHaveLength(1);
  });

  it('E.i.3.2 : critère vrai = true ; absent = nullFlavor NI (réaction non grave : tous à NI)', () => {
    const r2 = reactions()[1]!;
    for (const code of [
      OBS.death,
      OBS.lifeThreatening,
      OBS.hospitalisation,
      OBS.disabling,
      OBS.congenitalAnomaly,
      OBS.otherMedicallyImportant,
    ]) {
      const o = findAll(r2, obsCode(code));
      expect(o).toHaveLength(1);
      expect(attr(kids(o[0]!, 'value')[0], 'nullFlavor')).toBe('NI');
    }
    const r1 = reactions()[0]!;
    expect(attr(kids(findAll(r1, obsCode(OBS.hospitalisation))[0]!, 'value')[0], 'value')).toBe(
      'true',
    );
  });

  it('F : examens dans un organizer, avec plages et résultat', () => {
    const tests = findAll(
      inv,
      (x) => x.name === 'organizer' && attr(kids(x, 'code')[0], 'code') === '3',
    );
    expect(tests).toHaveLength(1);
    expect(kids(tests[0]!, 'component')).toHaveLength(2);
    expect(findAll(tests[0]!, byName('referenceRange'))).toHaveLength(2);
  });

  it('G : produits, posologies, lot, DIN, causalité par source', () => {
    expect(findAll(inv, byName('lotNumberText')).map((x) => text(x))).toEqual(['SYNTH-LOT-01']);
    const ca = findAll(inv, byName('causalityAssessment'));
    // 2 caractérisations (G.k.1) + 2 causalités (G.k.9.i.2.r)
    expect(ca).toHaveLength(4);
    expect(findAll(inv, obsCode(OBS.additionalInfo))).toHaveLength(2);
    expect(xml).toContain('xsi:type="SXPR_TS"');
    expect(xml).toContain('<period value="1" unit="d"/>');
  });

  it('H.2 à H.5 : commentaires, diagnostic, résumé en français (QO-08)', () => {
    const c1 = kids(path(inv, 'component', 'adverseEventAssessment'), 'component1');
    expect(c1).toHaveLength(4);
    expect(xml).toContain('language="fre">Résumé SYNTHETIC en français.</value>');
  });

  it('sérialisation déterministe', () => {
    expect(serializeR3(syntheticBatch(richIcsr()))).toBe(xml);
    expect(serializeR3Element(syntheticBatch()).name).toBe('MCCI_IN200100UV01');
  });

  it('refuse un lot invalide avant la sérialisation', () => {
    expect(() => serializeR3(syntheticBatch(syntheticIcsr({ e: [] })))).toThrow();
  });

  it('cas minimal : durée seule, indication sans terme, produit sans approbation', () => {
    const i = syntheticIcsr();
    i.e[0] = { ...i.e[0]!, startDate: undefined, duration: { value: 1, unit: 'h' } };
    i.g[0] = { id: 'G1', role: '1', nameAsReported: 'SYNTH', indications: [{ text: 'SYNTH' }] };
    const x = serializeR3(syntheticBatch(i));
    expect(x).toContain('<width value="1" unit="h"/>');
    expect(x).not.toContain('asManufacturedProduct');
  });
});
