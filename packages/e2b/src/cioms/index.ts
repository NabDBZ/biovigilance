/**
 * Correspondance modèle canonique → champs du formulaire CIOMS I (REQ-M1-022 : mode papier).
 * Le rendu PDF/A et DOCX est fait par M0 documents (lot M1-30) à partir de `CiomsForm`.
 *
 * ⚠ Les libellés FR/EN ci-dessous sont des gabarits BioVigil à valider contre le formulaire
 * CIOMS I officiel ; les champs 20 (arrêt) et 21 (réintroduction) sont DÉRIVÉS de G.k.8, E.i.7
 * et G.k.9.i.4 (aucun élément E2B équivalent) ; les cases 8-12 « anomalie congénitale » et
 * « autre condition médicalement importante » sont ajoutées par prudence (REQ-M1-004, Q-03).
 * Les PII masquées (nullFlavor MSK) restent masquées : appliquer `applyHcProfile` avant
 * l'export à Santé Canada.
 */
import {
  IcsrSchema,
  isNullFlavored,
  type Icsr,
  type IcsrInput,
  type NullFlavored,
  type Quantity,
} from '../model/index.js';

export type CiomsLang = 'fr' | 'en';

export const CIOMS_FIELD_IDS = [
  '1',
  '1a',
  '2',
  '2a',
  '3',
  '4-6',
  '7+13',
  '8-12',
  '14',
  '15',
  '16',
  '17',
  '18',
  '19',
  '20',
  '21',
  '22',
  '23',
  '24a',
  '24b',
  '24c',
  '24d',
  '25',
  '25a',
] as const;
export type CiomsFieldId = (typeof CIOMS_FIELD_IDS)[number];

export const CIOMS_TEMPLATES: Record<CiomsLang, Record<CiomsFieldId, string>> = {
  fr: {
    '1': 'Initiales du patient',
    '1a': 'Pays',
    '2': 'Date de naissance',
    '2a': 'Âge',
    '3': 'Sexe',
    '4-6': 'Début de la réaction',
    '7+13':
      'Description de la ou des réactions (y compris examens et résultats de laboratoire pertinents)',
    '8-12': 'Cocher ce qui s’applique à la réaction indésirable',
    '14': 'Médicament(s) suspect(s) (avec la dénomination commune)',
    '15': 'Dose(s) quotidienne(s)',
    '16': 'Voie(s) d’administration',
    '17': 'Indication(s)',
    '18': 'Dates du traitement (début / fin)',
    '19': 'Durée du traitement',
    '20': 'La réaction a-t-elle disparu à l’arrêt du médicament ?',
    '21': 'La réaction est-elle réapparue à la réintroduction ?',
    '22': 'Médicament(s) concomitant(s) et dates d’administration',
    '23': 'Autres antécédents pertinents',
    '24a': 'Nom et adresse du fabricant',
    '24b': 'N° de contrôle du fabricant',
    '24c': 'Date de réception par le fabricant',
    '24d': 'Source de la déclaration',
    '25': 'Date de la présente déclaration',
    '25a': 'Type de déclaration',
  },
  en: {
    '1': 'Patient initials',
    '1a': 'Country',
    '2': 'Date of birth',
    '2a': 'Age',
    '3': 'Sex',
    '4-6': 'Reaction onset',
    '7+13': 'Describe reaction(s) (including relevant tests/lab data)',
    '8-12': 'Check all appropriate to adverse reaction',
    '14': 'Suspect drug(s) (include generic name)',
    '15': 'Daily dose(s)',
    '16': 'Route(s) of administration',
    '17': 'Indication(s) for use',
    '18': 'Therapy dates (from/to)',
    '19': 'Therapy duration',
    '20': 'Did reaction abate after stopping drug?',
    '21': 'Did reaction reappear after reintroduction?',
    '22': 'Concomitant drug(s) and dates of administration',
    '23': 'Other relevant history',
    '24a': 'Name and address of manufacturer',
    '24b': 'MFR control no.',
    '24c': 'Date received by manufacturer',
    '24d': 'Report source',
    '25': 'Date of this report',
    '25a': 'Report type',
  },
};

