/**
 * Conversion du modèle canonique (R3) vers ce que l'E2B(R2) (DTD ICH ICSR 2.1) peut porter.
 *
 * ⚠ STATUT : À CONFIRMER (spec M1 §10.1 : « la colonne R2 est à confirmer contre la DTD ICH
 * ICSR 2.1 et le document technique du BGRPC »). Ni la DTD 2.1 ni le Backwards/Forwards
 * Compatibility guide (Appendix I(B)) n'ont pu être consultés lors de la construction (site ICH
 * inaccessible). Les correspondances de codes citées par la spec (§10.1) sont appliquées telles
 * quelles ; les autres sont marquées « non vérifiées » dans `R2_UNVERIFIED`.
 *
 * `projectToR2` est une projection pure : `parseR2(serializeR2(x))` doit égaler `projectToR2(x)`.
 * Chaque perte d'information produit un avertissement `R2-CONV-*` (sans PII).
 */
import {
  BatchSchema,
  SERIOUSNESS_KEYS,
  isNullFlavored,
  type Batch,
  type BatchInput,
  type Drug,
  type Icsr,
  type NullFlavored,
  type Quantity,
  type Seriousness,
} from '../model/index.js';
import type { ValidationIssue } from '../validation/report.js';
import { fromHl7Ts, toHl7Ts } from '../time.js';

export const R2_MAPPING_STATUS = 'a-confirmer' as const;

/** Correspondances reprises de la spec M1 §10.1 (elles-mêmes « à confirmer »). */
export const OUTCOME_R3_TO_R2: Record<string, string> = {
  '0': '6',
  '1': '1',
  '2': '2',
  '3': '3',
  '4': '4',
  '5': '5',
};
export const ACTION_R3_TO_R2: Record<string, string> = {
  '0': '5',
  '1': '1',
  '2': '2',
  '3': '3',
  '4': '4',
  '9': '6',
};
export const AGE_UNIT_R3_TO_R2: Record<string, string> = {
  '10.a': '800',
  a: '801',
  mo: '802',
  wk: '803',
  d: '804',
  h: '805',
};

/** Correspondances NON vérifiées (connues de l'agent, à confronter à la DTD 2.1). */
export const DURATION_UNIT_R3_TO_R2: Record<string, string> = {
  a: '801',
  mo: '802',
  wk: '803',
  d: '804',
  h: '805',
  min: '806',
  s: '807',
};
export const GESTATION_UNIT_R3_TO_R2: Record<string, string> = {
  mo: '802',
  wk: '803',
  d: '804',
  '{trimester}': '810',
};
export const RECURRENCE_R3_TO_R2: Record<string, string> = { '1': '1', '2': '2', '3': '3' };
export const R2_UNVERIFIED = [
  'DURATION_UNIT_R3_TO_R2',
  'GESTATION_UNIT_R3_TO_R2',
  'RECURRENCE_R3_TO_R2',
  'R2 date format codes (102, 610, 602, 204)',
  'R2 boolean codes (1 = oui, 2 = non, 3 = inconnu)',
  'R2 sendertype (7 → 6)',
  'R2 patientagegroup (0 sans équivalent)',
  'R2 drugcharacterization (4 → 2 + texte G.k.11)',
] as const;

export const invert = (m: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(m).map(([k, v]) => [v, k]));

const val = <T>(v: T | NullFlavored | undefined): T | undefined =>
  v === undefined || isNullFlavored(v) ? undefined : v;

function mapQty(q: Quantity | undefined, table: Record<string, string>): Quantity | undefined {
  return q && table[q.unit] !== undefined ? q : undefined;
}

/** Normalise un TS au format R2 : date seule (8), mois (6), année (4) ou 14 chiffres UTC. */
export function r2Ts(ts: string | undefined): string | undefined {
  if (ts === undefined) return undefined;
  const digits = ts.replace(/\.\d+/, '').replace(/[+-]\d{4}$/, '');
  if (digits.length <= 8)
    return digits.length === 4 || digits.length === 6 || digits.length === 8
      ? digits
      : digits.slice(0, 8);
  return toHl7Ts(fromHl7Ts(ts) as Date);
}

