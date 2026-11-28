/** Section E (R3) : réactions et événements. */
import { el, type XmlElement } from '../../xml/builder.js';
import {
  SERIOUSNESS_KEYS,
  type Quantity,
  type Reaction,
  type Seriousness,
} from '../../model/index.js';
import {
  CS,
  OBS,
  codeEl,
  localId,
  observation,
  valueBL,
  valueCE,
  valueMeddra,
  valueST,
} from '../hl7.js';
import { ivl } from './d.js';

export const SERIOUSNESS_OBS: Record<keyof Seriousness, string> = {
  death: OBS.death,
  lifeThreatening: OBS.lifeThreatening,
  hospitalisation: OBS.hospitalisation,
  disabling: OBS.disabling,
  congenitalAnomaly: OBS.congenitalAnomaly,
  otherMedicallyImportant: OBS.otherMedicallyImportant,
};

/** Ajoute une durée (`width`) à un intervalle IVL_TS, en le créant au besoin. */
export function withWidth(
  time: XmlElement | undefined,
  duration: Quantity | undefined,
): XmlElement | undefined {
  if (!duration) return time;
  const t = time ?? el('effectiveTime', { 'xsi:type': 'IVL_TS' });
  t.children.push(el('width', { value: duration.value, unit: duration.unit }));
  return t;
}

const pert = (o: XmlElement) => el('outboundRelationship2', { typeCode: 'PERT' }, o);

export function reactionEl(r: Reaction): XmlElement {
  const effectiveTime = withWidth(ivl(r.startDate, r.endDate), r.duration);
  return el(
    'subjectOf2',
    { typeCode: 'SBJ' },
    el(
      'observation',
      { classCode: 'OBS', moodCode: 'EVN' },
      localId(r.id),
      codeEl('code', OBS.reaction, CS.observation),
      effectiveTime,
      valueMeddra(r.term, r.primarySourceReaction, r.primarySourceLanguage),
      r.country
        ? el(
            'location',
            { typeCode: 'LOC' },
            el(
              'locatedEntity',
              { classCode: 'LOCE' },
              el(
                'locatedPlace',
                { classCode: 'COUNTRY', determinerCode: 'INSTANCE' },
                codeEl('code', r.country, CS.country),
              ),
            ),
          )
        : undefined,
      r.translation ? pert(observation(OBS.translation, valueST(r.translation))) : undefined,
      r.termHighlighted
        ? pert(observation(OBS.termHighlighted, valueCE(r.termHighlighted, CS.termHighlighted)))
        : undefined,
      // E.i.3.2a-f : true ou nullFlavor NI (réaction non grave : tous à NI).
      SERIOUSNESS_KEYS.map((k) =>
        pert(
          observation(
            SERIOUSNESS_OBS[k],
            valueBL(r.seriousness[k] === true ? true : { nullFlavor: 'NI' }),
          ),
        ),
      ),
      pert(observation(OBS.outcome, valueCE(r.outcome, CS.outcome))),
      r.medicallyConfirmed !== undefined
        ? pert(observation(OBS.medicallyConfirmed, valueBL(r.medicallyConfirmed)))
        : undefined,
    ),
  );
}

export function serializeReactionsE(reactions: Reaction[]): XmlElement[] {
  return reactions.map(reactionEl);
}