const WORDS = {
  fr: {
    masked: 'Masqué',
    unknown: 'Inconnu',
    yes: 'Oui',
    no: 'Non',
    na: 'S.O.',
    male: 'M',
    female: 'F',
    died: 'Décès',
    hospitalisation: 'Hospitalisation ou prolongation',
    disabling: 'Invalidité ou incapacité persistante ou importante',
    lifeThreatening: 'Mise en jeu du pronostic vital',
    congenitalAnomaly: 'Anomalie congénitale',
    otherMedicallyImportant: 'Autre condition médicalement importante',
    study: 'Étude',
    literature: 'Littérature',
    hcp: 'Professionnel de la santé',
    consumer: 'Consommateur ou autre',
    initial: 'Initiale',
    followup: 'Suivi',
    units: {
      a: 'an(s)',
      mo: 'mois',
      wk: 'semaine(s)',
      d: 'jour(s)',
      h: 'heure(s)',
      '10.a': 'décennie(s)',
    } as Record<string, string>,
  },
  en: {
    masked: 'Masked',
    unknown: 'Unknown',
    yes: 'Yes',
    no: 'No',
    na: 'N/A',
    male: 'M',
    female: 'F',
    died: 'Patient died',
    hospitalisation: 'Involved or prolonged inpatient hospitalisation',
    disabling: 'Involved persistent or significant disability or incapacity',
    lifeThreatening: 'Life threatening',
    congenitalAnomaly: 'Congenital anomaly',
    otherMedicallyImportant: 'Other medically important condition',
    study: 'Study',
    literature: 'Literature',
    hcp: 'Health professional',
    consumer: 'Consumer or other',
    initial: 'Initial',
    followup: 'Follow-up',
    units: {
      a: 'year(s)',
      mo: 'month(s)',
      wk: 'week(s)',
      d: 'day(s)',
      h: 'hour(s)',
      '10.a': 'decade(s)',
    } as Record<string, string>,
  },
};

export interface CiomsCheckbox {
  key:
    | 'died'
    | 'hospitalisation'
    | 'disabling'
    | 'lifeThreatening'
    | 'congenitalAnomaly'
    | 'otherMedicallyImportant';
  label: string;
  checked: boolean;
}

export interface CiomsField {
  id: CiomsFieldId;
  label: string;
  value: string;
  checkboxes?: CiomsCheckbox[];
}

export interface CiomsForm {
  lang: CiomsLang;
  safetyReportId: string;
  fields: CiomsField[];
}

/** HL7 TS (partiel) → `AAAA-MM-JJ` (partiel). */
export function formatDate(ts: string | undefined): string {
  if (!ts) return '';
  const d = ts.replace(/[+-]\d{4}$/, '');
  return [d.slice(0, 4), d.slice(4, 6), d.slice(6, 8)].filter(Boolean).join('-');
}

