/**
 * Section G (R3) : produits (organizer « drug information »), posologies, indications, mesures
 * prises, renseignements supplémentaires, et matrice médicament × réaction (G.k.9.i) émise en
 * `causalityAssessment` sous `adverseEventAssessment`.
 */
import { el, type XmlElement } from '../../xml/builder.js';
import type { Dosage, Drug } from '../../model/index.js';
import {
  CS,
  OBS,
  OID,
  ORG,
  XSI,
  codeEl,
  localId,
  observation,
  valueCE,
  valueMeddra,
  valuePQ,
  valueST,
} from '../hl7.js';
import { ivl, organizer } from './d.js';
import { withWidth } from './e.js';

const KIND = { classCode: 'MMAT', determinerCode: 'KIND' };

/** Code ou texte (EDQM, Q-12 : texte libre par défaut). */
function termOrText(name: string, termId: string | undefined, txt: string | undefined) {
  if (termId === undefined && txt === undefined) return undefined;
  return el(name, { code: termId }, txt !== undefined ? el('originalText', {}, txt) : undefined);
}

function dosageEl(d: Dosage): XmlElement {
  const period =
    d.numberOfUnitsInInterval !== undefined || d.intervalUnit !== undefined
      ? el(
          'comp',
          { [XSI]: 'PIVL_TS' },
          el('period', { value: d.numberOfUnitsInInterval, unit: d.intervalUnit }),
        )
      : undefined;
  const interval = withWidth(ivl(d.startDate, d.endDate), d.duration);
  const effectiveTime =
    period || interval
      ? el(
          'effectiveTime',
          { [XSI]: 'SXPR_TS' },
          period,
          interval ? el('comp', { [XSI]: 'IVL_TS', operator: 'A' }, interval.children) : undefined,
        )
      : undefined;
  const form = termOrText('formCode', d.doseFormTermId, d.doseFormText);
  return el(
    'outboundRelationship2',
    { typeCode: 'COMP' },
    el(
      'substanceAdministration',
      { classCode: 'SBADM', moodCode: 'EVN' },
      d.dosageText !== undefined ? el('text', {}, d.dosageText) : undefined,
      effectiveTime,
      termOrText('routeCode', d.routeTermId, d.routeText),
      d.dose ? el('doseQuantity', { value: d.dose.value, unit: d.dose.unit }) : undefined,
      d.batchNumber !== undefined || form
        ? el(
            'consumable',
            { typeCode: 'CSM' },
            el(
              'instanceOfKind',
              { classCode: 'INST' },
              d.batchNumber !== undefined
                ? el(
                    'productInstanceInstance',
                    { classCode: 'MMAT', determinerCode: 'INSTANCE' },
                    el('lotNumberText', {}, d.batchNumber),
                  )
                : undefined,
              el('kindOfProduct', KIND, form),
            ),
          )
        : undefined,
    ),
  );
}

function productEl(g: Drug): XmlElement {
  const approval =
    g.authorisationNumber !== undefined ||
    g.authorisationCountry !== undefined ||
    g.mahName !== undefined
      ? el(
          'asManufacturedProduct',
          { classCode: 'MANU' },
          el(
            'subjectOf',
            { typeCode: 'SBJ' },
            el(
              'approval',
              { classCode: 'CNTRCT', moodCode: 'EVN' },
              g.authorisationNumber !== undefined
                ? el('id', { root: OID.authorisationNumber, extension: g.authorisationNumber })
                : undefined,
              g.mahName !== undefined
                ? el(
                    'holder',
                    { typeCode: 'HLD' },
                    el(
                      'role',
                      { classCode: 'HLD' },
                      el(
                        'playingOrganization',
                        { classCode: 'ORG', determinerCode: 'INSTANCE' },
                        el('name', {}, g.mahName),
                      ),
                    ),
                  )
                : undefined,
              g.authorisationCountry !== undefined
                ? el(
                    'author',
                    { typeCode: 'AUT' },
                    el(
                      'territorialAuthority',
                      { classCode: 'TERR' },
                      el(
                        'territory',
                        { classCode: 'NAT', determinerCode: 'INSTANCE' },
                        codeEl('code', g.authorisationCountry, CS.country),
                      ),
                    ),
                  )
                : undefined,
            ),
          ),
        )
      : undefined;
  const obtained =
    g.countryObtained !== undefined
      ? el(
          'subjectOf',
          { typeCode: 'SBJ' },
          el(
            'productEvent',
            { classCode: 'ACT', moodCode: 'EVN' },
            codeEl('code', '1', CS.productEvent),
            el(
              'performer',
              { typeCode: 'PRF' },
              el(
                'assignedEntity',
                { classCode: 'ASSIGNED' },
                el(
                  'representedOrganization',
                  { classCode: 'ORG', determinerCode: 'INSTANCE' },
                  el('addr', {}, el('country', {}, g.countryObtained)),
                ),
              ),
            ),
          ),
        )
      : undefined;
  return el(
    'consumable',
    { typeCode: 'CSM' },
    el(
      'instanceOfKind',
      { classCode: 'INST' },
      el(
        'kindOfProduct',
        KIND,
        el('name', {}, g.nameAsReported),
        approval,
        g.substances.map((s) =>
          el(
            'ingredient',
            { classCode: 'ACTI' },
            s.strength
              ? el(
                  'quantity',
                  {},
                  el('numerator', { value: s.strength.value, unit: s.strength.unit }),
                  el('denominator', { value: 1 }),
                )
              : undefined,
            el(
              'ingredientSubstance',
              KIND,
              s.termId !== undefined ? el('code', { code: s.termId }) : undefined,
              el('name', {}, s.name),
            ),
          ),
        ),
      ),
      obtained,
    ),
  );
}

