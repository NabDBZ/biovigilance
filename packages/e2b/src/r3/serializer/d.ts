/** Section D (R3) : patient, antécédents, médicaments antérieurs, décès, parent. */
import { el, type XmlElement } from '../../xml/builder.js';
import type { z } from 'zod';
import {
  isNullFlavored,
  type CauseSchema,
  type MedicalHistorySchema,
  type NullFlavored,
  type PastDrugSchema,
  type PatientSection,
} from '../../model/index.js';
import {
  CS,
  OBS,
  OID,
  ORG,
  codeEl,
  nullAttr,
  observation,
  textEl,
  tsEl,
  valueBL,
  valueCE,
  valueED,
  valueMeddra,
  valuePQ,
  valueTS,
} from '../hl7.js';

type MedicalHistory = z.infer<typeof MedicalHistorySchema>;
type PastDrug = z.infer<typeof PastDrugSchema>;
type Cause = z.infer<typeof CauseSchema>;

const subjectOf2 = (child: XmlElement) => el('subjectOf2', { typeCode: 'SBJ' }, child);
const component = (child: XmlElement) => el('component', { typeCode: 'COMP' }, child);

export function organizer(code: string, components: XmlElement[]): XmlElement {
  return el(
    'organizer',
    { classCode: 'CATEGORY', moodCode: 'EVN' },
    codeEl('code', code, CS.organizer),
    components.map(component),
  );
}

export function ivl(
  low: string | NullFlavored | undefined,
  high: string | NullFlavored | undefined,
): XmlElement | undefined {
  if (low === undefined && high === undefined) return undefined;
  return el('effectiveTime', { 'xsi:type': 'IVL_TS' }, tsEl('low', low), tsEl('high', high));
}

const genderEl = (sex: string | NullFlavored | undefined) =>
  sex === undefined
    ? undefined
    : isNullFlavored(sex)
      ? el('administrativeGenderCode', nullAttr(sex))
      : codeEl('administrativeGenderCode', sex, CS.sex);

function historyEl(h: MedicalHistory): XmlElement {
  return observation(
    codeEl('code', h.term.code, CS.meddra, { codeSystemVersion: h.term.version }),
    undefined,
    ivl(h.startDate, h.endDate),
    h.comments
      ? el(
          'outboundRelationship2',
          { typeCode: 'COMP' },
          observation(OBS.comment, valueED(h.comments)),
        )
      : undefined,
    h.familyHistory !== undefined
      ? el(
          'outboundRelationship2',
          { typeCode: 'EXPL' },
          observation(OBS.familyHistory, valueBL(h.familyHistory)),
        )
      : undefined,
    h.continuing !== undefined
      ? el(
          'inboundRelationship',
          { typeCode: 'REFR' },
          observation(OBS.continuing, valueBL(h.continuing)),
        )
      : undefined,
  );
}

export function historyOrganizer(
  history: MedicalHistory[],
  text: string | undefined,
  concomitant: boolean | undefined,
): XmlElement | undefined {
  const comps = [
    ...history.map(historyEl),
    text !== undefined ? observation(OBS.historyText, valueED(text)) : undefined,
    concomitant !== undefined ? observation(OBS.concomitant, valueBL(concomitant)) : undefined,
  ].filter((x): x is XmlElement => x !== undefined);
  return comps.length ? organizer(ORG.medicalHistory, comps) : undefined;
}

function pastDrugEl(p: PastDrug): XmlElement {
  return el(
    'substanceAdministration',
    { classCode: 'SBADM', moodCode: 'EVN' },
    ivl(p.startDate, p.endDate),
    el(
      'consumable',
      { typeCode: 'CSM' },
      el(
        'instanceOfKind',
        { classCode: 'INST' },
        el('kindOfProduct', { classCode: 'MMAT', determinerCode: 'KIND' }, el('name', {}, p.name)),
      ),
    ),
    p.indication
      ? el(
          'outboundRelationship2',
          { typeCode: 'RSON' },
          observation(OBS.indication, valueMeddra(p.indication)),
        )
      : undefined,
    p.reaction
      ? el(
          'outboundRelationship2',
          { typeCode: 'CAUS' },
          observation(OBS.reaction, valueMeddra(p.reaction)),
        )
      : undefined,
  );
}

