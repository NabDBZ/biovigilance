/** Section F (R3) : examens et procédures (organizer « tests »). */
import { el, type XmlElement } from '../../xml/builder.js';
import type { Test } from '../../model/index.js';
import { CS, OBS, ORG, XSI, codeEl, observation, tsEl, valueBL, valueED, valueST } from '../hl7.js';
import { organizer } from './d.js';

/** Système HL7 ObservationInterpretation (L = bas, H = haut) pour F.r.4 / F.r.5. */
export const INTERPRETATION_CS = '2.16.840.1.113883.5.83';

const range = (kind: 'L' | 'H', v: string | undefined) =>
  v === undefined
    ? undefined
    : el(
        'referenceRange',
        { typeCode: 'REFV' },
        el(
          'observationRange',
          { classCode: 'OBS', moodCode: 'EVN.CRT' },
          valueST(v),
          el('interpretationCode', { code: kind, codeSystem: INTERPRETATION_CS }),
        ),
      );

const pert = (o: XmlElement) => el('outboundRelationship2', { typeCode: 'PERT' }, o);

function testEl(t: Test): XmlElement {
  const code = t.term
    ? codeEl('code', t.term.code, CS.meddra, { codeSystemVersion: t.term.version })
    : el('code', {});
  code.children.push(el('originalText', {}, t.name));
  return el(
    'observation',
    { classCode: 'OBS', moodCode: 'EVN' },
    code,
    t.resultText !== undefined ? el('text', {}, t.resultText) : undefined, // F.r.3.4
    tsEl('effectiveTime', t.date),
    t.resultValue !== undefined
      ? el('value', { [XSI]: 'IVL_PQ' }, el('center', { value: t.resultValue, unit: t.resultUnit }))
      : undefined,
    t.resultCode
      ? el('interpretationCode', { code: t.resultCode, codeSystem: CS.testResult })
      : undefined,
    range('L', t.normalLow),
    range('H', t.normalHigh),
    t.comments ? pert(observation(OBS.comment, valueED(t.comments))) : undefined,
    t.moreInformationAvailable !== undefined
      ? pert(observation(OBS.moreInfo, valueBL(t.moreInformationAvailable)))
      : undefined,
  );
}

export function serializeTestsF(tests: Test[]): XmlElement[] {
  if (!tests.length) return [];
  return [el('subjectOf2', { typeCode: 'SBJ' }, organizer(ORG.tests, tests.map(testEl)))];
}
