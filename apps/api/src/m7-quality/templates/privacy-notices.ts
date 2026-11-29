/**
 * Gabarits des avis d'incident de confidentialité (M7-08, §10.1 ; Règlement sur les incidents de
 * confidentialité, A-2.1, r. 3.1) : avis à la Commission d'accès à l'information (art. 3,
 * 11 éléments) et avis aux personnes concernées (art. 5, 6 éléments), FR et EN.
 *
 * Les éléments que BioVigil ne connaît pas (nom et NEQ de l'organisation, personne-ressource,
 * mesures suggérées aux personnes) restent « à compléter » par le responsable : aucune valeur
 * n'est inventée. Le projet est ensuite rédigé et signé dans M0 `documents`, puis transmis à la
 * CAI par M6 (`authority = CAI`, DC-M7-05).
 *
 * @packageDocumentation
 */

/** Élément d'un avis. */
export interface NoticeElement {
  /** Numéro de l'élément dans l'article du règlement. */
  n: number;
  key: string;
  label: string;
  value: string | null;
}

/** Projet d'avis. */
export interface NoticeDraft {
  recipient: 'cai' | 'person';
  legalBasis: string;
  language: 'fr' | 'en';
  elements: NoticeElement[];
  /** Éléments à compléter par le responsable avant la signature. */
  toComplete: string[];
}

/** Champs utilisés (incident déchiffré). */
interface IncidentFacts {
  occurredFrom: Date | null;
  occurredTo: Date | null;
  awareAt: Date;
  affectedCount: number | null;
  affectedCountApprox: boolean;
}

interface Plain {
  infoDescription: string;
  circumstances: string;
  riskAssessment: string;
  measures: string;
}

const L = {
  fr: {
    org: 'Nom et NEQ de l’organisation',
    contact: 'Personne-ressource (nom, fonction, coordonnées)',
    info: 'Description des renseignements personnels visés',
    circ: 'Brève description des circonstances de l’incident',
    period: 'Date ou période de l’incident',
    aware: 'Date ou période de la prise de connaissance',
    count: 'Nombre de personnes concernées (dont au Québec)',
    risk: 'Éléments ayant mené à conclure à un risque de préjudice sérieux',
    measuresPersons: 'Mesures prises ou envisagées pour aviser les personnes',
    measures: 'Mesures prises ou envisagées pour diminuer les risques de préjudice',
    personsNotice: 'Avis aux personnes : fait ou prévu (et date)',
    suggested: 'Mesures suggérées aux personnes pour diminuer le préjudice',
    approx: ' (approximatif)',
    unknown: 'inconnue',
  },
  en: {
    org: 'Organization name and enterprise number (NEQ)',
    contact: 'Contact person (name, title, contact information)',
    info: 'Description of the personal information involved',
    circ: 'Brief description of the circumstances of the incident',
    period: 'Date or period of the incident',
    aware: 'Date or period when the organization became aware',
    count: 'Number of persons concerned (including in Québec)',
    risk: 'Elements that led to conclude a risk of serious injury',
    measuresPersons: 'Measures taken or planned to notify the persons',
    measures: 'Measures taken or planned to reduce the risk of injury',
    personsNotice: 'Notice to persons: given or planned (and date)',
    suggested: 'Measures suggested to the persons to reduce the injury',
    approx: ' (approximate)',
    unknown: 'unknown',
  },
} as const;

function period(f: IncidentFacts, lang: 'fr' | 'en'): string {
  const d = (x: Date | null) => (x ? x.toISOString() : L[lang].unknown);
  return `${d(f.occurredFrom)} – ${d(f.occurredTo)}`;
}

function finish(
  recipient: 'cai' | 'person',
  legalBasis: string,
  language: 'fr' | 'en',
  elements: NoticeElement[],
): NoticeDraft {
  return {
    recipient,
    legalBasis,
    language,
    elements,
    toComplete: elements.filter((e) => e.value === null).map((e) => e.key),
  };
}

/** Avis à la CAI (art. 3 du règlement, 11 éléments). */
export function caiNoticeDraft(f: IncidentFacts, p: Plain, lang: 'fr' | 'en' = 'fr'): NoticeDraft {
  const t = L[lang];
  const count =
    f.affectedCount === null ? null : `${f.affectedCount}${f.affectedCountApprox ? t.approx : ''}`;
  return finish('cai', 'Règlement A-2.1, r. 3.1, art. 3', lang, [
    { n: 1, key: 'organization', label: t.org, value: null },
    { n: 2, key: 'contact', label: t.contact, value: null },
    { n: 3, key: 'infoDescription', label: t.info, value: p.infoDescription },
    { n: 4, key: 'circumstances', label: t.circ, value: p.circumstances },
    { n: 5, key: 'occurredPeriod', label: t.period, value: period(f, lang) },
    { n: 6, key: 'awareAt', label: t.aware, value: f.awareAt.toISOString() },
    { n: 7, key: 'affectedCount', label: t.count, value: count },
    { n: 8, key: 'riskAssessment', label: t.risk, value: p.riskAssessment || null },
    { n: 9, key: 'personsNoticeMeasures', label: t.measuresPersons, value: null },
    { n: 10, key: 'measures', label: t.measures, value: p.measures || null },
    { n: 11, key: 'personsNotice', label: t.personsNotice, value: null },
  ]);
}

/** Avis aux personnes concernées (art. 5 du règlement, 6 éléments). */
export function personsNoticeDraft(
  f: IncidentFacts,
  p: Plain,
  lang: 'fr' | 'en' = 'fr',
): NoticeDraft {
  const t = L[lang];
  return finish('person', 'Règlement A-2.1, r. 3.1, art. 5', lang, [
    { n: 1, key: 'infoDescription', label: t.info, value: p.infoDescription },
    { n: 2, key: 'circumstances', label: t.circ, value: p.circumstances },
    { n: 3, key: 'occurredPeriod', label: t.period, value: period(f, lang) },
    { n: 4, key: 'measures', label: t.measures, value: p.measures || null },
    { n: 5, key: 'suggestedMeasures', label: t.suggested, value: null },
    { n: 6, key: 'contact', label: t.contact, value: null },
  ]);
}
