/**
 * Gabarit versionné du récit (lot M1-24 ; QO-08 : H.1 en anglais et H.5.r en français). Phrases à
 * substitutions `{{nom}}`, rendues depuis les champs structurés **sans PII** (qualification et
 * pays du déclarant, âge et sexe du patient, produits, termes MedDRA codés, gravité, évolution,
 * causalité). Le texte produit est un brouillon : le spécialiste PV le relit et le complète dans
 * l'éditeur (TipTap, M0 documents).
 *
 * Les gabarits lisibles `docs/templates/m1/narrative.{en,fr}.md` reprennent ces phrases (un test
 * vérifie qu'ils restent alignés).
 *
 * @packageDocumentation
 */

/** Version du gabarit (tracée dans l'audit et dans le brouillon). */
export const NARRATIVE_TEMPLATE_VERSION = 'm1-narrative@1.0.0';

/** Langue d'un récit : H.1 (anglais) ou H.5.r (français, `fre`). */
export type NarrativeLanguage = 'en' | 'fr';

/** Phrases du gabarit. */
export interface NarrativeTemplate {
  intro: string;
  patient: string;
  product: string;
  reaction: string;
  causality: string;
  closing: string;
  labels: {
    source: Record<'unsolicited' | 'solicited', string>;
    qualification: Record<
      'physician' | 'pharmacist' | 'other_hcp' | 'lawyer' | 'consumer' | 'unknown',
      string
    >;
    sex: Record<'male' | 'female' | 'unknown' | 'masked', string>;
    ageUnit: Record<'year' | 'month' | 'week' | 'day' | 'hour' | 'decade', string>;
    outcome: Record<
      | 'recovered'
      | 'recovering'
      | 'not_recovered'
      | 'recovered_with_sequelae'
      | 'fatal'
      | 'unknown',
      string
    >;
    seriousness: Record<
      | 'seriousDeath'
      | 'seriousLifeThreat'
      | 'seriousHospital'
      | 'seriousDisability'
      | 'seriousCongenital'
      | 'seriousOtherMedical',
      string
    >;
    nonSerious: string;
    unknown: string;
    unknownCountry: string;
    patientUnknownAge: string;
    dose: string;
    route: string;
    indication: string;
  };
}

/** Gabarit anglais (H.1). */
export const NARRATIVE_TEMPLATE_EN: NarrativeTemplate = {
  intro:
    'This {{source}} case was reported by a {{qualification}} in {{country}}. Biomed first became aware of the case on {{receiptDate}}.',
  patient: 'Patient: sex {{sex}}, age {{age}}.',
  product: 'Suspect product {{seq}}: {{product}}{{dose}}{{route}}{{indication}}.',
  reaction:
    'Event {{seq}}: {{term}} (MedDRA {{version}}, LLT {{llt}}), onset {{start}}; {{seriousness}}; outcome: {{outcome}}.',
  causality:
    'Causality assessment ({{method}}, {{assessor}}) for product {{product}} and event {{event}}: {{result}}.',
  closing:
    'Draft narrative generated from structured data (template {{templateVersion}}); to be reviewed and completed by the pharmacovigilance specialist.',
  labels: {
    source: { unsolicited: 'spontaneous', solicited: 'solicited' },
    qualification: {
      physician: 'physician',
      pharmacist: 'pharmacist',
      other_hcp: 'health professional',
      lawyer: 'lawyer',
      consumer: 'consumer',
      unknown: 'reporter of unknown qualification',
    },
    sex: { male: 'male', female: 'female', unknown: 'unknown', masked: 'masked' },
    ageUnit: {
      year: 'years',
      month: 'months',
      week: 'weeks',
      day: 'days',
      hour: 'hours',
      decade: 'decades',
    },
    outcome: {
      recovered: 'recovered',
      recovering: 'recovering',
      not_recovered: 'not recovered',
      recovered_with_sequelae: 'recovered with sequelae',
      fatal: 'fatal',
      unknown: 'unknown',
    },
    seriousness: {
      seriousDeath: 'resulted in death',
      seriousLifeThreat: 'life-threatening',
      seriousHospital: 'caused or prolonged hospitalisation',
      seriousDisability: 'resulted in disability or incapacity',
      seriousCongenital: 'congenital anomaly',
      seriousOtherMedical: 'other medically important condition',
    },
    nonSerious: 'non-serious',
    unknown: 'unknown',
    unknownCountry: 'an unknown country',
    patientUnknownAge: 'unknown',
    dose: ', dose {{dose}}',
    route: ', route {{route}}',
    indication: ', indication {{indication}}',
  },
};

