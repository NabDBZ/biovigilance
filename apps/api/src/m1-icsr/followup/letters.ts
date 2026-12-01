/**
 * Lettres de demande de renseignements complémentaires (FR/EN, lot M1-25, REQ-M1-014). Le gabarit
 * est choisi par `templateKey`, les questions par codes (aucun texte libre sur le patient, aucune
 * PII dans la lettre : le destinataire est joint par la coordonnée du déclarant, hors du texte).
 * Les mêmes gabarits sont documentés dans `docs/templates/m1/followup-letter.{fr,en}.md`.
 *
 * @packageDocumentation
 */
import { fail } from '../common/platform.js';

/** Langue d'une lettre. */
export type LetterLanguage = 'fr' | 'en';

/** Catalogue des questions de suivi (code → texte par langue). */
export const FOLLOW_UP_QUESTIONS: Readonly<Record<string, Record<LetterLanguage, string>>> = {
  outcome: {
    fr: "Quelle est l'évolution actuelle de l'effet indésirable (rétablissement, séquelles, décès) ?",
    en: 'What is the current outcome of the adverse event (recovered, sequelae, fatal)?',
  },
  dechallenge: {
    fr: "L'effet a-t-il évolué à l'arrêt du produit (retrait) ?",
    en: 'Did the event change when the product was stopped (dechallenge)?',
  },
  rechallenge: {
    fr: "Le produit a-t-il été repris, et l'effet est-il réapparu (réexposition) ?",
    en: 'Was the product restarted, and did the event recur (rechallenge)?',
  },
  dose_dates: {
    fr: 'Quelles sont la dose, la voie, les dates de début et de fin du produit ?',
    en: 'What are the dose, route, start and stop dates of the product?',
  },
  lot_number: {
    fr: 'Quel est le numéro de lot du produit ?',
    en: 'What is the lot number of the product?',
  },
  concomitant: {
    fr: 'Quels autres médicaments le patient prenait-il en même temps ?',
    en: 'Which other medicines was the patient taking at the same time?',
  },
  medical_history: {
    fr: 'Quels sont les antécédents médicaux pertinents du patient ?',
    en: "What is the patient's relevant medical history?",
  },
  tests: {
    fr: 'Quels examens ou résultats de laboratoire sont disponibles (avec dates) ?',
    en: 'Which tests or laboratory results are available (with dates)?',
  },
  hospital_records: {
    fr: "Pouvez-vous transmettre le dossier d'hospitalisation ou la lettre de sortie ?",
    en: 'Can you send the hospitalisation record or discharge summary?',
  },
  pregnancy_outcome: {
    fr: "Quelle a été l'issue de la grossesse (naissance, état de l'enfant) ?",
    en: 'What was the outcome of the pregnancy (birth, condition of the child)?',
  },
  causality: {
    fr: "Selon vous, quel lien existe-t-il entre le produit et l'effet indésirable ?",
    en: 'In your opinion, what is the relationship between the product and the adverse event?',
  },
};

/** Gabarits connus. */
export const FOLLOW_UP_TEMPLATES = ['standard', 'pregnancy', 'death'] as const;

const HEAD: Record<LetterLanguage, Record<string, string>> = {
  fr: {
    standard: 'Demande de renseignements complémentaires',
    pregnancy: "Suivi d'une exposition pendant la grossesse",
    death: "Demande de renseignements sur un effet indésirable d'issue fatale",
  },
  en: {
    standard: 'Request for additional information',
    pregnancy: 'Follow-up of an exposure during pregnancy',
    death: 'Request for information on an adverse event with a fatal outcome',
  },
};

/** Lettre rendue. */
export interface RenderedLetter {
  language: LetterLanguage;
  title: string;
  text: string;
}

/** Rend la lettre d'une demande de suivi (références métier seulement, aucune PII). */
export function renderFollowUpLetter(input: {
  language: LetterLanguage;
  templateKey: string;
  caseNumber: string;
  attemptNo: number;
  questionCodes: readonly string[];
}): RenderedLetter {
  const { language: l } = input;
  const head = HEAD[l][input.templateKey];
  if (!head) fail('VALIDATION', 'followup_template_unknown', { templateKey: input.templateKey });
  const qs = input.questionCodes.map((c) => {
    const q = FOLLOW_UP_QUESTIONS[c]?.[l];
    if (!q) fail('VALIDATION', 'followup_question_unknown', { code: c });
    return q;
  });
  const fr = l === 'fr';
  const text = [
    head,
    '',
    fr
      ? `Référence du dossier : ${input.caseNumber} (demande n° ${input.attemptNo})`
      : `File reference: ${input.caseNumber} (request no. ${input.attemptNo})`,
    '',
    fr
      ? "Madame, Monsieur, nous donnons suite à votre déclaration d'un effet indésirable lié à un produit de Biomed. Afin de compléter le dossier, nous vous serions reconnaissants de répondre aux questions suivantes :"
      : 'Dear Sir or Madam, we are following up on your report of an adverse event related to a Biomed product. To complete the file, we would be grateful if you could answer the following questions:',
    '',
    ...qs.map((q, i) => `${i + 1}. ${q}`),
    '',
    fr
      ? 'Vos réponses sont traitées de façon confidentielle, conformément à la Loi 25 et à la LPRPDE. Merci de votre collaboration.'
      : 'Your answers are handled confidentially in accordance with Quebec Law 25 and PIPEDA. Thank you for your cooperation.',
    '',
    fr ? 'Service de pharmacovigilance, Biomed' : 'Pharmacovigilance Department, Biomed',
  ].join('\n');
  return { language: l, title: `${head} — ${input.caseNumber}`, text };
}
