/**
 * Listes de codes intégrées, en attendant le chargement de l'Appendix I(F) du package ICH.
 *
 * Provenance de chaque liste (`source`) :
 * - `spec-M1` : valeurs données par la spécification BioVigil M1 (§2 REQ-M1-024, §10.1), elle-même
 *   tirée de l'IG E2B(R3) v5.03 ;
 * - `unverified` : valeurs connues de l'agent mais NON vérifiées contre l'Appendix I(F) (le site de
 *   l'ICH n'était pas joignable lors de la construction). Elles doivent être confrontées au package
 *   v1.11 (`loadCodeListsCsv`) avant toute mise en production (REQ-M1-038).
 *
 * Aucune liste n'est présentée comme officielle tant que `verified` vaut `false`.
 */
export interface CodeListEntry {
  code: string;
  label: string;
}

export interface CodeList {
  id: string;
  element: string;
  source: 'spec-M1' | 'unverified' | 'ich-package';
  verified: boolean;
  entries: CodeListEntry[];
}

const list = (
  id: string,
  element: string,
  source: CodeList['source'],
  entries: [string, string][],
): CodeList => ({
  id,
  element,
  source,
  verified: false,
  entries: entries.map(([code, label]) => ({ code, label })),
});

export const BUILTIN_CODE_LISTS: readonly CodeList[] = [
  // Q-14 / QO-10 : la liste CL8 a été révisée dans le package v1.11 (C.1.3, C.5.4) — à confirmer.
  list('reportType', 'C.1.3', 'unverified', [
    ['1', 'Spontaneous report'],
    ['2', 'Report from study'],
    ['3', 'Other'],
    ['4', 'Not available to sender (unknown)'],
  ]),
  list('firstSender', 'C.1.8.2', 'unverified', [
    ['1', 'Regulator'],
    ['2', 'Other'],
  ]),
  list('nullificationAmendment', 'C.1.11.1', 'spec-M1', [
    ['1', 'Nullification'],
    ['2', 'Amendment'],
  ]),
  list('qualification', 'C.2.r.4', 'spec-M1', [
    ['1', 'Physician'],
    ['2', 'Pharmacist'],
    ['3', 'Other health professional'],
    ['4', 'Lawyer'],
    ['5', 'Consumer or other non health professional'],
  ]),
  list('senderType', 'C.3.1', 'unverified', [
    ['1', 'Pharmaceutical company'],
    ['2', 'Regulatory authority'],
    ['3', 'Health professional'],
    ['4', 'Regional pharmacovigilance centre'],
    ['5', 'WHO collaborating centre for international drug monitoring'],
    ['6', 'Other'],
    ['7', 'Patient / consumer'],
  ]),
  list('studyType', 'C.5.4', 'unverified', [
    ['1', 'Clinical trials'],
    ['2', 'Individual patient use'],
    ['3', 'Other studies'],
  ]),
  list('sex', 'D.5', 'spec-M1', [
    ['1', 'Male'],
    ['2', 'Female'],
  ]),
  list('ageGroup', 'D.2.3', 'unverified', [
    ['0', 'Foetus'],
    ['1', 'Neonate'],
    ['2', 'Infant'],
    ['3', 'Child'],
    ['4', 'Adolescent'],
    ['5', 'Adult'],
    ['6', 'Elderly'],
  ]),
  list('termHighlighted', 'E.i.3.1', 'unverified', [
    ['1', 'Yes, highlighted by the reporter, NOT serious'],
    ['2', 'No, not highlighted by the reporter, NOT serious'],
    ['3', 'Yes, highlighted by the reporter, SERIOUS'],
    ['4', 'No, not highlighted by the reporter, SERIOUS'],
  ]),
  list('outcome', 'E.i.7', 'spec-M1', [
    ['0', 'Unknown'],
    ['1', 'Recovered/resolved'],
    ['2', 'Recovering/resolving'],
    ['3', 'Not recovered/not resolved/ongoing'],
    ['4', 'Recovered/resolved with sequelae'],
    ['5', 'Fatal'],
  ]),
  list('testResult', 'F.r.3.1', 'unverified', [
    ['1', 'Positive'],
    ['2', 'Negative'],
    ['3', 'Borderline'],
    ['4', 'Inconclusive'],
  ]),
  list('drugRole', 'G.k.1', 'spec-M1', [
    ['1', 'Suspect'],
    ['2', 'Concomitant'],
    ['3', 'Interacting'],
    ['4', 'Drug not administered'],
  ]),
  list('actionTaken', 'G.k.8', 'spec-M1', [
    ['0', 'Unknown'],
    ['1', 'Drug withdrawn'],
    ['2', 'Dose reduced'],
    ['3', 'Dose increased'],
    ['4', 'Dose not changed'],
    ['9', 'Not applicable'],
  ]),
  list('recurrence', 'G.k.9.i.4', 'unverified', [
    ['1', 'Rechallenge was done, reaction recurred'],
    ['2', 'Rechallenge was done, reaction did not recur'],
    ['3', 'Rechallenge was done, outcome unknown'],
    ['4', 'No rechallenge was done / recurrence unknown'],
  ]),
  // REQ-M1-024 : seules les valeurs citées par la spec sont intégrées ; les autres codes de
  // l'Appendix I(F) seront ajoutés par le chargement du package.
  list('additionalInfo', 'G.k.10.r', 'spec-M1', [
    ['1', 'Counterfeit'],
    ['2', 'Overdose'],
    ['7', 'Medication error'],
    ['8', 'Misuse'],
    ['9', 'Abuse'],
    ['10', 'Occupational exposure'],
    ['11', 'Off label use'],
  ]),
];