export function toCiomsForm(input: IcsrInput | Icsr, lang: CiomsLang = 'fr'): CiomsForm {
  const icsr = IcsrSchema.parse(input);
  const w = WORDS[lang];
  const { c, d, e, f, g, h } = icsr;
  const txt = (v: string | NullFlavored | undefined) =>
    v === undefined ? '' : isNullFlavored(v) ? (v.nullFlavor === 'MSK' ? w.masked : w.unknown) : v;
  const qty = (q: Quantity | undefined) => (q ? `${q.value} ${w.units[q.unit] ?? q.unit}` : '');
  const date = (v: string | NullFlavored | undefined) =>
    isNullFlavored(v) ? txt(v) : formatDate(v);
  const suspects = g.filter((x) => x.role === '1' || x.role === '3');
  const concomitants = g.filter((x) => x.role === '2');
  const list = (items: string[]) => items.filter(Boolean).join('; ');
  const sv = (k: CiomsCheckbox['key']) =>
    k === 'died'
      ? e.some((r) => r.seriousness.death) || d.death !== undefined
      : e.some((r) => r.seriousness[k]);
  const onset = e
    .map((r) => (isNullFlavored(r.startDate) ? undefined : r.startDate))
    .filter((x): x is string => x !== undefined)
    .sort()[0];
  const outcomeOf = (rid: string) => e.find((r) => r.id === rid)?.outcome;
  const dechallenge = (x: Icsr['g'][number]) => {
    if (x.actionTaken !== '1') return w.na;
    const outcomes = x.reactionAssessments.map((a) => outcomeOf(a.reactionId));
    if (outcomes.some((o) => o === '1' || o === '2' || o === '4')) return w.yes;
    if (outcomes.some((o) => o === '3' || o === '5')) return w.no;
    return w.unknown;
  };
  const rechallenge = (x: Icsr['g'][number]) => {
    const r = x.reactionAssessments.find((a) => a.recurrence)?.recurrence;
    return r === '1' ? w.yes : r === '2' ? w.no : r === '3' ? w.unknown : w.na;
  };
  const primary = c.primarySources.find((p) => p.primaryForRegulatory);
  const qual =
    primary && !isNullFlavored(primary.qualification) ? primary.qualification : undefined;
  const sources = [
    c.reportType === '2' ? w.study : '',
    c.literature.length ? w.literature : '',
    qual && ['1', '2', '3'].includes(qual) ? w.hcp : qual ? w.consumer : '',
  ];
  const s = c.sender;
  const values: Record<CiomsFieldId, string> = {
    '1': txt(d.name),
    '1a': e[0]?.country ?? primary?.country ?? '',
    '2': date(d.birthDate),
    '2a': qty(d.ageAtOnset),
    '3': isNullFlavored(d.sex)
      ? txt(d.sex)
      : d.sex === '1'
        ? w.male
        : d.sex === '2'
          ? w.female
          : '',
    '4-6': formatDate(onset),
    '7+13': [
      ...e.map((r) => `${r.primarySourceReaction} (MedDRA ${r.term.version} LLT ${r.term.code})`),
      h.narrative,
      ...f.map((t) =>
        [
          t.name,
          t.resultValue !== undefined
            ? `${t.resultValue}${t.resultUnit ? ` ${t.resultUnit}` : ''}`
            : t.resultText,
          t.date && !isNullFlavored(t.date) ? `(${formatDate(t.date)})` : '',
        ]
          .filter(Boolean)
          .join(' '),
      ),
    ].join('\n'),
    '8-12': '',
    '14': list(
      suspects.map((x) => [x.nameAsReported, ...x.substances.map((sub) => sub.name)].join(' — ')),
    ),
    '15': list(suspects.flatMap((x) => x.dosages.map((ds) => ds.dosageText ?? qty(ds.dose)))),
    '16': list(suspects.flatMap((x) => x.dosages.map((ds) => ds.routeText ?? ''))),
    '17': list(
      suspects.flatMap((x) =>
        x.indications.map((i) => i.text ?? (i.term ? `MedDRA ${i.term.code}` : '')),
      ),
    ),
    '18': list(
      suspects.flatMap((x) =>
        x.dosages
          .filter((ds) => ds.startDate !== undefined || ds.endDate !== undefined)
          .map((ds) => `${date(ds.startDate)} / ${date(ds.endDate)}`),
      ),
    ),
    '19': list(suspects.flatMap((x) => x.dosages.map((ds) => qty(ds.duration)))),
    '20': list(suspects.map(dechallenge)),
    '21': list(suspects.map(rechallenge)),
    '22': list(
      concomitants.map((x) =>
        [
          x.nameAsReported,
          ...x.dosages.map((ds) =>
            [date(ds.startDate), date(ds.endDate)].filter(Boolean).join(' / '),
          ),
        ]
          .filter(Boolean)
          .join(' '),
      ),
    ),
    '23': [
      ...d.medicalHistory.map(
        (m) => `MedDRA ${m.term.code}${m.comments ? ` (${m.comments})` : ''}`,
      ),
      d.medicalHistoryText ?? '',
      d.lastMenstrualDate ? `LMP ${formatDate(d.lastMenstrualDate)}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
    '24a': [
      s.organisation,
      s.department,
      s.street,
      [s.postcode, s.city, s.state].filter(Boolean).join(' '),
      s.country,
    ]
      .filter(Boolean)
      .join(', '),
    '24b': c.safetyReportId,
    '24c': formatDate(c.latestReceiptDate),
    '24d': list(sources),
    '25': formatDate(c.transmissionDate),
    '25a': c.initialReceiptDate === c.latestReceiptDate ? w.initial : w.followup,
  };
  const checkboxKeys: CiomsCheckbox['key'][] = [
    'died',
    'hospitalisation',
    'disabling',
    'lifeThreatening',
    'congenitalAnomaly',
    'otherMedicallyImportant',
  ];
  return {
    lang,
    safetyReportId: c.safetyReportId,
    fields: CIOMS_FIELD_IDS.map((id) => ({
      id,
      label: CIOMS_TEMPLATES[lang][id],
      value: values[id],
      ...(id === '8-12'
        ? { checkboxes: checkboxKeys.map((key) => ({ key, label: w[key], checked: sv(key) })) }
        : {}),
    })),
  };
}

/** Rendu texte (aperçu, tests) ; le rendu officiel PDF/A et DOCX relève de M0 documents. */
export function renderCiomsText(form: CiomsForm): string {
  return form.fields
    .map((f) => {
      const boxes = f.checkboxes
        ?.map((b) => `[${b.checked ? 'X' : ' '}] ${b.label}`)
        .join('\n    ');
      return `${f.id}. ${f.label}\n    ${boxes ?? f.value.replace(/\n/g, '\n    ')}`;
    })
    .join('\n');
}
