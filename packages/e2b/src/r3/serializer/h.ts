/** Section H (R3) : récit (H.1 dans `investigationEvent/text`), commentaires, diagnostic, résumés. */
import { el, type XmlElement } from '../../xml/builder.js';
import type { NarrativeSection } from '../../model/index.js';
import { AUTHOR, CS, OBS, codeEl, valueED, valueMeddra } from '../hl7.js';

function event(code: string, value: XmlElement, author?: string): XmlElement {
  return el(
    'component1',
    { typeCode: 'COMP' },
    el(
      'observationEvent',
      { classCode: 'OBS', moodCode: 'EVN' },
      codeEl('code', code, CS.observation),
      value,
      author
        ? el(
            'author',
            { typeCode: 'AUT' },
            el('assignedEntity', { classCode: 'ASSIGNED' }, codeEl('code', author, CS.author)),
          )
        : undefined,
    ),
  );
}

export function serializeNarrativeH(h: NarrativeSection): XmlElement[] {
  return [
    h.reporterComments !== undefined
      ? event(OBS.comment, valueED(h.reporterComments), AUTHOR.reporter)
      : undefined,
    ...h.senderDiagnoses.map((t) => event(OBS.diagnosis, valueMeddra(t), AUTHOR.sender)),
    h.senderComments !== undefined
      ? event(OBS.comment, valueED(h.senderComments), AUTHOR.sender)
      : undefined,
    ...h.summaries.map((s) => event(OBS.summary, valueED(s.text, s.language))),
  ].filter((x): x is XmlElement => x !== undefined);
}