export function r2Date(ts: string | undefined): string | undefined {
  const t = r2Ts(ts);
  return t === undefined ? undefined : t.slice(0, 8);
}

type Assessment = Drug['reactionAssessments'][number];
type Reaction = Icsr['e'][number];

/** Trie des évaluations selon l'ordre des réactions (forme canonique commune R2 ↔ canonique). */
export function sortAssessments(list: Assessment[], reactions: Reaction[]): Assessment[] {
  const idx = (id: string) => {
    const i = reactions.findIndex((r) => r.id === id);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  return [...list].sort((a, b) => idx(a.reactionId) - idx(b.reactionId));
}

/**
 * R2 : la causalité (`drugreactionrelatedness`) désigne la réaction par son LLT ; les délais
 * d'apparition et la réadministration sont au niveau du produit. Ils sont rattachés à la
 * première réaction évaluée (ou R1).
 */
function projectAssessments(
  list: Assessment[],
  idMap: Map<string, string>,
  reactions: Reaction[],
): Assessment[] {
  const canon = (rid: string) => {
    const r = reactions.find((x) => x.id === (idMap.get(rid) ?? rid));
    return r ? (reactions.find((x) => x.term.code === r.term.code) as Reaction).id : rid;
  };
  const groups = new Map<string, Assessment>();
  for (const a of list) {
    for (const c of a.causality) {
      const id = canon(a.reactionId);
      const g = groups.get(id) ?? { reactionId: id, causality: [] };
      g.causality.push(c);
      groups.set(id, g);
    }
  }
  const sorted = sortAssessments([...groups.values()], reactions);
  const first = list[0];
  const onsetFromStart = mapQty(first?.onsetFromStart, DURATION_UNIT_R3_TO_R2);
  const onsetFromLastDose = mapQty(first?.onsetFromLastDose, DURATION_UNIT_R3_TO_R2);
  const recurrence =
    first?.recurrence && RECURRENCE_R3_TO_R2[first.recurrence] ? first.recurrence : undefined;
  if (onsetFromStart || onsetFromLastDose || recurrence) {
    const target = sorted[0] ?? { reactionId: 'R1', causality: [] };
    if (!sorted.length) sorted.push(target);
    Object.assign(target, { onsetFromStart, onsetFromLastDose, recurrence });
  }
  return sorted;
}

export interface R2Projection {
  batch: Batch;
  warnings: ValidationIssue[];
}

/** Projection d'un ICSR (déjà validé) ; `warn` reçoit les pertes. */
export function projectIcsrToR2(
  src: Icsr,
  warn: (ruleId: string, path: string, message: string) => void,
): Icsr {
  const icsr: Icsr = structuredClone(src);
  const { c, d, h } = icsr;

  // --- C ---
  c.transmissionDate = r2Date(c.transmissionDate) as string;
  c.initialReceiptDate = r2Date(c.initialReceiptDate) as string;
  c.latestReceiptDate = r2Date(c.latestReceiptDate) as string;
  if (c.documents.some((x) => x.attachment))
    warn('R2-CONV-ATTACHMENT', 'C.1.6.1.r.2', 'pièces jointes non transmissibles en R2');
  c.documents = c.documents.length
    ? [{ description: c.documents.map((x) => x.description).join('; ') }]
    : [];
  if (isNullFlavored(c.fulfilExpeditedCriteria)) {
    warn('R2-CONV-NULLFLAVOR', 'C.1.7', 'nullFlavor sans équivalent en R2');
    c.fulfilExpeditedCriteria = { nullFlavor: 'NI' };
  }
  if (c.firstSender !== '2')
    warn('R2-CONV-FIRST-SENDER', 'C.1.8.2', 'C.1.8.2 sans équivalent en R2');
  c.firstSender = '2';
  if (c.otherCaseIdentifiers !== undefined && c.otherCaseIdentifiers !== true)
    c.otherCaseIdentifiers = undefined;
  if (c.nullificationAmendment === '2') {
    warn('R2-CONV-AMENDMENT', 'C.1.11.1', 'amendement sans équivalent en R2 (envoyé comme suivi)');
    c.nullificationAmendment = undefined;
    c.nullificationReason = undefined;
  }
  // Sources primaires : la source réglementaire en premier (R2 : 1er primarysource).
  c.primarySources = [...c.primarySources]
    .sort((a, b) => Number(b.primaryForRegulatory) - Number(a.primaryForRegulatory))
    .map((p, i) => {
      const q = Object.fromEntries(
        Object.entries(p).filter(([, v]) => !isNullFlavored(v)),
      ) as typeof p;
      if (q.telephone !== undefined)
        warn(
          'R2-CONV-REPORTER-TEL',
          `C.2.r[${i}].2.7`,
          'téléphone du déclarant sans équivalent en R2',
        );
      return { ...q, telephone: undefined, primaryForRegulatory: i === 0 };
    });
  if (c.sender.type === '7') {
    warn('R2-CONV-SENDER-TYPE', 'C.3.1', 'C.3.1 = 7 sans équivalent en R2 (6 « autre »)');
    c.sender.type = '6';
  }
  if (c.literature.some((l) => l.document))
    warn('R2-CONV-ATTACHMENT', 'C.4.r.2', 'article joint non transmissible en R2');
  c.literature = c.literature.map((l) => ({ reference: l.reference }));
  if (c.study) {
    if (c.study.registrations.length)
      warn('R2-CONV-STUDY', 'C.5.1.r', 'numéros d’enregistrement sans équivalent en R2');
    c.study = {
      registrations: [],
      name: val(c.study.name),
      sponsorStudyNumber: val(c.study.sponsorStudyNumber),
      studyType: c.study.studyType,
    };
  }

  // --- D ---
  const dropNf = <T>(v: T | NullFlavored | undefined, path: string): T | undefined => {
    if (isNullFlavored(v)) warn('R2-CONV-NULLFLAVOR', path, 'nullFlavor omis en R2');
    return val(v);
  };
  d.name = dropNf(d.name, 'D.1');
  d.birthDate = r2Date(dropNf(d.birthDate, 'D.2.1'));
  d.ageAtOnset = mapQty(d.ageAtOnset, AGE_UNIT_R3_TO_R2);
  d.gestationAtOnset = mapQty(d.gestationAtOnset, GESTATION_UNIT_R3_TO_R2);
  if (d.ageGroup === '0') {
    warn('R2-CONV-AGE-GROUP', 'D.2.3', 'groupe d’âge « fœtus » sans équivalent en R2');
    d.ageGroup = undefined;
  }
  d.sex = dropNf(d.sex, 'D.5');
  d.lastMenstrualDate = r2Date(d.lastMenstrualDate);
  d.concomitantTherapies = undefined; // D.7.3 : sans équivalent en R2
  const hist = (list: Icsr['d']['medicalHistory']) =>
    list.map((m) => ({
      term: m.term,
      startDate: r2Date(val(m.startDate)),
      continuing: isNullFlavored(m.continuing) ? ({ nullFlavor: 'UNK' } as const) : m.continuing,
      endDate: r2Date(val(m.endDate)),
      comments: m.comments,
    }));
  d.medicalHistory = hist(d.medicalHistory);
  d.pastDrugs = d.pastDrugs.map((p) => ({
    ...p,
    startDate: r2Date(val(p.startDate)),
    endDate: r2Date(val(p.endDate)),
  }));
  if (d.death) {
    d.death = {
      date: r2Date(val(d.death.date)),
      reportedCauses: d.death.reportedCauses.map((x) =>
        x.term ? { term: x.term } : { text: x.text },
      ),
      autopsyDone: isNullFlavored(d.death.autopsyDone)
        ? { nullFlavor: 'UNK' }
        : d.death.autopsyDone,
      autopsyCauses: d.death.autopsyCauses.map((x) =>
        x.term ? { term: x.term } : { text: x.text },
      ),
    };
  }
  if (d.parent) {
    const p = d.parent;
    d.parent = {
      name: val(p.name),
      birthDate: r2Date(val(p.birthDate)),
      age: mapQty(p.age, AGE_UNIT_R3_TO_R2),
      lastMenstrualDate: r2Date(p.lastMenstrualDate),
      weightKg: p.weightKg,
      heightCm: p.heightCm,
      sex: val(p.sex),
      medicalHistory: hist(p.medicalHistory),
      medicalHistoryText: p.medicalHistoryText,
    };
  }

  // --- E : critères de gravité, confirmation médicale et pays regroupés au niveau du cas ---
  const caseSeriousness: Seriousness = {};
  for (const k of SERIOUSNESS_KEYS)
    if (icsr.e.some((r) => r.seriousness[k])) caseSeriousness[k] = true;
  const confirmed = icsr.e.some((r) => r.medicallyConfirmed === true)
    ? true
    : icsr.e.length > 0 && icsr.e.every((r) => r.medicallyConfirmed === false)
      ? false
      : undefined;
  const occurCountry = icsr.e.find((r) => r.country)?.country;
  const reactionIds = new Map<string, string>();
  icsr.e = icsr.e.map((r, i) => {
    const id = `R${i + 1}`;
    reactionIds.set(r.id, id);
    if (r.translation)
      warn('R2-CONV-TRANSLATION', `E.i[${i}].1.2`, 'traduction sans équivalent en R2');
    return {
      id,
      primarySourceReaction: r.primarySourceReaction,
      term: r.term,
      termHighlighted: r.termHighlighted,
      seriousness: { ...caseSeriousness },
      startDate: r2Ts(val(r.startDate)),
      endDate: r2Ts(val(r.endDate)),
      duration: mapQty(r.duration, DURATION_UNIT_R3_TO_R2),
      outcome: r.outcome,
      medicallyConfirmed: confirmed,
      country: occurCountry,
    };
  });

  // --- F ---
  icsr.f = icsr.f.map((t) => ({
    date: r2Date(val(t.date)),
    name: t.name,
    resultValue: t.resultValue,
    resultUnit: t.resultValue !== undefined ? t.resultUnit : undefined,
    resultText: t.resultValue === undefined ? t.resultText : undefined,
    normalLow: t.normalLow,
    normalHigh: t.normalHigh,
    moreInformationAvailable: t.moreInformationAvailable,
  }));

  // --- G : une entrée `drug` par posologie (R2 ne porte qu'une posologie par produit) ---
  const drugs: Drug[] = [];
  icsr.g.forEach((g, k) => {
    const regimens = g.dosages.length ? g.dosages : [undefined];
    if (regimens.length > 1)
      warn('R2-CONV-DOSAGE', `G.k[${k}].4.r`, 'une entrée drug par posologie en R2');
    let role = g.role;
    const texts: string[] = [];
    if (role === '4') {
      warn('R2-CONV-ROLE', `G.k[${k}].1`, 'G.k.1 = 4 sans équivalent en R2 (2 + texte)');
      role = '2';
      texts.push('Drug not administered (G.k.1 = 4)');
    }
    if (g.additionalInfoCodes.length) texts.push(`G.k.10.r: ${g.additionalInfoCodes.join(', ')}`);
    if (g.additionalInfoText) texts.push(g.additionalInfoText);
    if (g.cumulativeDose)
      warn('R2-CONV-UNIT', `G.k[${k}].5`, 'dose cumulée : codes d’unité R2 à confirmer');
    const indication = g.indications[0];
    regimens.forEach((dose, r) => {
      if (dose?.dose)
        warn(
          'R2-CONV-UNIT',
          `G.k[${k}].4.r[${r}].1`,
          'dose structurée : codes d’unité R2 à confirmer, texte transmis',
        );
      if (dose?.routeText && !/^\d{3}$/.test(dose.routeTermId ?? '')) {
        warn(
          'R2-CONV-ROUTE',
          `G.k[${k}].4.r[${r}].10`,
          'voie : code ICH R2 à confirmer, non transmise',
        );
      }
      const unitsOk =
        dose?.intervalUnit !== undefined && DURATION_UNIT_R3_TO_R2[dose.intervalUnit] !== undefined;
      drugs.push({
        id: `G${drugs.length + 1}`,
        role,
        nameAsReported: g.nameAsReported,
        substances: g.substances.map((s) => ({ name: s.name })),
        countryObtained: g.countryObtained,
        authorisationNumber: g.authorisationNumber,
        authorisationCountry: g.authorisationCountry,
        mahName: g.mahName,
        dosages: dose
          ? [
              {
                numberOfUnitsInInterval: unitsOk ? dose.numberOfUnitsInInterval : undefined,
                intervalUnit: unitsOk ? dose.intervalUnit : undefined,
                startDate: r2Date(val(dose.startDate)),
                endDate: r2Date(val(dose.endDate)),
                duration: mapQty(dose.duration, DURATION_UNIT_R3_TO_R2),
                batchNumber: dose.batchNumber,
                dosageText:
                  dose.dosageText ??
                  (dose.dose ? `${dose.dose.value} ${dose.dose.unit}` : undefined),
                doseFormText: dose.doseFormText,
                routeTermId: /^\d{3}$/.test(dose.routeTermId ?? '') ? dose.routeTermId : undefined,
              },
            ]
              .map((x) => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined)))
              .filter((x) => Object.keys(x).length > 0)
          : [],
        gestationAtExposure: mapQty(g.gestationAtExposure, GESTATION_UNIT_R3_TO_R2),
        indications: indication
          ? [indication.term ? { term: indication.term } : { text: indication.text }]
          : [],
        actionTaken: g.actionTaken,
        reactionAssessments: projectAssessments(g.reactionAssessments, reactionIds, icsr.e),
        additionalInfoCodes: [],
        additionalInfoText: texts.length ? texts.join(' | ') : undefined,
      });
    });
  });
  icsr.g = drugs;

  // --- H ---
  if (h.summaries.length) warn('R2-CONV-SUMMARY', 'H.5.r', 'résumés H.5.r sans équivalent en R2');
  if (h.senderDiagnoses.length > 1) warn('R2-CONV-DIAGNOSIS', 'H.3.r', 'un seul diagnostic en R2');
  icsr.h = {
    narrative: h.narrative,
    reporterComments: h.reporterComments,
    senderDiagnoses: h.senderDiagnoses.slice(0, 1),
    senderComments: h.senderComments,
    summaries: [],
  };
  return icsr;
}

/** Retire récursivement les clés `undefined` (comparaison stable des projections). */
export function prune<T>(v: T): T {
  if (Array.isArray(v)) return v.map(prune) as T;
  if (v && typeof v === 'object') {
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>)
        .filter(([, x]) => x !== undefined)
        .map(([k, x]) => [k, prune(x)]),
    ) as T;
  }
  return v;
}

export function projectToR2(input: BatchInput): R2Projection {
  const batch = BatchSchema.parse(input);
  const warnings: ValidationIssue[] = [];
  const messages = batch.messages.map((m, i) => ({
    messageNumber: `${batch.batchNumber}-${i + 1}`,
    senderId: batch.senderId,
    receiverId: batch.receiverId,
    creationTime: r2Ts(batch.transmissionTime) as string,
    icsr: projectIcsrToR2(m.icsr, (ruleId, path, message) =>
      warnings.push({ ruleId, path: `N.2.r[${i}] ${path}`, severity: 'warning', message }),
    ),
  }));
  return {
    batch: prune(
      BatchSchema.parse({ ...batch, transmissionTime: r2Ts(batch.transmissionTime), messages }),
    ),
    warnings,
  };
}