function drugEl(g: Drug): XmlElement {
  return el(
    'substanceAdministration',
    { classCode: 'SBADM', moodCode: 'EVN' },
    localId(g.id),
    productEl(g),
    g.reactionAssessments.flatMap((a) => [
      a.onsetFromStart
        ? el(
            'outboundRelationship1',
            { typeCode: 'SAS' },
            el('pauseQuantity', { value: a.onsetFromStart.value, unit: a.onsetFromStart.unit }),
            el('actReference', { classCode: 'OBS', moodCode: 'EVN' }, localId(a.reactionId)),
          )
        : undefined,
      a.onsetFromLastDose
        ? el(
            'outboundRelationship1',
            { typeCode: 'SAE' },
            el('pauseQuantity', {
              value: a.onsetFromLastDose.value,
              unit: a.onsetFromLastDose.unit,
            }),
            el('actReference', { classCode: 'OBS', moodCode: 'EVN' }, localId(a.reactionId)),
          )
        : undefined,
      a.recurrence
        ? el(
            'outboundRelationship2',
            { typeCode: 'PERT' },
            observation(
              OBS.recurrence,
              valueCE(a.recurrence, CS.recurrence),
              el(
                'outboundRelationship1',
                { typeCode: 'REFR' },
                el('actReference', { classCode: 'OBS', moodCode: 'EVN' }, localId(a.reactionId)),
              ),
            ),
          )
        : undefined,
    ]),
    g.cumulativeDose
      ? el(
          'outboundRelationship2',
          { typeCode: 'SUMM' },
          observation(OBS.cumulativeDose, valuePQ(g.cumulativeDose)),
        )
      : undefined,
    g.gestationAtExposure
      ? el(
          'outboundRelationship2',
          { typeCode: 'PERT' },
          observation(OBS.gestation, valuePQ(g.gestationAtExposure)),
        )
      : undefined,
    g.additionalInfoCodes.map((c) =>
      el(
        'outboundRelationship2',
        { typeCode: 'REFR' },
        observation(OBS.additionalInfo, valueCE(c, CS.additionalInfo)),
      ),
    ),
    g.additionalInfoText !== undefined
      ? el(
          'outboundRelationship2',
          { typeCode: 'REFR' },
          observation(OBS.additionalInfoText, valueST(g.additionalInfoText)),
        )
      : undefined,
    g.dosages.map(dosageEl),
    g.indications.map((i) =>
      el(
        'inboundRelationship',
        { typeCode: 'RSON' },
        observation(
          OBS.indication,
          i.term
            ? valueMeddra(i.term, i.text)
            : el('value', { [XSI]: 'CE' }, el('originalText', {}, i.text ?? '')),
        ),
      ),
    ),
    g.actionTaken !== undefined
      ? el(
          'inboundRelationship',
          { typeCode: 'CAUS' },
          el(
            'act',
            { classCode: 'ACT', moodCode: 'EVN' },
            codeEl('code', g.actionTaken, CS.actionTaken),
          ),
        )
      : undefined,
  );
}

/** Caractérisation (G.k.1) et causalité (G.k.9.i.2.r) : `adverseEventAssessment/component`. */
function assessmentEls(g: Drug): XmlElement[] {
  const productRef = el(
    'subject2',
    { typeCode: 'SUBJ' },
    el('productUseReference', { classCode: 'SBADM', moodCode: 'EVN' }, localId(g.id)),
  );
  const characterization = el(
    'component',
    { typeCode: 'COMP' },
    el(
      'causalityAssessment',
      { classCode: 'OBS', moodCode: 'EVN' },
      codeEl('code', OBS.characterization, CS.observation),
      valueCE(g.role, CS.drugRole),
      productRef,
    ),
  );
  const causality = g.reactionAssessments.flatMap((a) =>
    a.causality.map((c) =>
      el(
        'component',
        { typeCode: 'COMP' },
        el(
          'causalityAssessment',
          { classCode: 'OBS', moodCode: 'EVN' },
          codeEl('code', OBS.causality, CS.observation),
          valueST(c.result),
          el('methodCode', {}, el('originalText', {}, c.method)),
          el(
            'author',
            { typeCode: 'AUT' },
            el(
              'assignedEntity',
              { classCode: 'ASSIGNED' },
              el('code', {}, el('originalText', {}, c.source)),
            ),
          ),
          el(
            'subject1',
            { typeCode: 'SUBJ' },
            el(
              'adverseEffectReference',
              { classCode: 'OBS', moodCode: 'EVN' },
              localId(a.reactionId),
            ),
          ),
          productRef,
        ),
      ),
    ),
  );
  return [characterization, ...causality];
}

export interface DrugParts {
  subjectOf2: XmlElement[];
  assessmentComponents: XmlElement[];
}

export function serializeDrugsG(drugs: Drug[]): DrugParts {
  return {
    subjectOf2: [el('subjectOf2', { typeCode: 'SBJ' }, organizer(ORG.drugs, drugs.map(drugEl)))],
    assessmentComponents: drugs.flatMap(assessmentEls),
  };
}