/** Gabarit français (H.5.r, langue `fre`). */
export const NARRATIVE_TEMPLATE_FR: NarrativeTemplate = {
  intro:
    'Ce cas {{source}} a été déclaré par un {{qualification}} au pays {{country}}. Biomed en a pris connaissance pour la première fois le {{receiptDate}}.',
  patient: 'Patient : sexe {{sex}}, âge {{age}}.',
  product: 'Produit suspect {{seq}} : {{product}}{{dose}}{{route}}{{indication}}.',
  reaction:
    'Effet {{seq}} : {{term}} (MedDRA {{version}}, LLT {{llt}}), début {{start}} ; {{seriousness}} ; évolution : {{outcome}}.',
  causality:
    'Évaluation de la causalité ({{method}}, {{assessor}}) pour le produit {{product}} et l’effet {{event}} : {{result}}.',
  closing:
    'Brouillon de récit généré à partir des données structurées (gabarit {{templateVersion}}) ; à relire et à compléter par le spécialiste en pharmacovigilance.',
  labels: {
    source: { unsolicited: 'spontané', solicited: 'sollicité' },
    qualification: {
      physician: 'médecin',
      pharmacist: 'pharmacien',
      other_hcp: 'professionnel de la santé',
      lawyer: 'avocat',
      consumer: 'consommateur',
      unknown: 'déclarant de qualification inconnue',
    },
    sex: { male: 'masculin', female: 'féminin', unknown: 'inconnu', masked: 'masqué' },
    ageUnit: {
      year: 'ans',
      month: 'mois',
      week: 'semaines',
      day: 'jours',
      hour: 'heures',
      decade: 'décennies',
    },
    outcome: {
      recovered: 'rétabli',
      recovering: 'en voie de rétablissement',
      not_recovered: 'non rétabli',
      recovered_with_sequelae: 'rétabli avec séquelles',
      fatal: 'décès',
      unknown: 'inconnue',
    },
    seriousness: {
      seriousDeath: 'a entraîné le décès',
      seriousLifeThreat: 'a mis la vie en danger',
      seriousHospital: 'a entraîné ou prolongé une hospitalisation',
      seriousDisability: 'a entraîné une invalidité ou une incapacité',
      seriousCongenital: 'malformation congénitale',
      seriousOtherMedical: 'autre condition médicalement importante',
    },
    nonSerious: 'non grave',
    unknown: 'inconnu',
    unknownCountry: 'inconnu',
    patientUnknownAge: 'inconnu',
    dose: ', dose {{dose}}',
    route: ', voie {{route}}',
    indication: ', indication {{indication}}',
  },
};

/** Gabarit d'une langue. */
export const narrativeTemplate = (lang: NarrativeLanguage): NarrativeTemplate =>
  lang === 'fr' ? NARRATIVE_TEMPLATE_FR : NARRATIVE_TEMPLATE_EN;

/** Remplace les `{{nom}}` d'une phrase ; une valeur absente devient chaîne vide. */
export function fill(phrase: string, values: Record<string, string | number | undefined>): string {
  return phrase.replace(/\{\{(\w+)\}\}/g, (_m, k: string) => String(values[k] ?? ''));
}