const causeValue = (c: Cause) =>
  c.term
    ? valueMeddra(c.term, c.text)
    : el('value', { 'xsi:type': 'CE' }, el('originalText', {}, c.text as string));

function deathEls(d: NonNullable<PatientSection['death']>): XmlElement[] {
  const out = d.reportedCauses.map((c) => subjectOf2(observation(OBS.deathCause, causeValue(c))));
  if (d.autopsyDone !== undefined || d.autopsyCauses.length) {
    out.push(
      subjectOf2(
        observation(
          OBS.autopsy,
          d.autopsyDone !== undefined ? valueBL(d.autopsyDone) : undefined,
          ...d.autopsyCauses.map((c) =>
            el(
              'outboundRelationship2',
              { typeCode: 'DRIV' },
              observation(OBS.autopsyCause, causeValue(c)),
            ),
          ),
        ),
      ),
    );
  }
  return out;
}

function parentEl(p: NonNullable<PatientSection['parent']>): XmlElement {
  const hist = historyOrganizer(p.medicalHistory, p.medicalHistoryText, undefined);
  return el(
    'role',
    { classCode: 'PRS' },
    codeEl('code', 'PRN', OID.roleCode),
    el(
      'associatedPerson',
      { classCode: 'PSN', determinerCode: 'INSTANCE' },
      textEl('name', p.name),
      genderEl(p.sex),
      tsEl('birthTime', p.birthDate),
    ),
    p.age ? subjectOf2(observation(OBS.age, valuePQ(p.age))) : undefined,
    p.lastMenstrualDate
      ? subjectOf2(observation(OBS.lmp, valueTS(p.lastMenstrualDate)))
      : undefined,
    p.weightKg !== undefined
      ? subjectOf2(observation(OBS.weight, valuePQ({ value: p.weightKg, unit: 'kg' })))
      : undefined,
    p.heightCm !== undefined
      ? subjectOf2(observation(OBS.height, valuePQ({ value: p.heightCm, unit: 'cm' })))
      : undefined,
    hist ? subjectOf2(hist) : undefined,
  );
}

export interface PatientParts {
  player1: XmlElement;
  subjectOf2: XmlElement[];
}

export function serializePatientD(d: PatientSection): PatientParts {
  const death = d.death;
  const player1 = el(
    'player1',
    { classCode: 'PSN', determinerCode: 'INSTANCE' },
    textEl('name', d.name),
    genderEl(d.sex),
    tsEl('birthTime', d.birthDate),
    death ? el('deceasedInd', { value: true }) : undefined,
    death ? tsEl('deceasedTime', death.date) : undefined,
    d.parent ? parentEl(d.parent) : undefined,
  );
  const hist = historyOrganizer(d.medicalHistory, d.medicalHistoryText, d.concomitantTherapies);
  const subjects = [
    d.ageAtOnset ? observation(OBS.age, valuePQ(d.ageAtOnset)) : undefined,
    d.gestationAtOnset ? observation(OBS.gestation, valuePQ(d.gestationAtOnset)) : undefined,
    d.ageGroup ? observation(OBS.ageGroup, valueCE(d.ageGroup, CS.ageGroup)) : undefined,
    d.weightKg !== undefined
      ? observation(OBS.weight, valuePQ({ value: d.weightKg, unit: 'kg' }))
      : undefined,
    d.heightCm !== undefined
      ? observation(OBS.height, valuePQ({ value: d.heightCm, unit: 'cm' }))
      : undefined,
    d.lastMenstrualDate ? observation(OBS.lmp, valueTS(d.lastMenstrualDate)) : undefined,
    hist,
    d.pastDrugs.length ? organizer(ORG.pastDrugs, d.pastDrugs.map(pastDrugEl)) : undefined,
  ]
    .filter((x): x is XmlElement => x !== undefined)
    .map(subjectOf2);
  return { player1, subjectOf2: [...subjects, ...(death ? deathEls(death) : [])] };
}
