/**
 * Règles métier appliquées au modèle canonique avant toute émission.
 *
 * Identifiants `BV-*` : règles BioVigil. Chacune cite sa base (REQ de la spec M1, ou cohérence
 * interne du modèle). Ce ne sont PAS les identifiants des règles de l'IG ICH (non disponibles
 * lors de la construction) : quand le package ICH sera intégré, la correspondance avec les
 * règles officielles (« conformance », « required if ») sera ajoutée ici.
 */
import type { ZodError } from 'zod';
import { defaultCodeLists, type CodeListRegistry } from '../../codelists/index.js';
import {
  BatchSchema,
  IcsrSchema,
  SERIOUSNESS_KEYS,
  isNullFlavored,
  type Batch,
  type Icsr,
  type MeddraTerm,
  type NullFlavored,
} from '../../model/index.js';
import { report, type ValidationIssue, type ValidationReport } from '../report.js';

export interface RuleOptions {
  codeLists?: CodeListRegistry;
  /** Version MedDRA active (REQ-M1-020 : version courante exclusivement). */
  meddraVersion?: string;
  /** Nombre maximal d'ICSR par lot (§10.1 : 1 par défaut). */
  maxMessagesPerBatch?: number;
}

export interface RuleDefinition {
  id: string;
  element: string;
  basis: string;
  description: string;
}

/** Catalogue des règles (alimente la matrice de traçabilité). */
export const RULES: readonly RuleDefinition[] = [
  {
    id: 'BV-SCHEMA',
    element: '*',
    basis: 'modèle canonique',
    description: 'structure et types du modèle canonique',
  },
  {
    id: 'BV-N-001',
    element: 'N.1',
    basis: '§10.1 (1 ICSR par lot par défaut)',
    description: 'nombre de messages par lot',
  },
  {
    id: 'BV-C-001',
    element: 'C.1.1',
    basis: 'REQ-M1-037',
    description: 'pays-entreprise-numéro, sans tiret dans le segment entreprise',
  },
  {
    id: 'BV-C-002',
    element: 'C.1.1',
    basis: '§10.1',
    description: 'le pays de C.1.1 est celui de la source primaire',
  },
  {
    id: 'BV-C-003',
    element: 'C.2.r.5',
    basis: 'REQ-M1-037',
    description: 'exactement une source primaire pour la réglementation',
  },
  {
    id: 'BV-C-004',
    element: 'C.1.11.2',
    basis: 'REQ-M1-040',
    description: 'motif requis si C.1.11.1 est renseigné',
  },
  {
    id: 'BV-C-005',
    element: 'C.1.9.1.r',
    basis: 'cohérence',
    description: 'identifiants requis si C.1.9.1 est vrai, et inversement',
  },
  {
    id: 'BV-C-006',
    element: 'C.1.6.1.r',
    basis: 'cohérence',
    description: 'documents listés si C.1.6.1 est vrai',
  },
  {
    id: 'BV-C-007',
    element: 'C.5',
    basis: 'REQ-M1-008 ; Q-14',
    description: 'étude requise si C.1.3 = 2 (rapport d’étude)',
  },
  {
    id: 'BV-C-008',
    element: 'C.1.5',
    basis: 'cohérence',
    description: 'C.1.5 n’est pas antérieure à C.1.4',
  },
  {
    id: 'BV-C-009',
    element: 'C.1.8.1/C.1.8.2',
    basis: 'REQ-M1-037',
    description: 'jamais modifiés entre deux versions (retransmission)',
  },
  {
    id: 'BV-D-001',
    element: 'D',
    basis: 'REQ-M1-006',
    description: 'patient identifiable par un champ structuré',
  },
  {
    id: 'BV-D-002',
    element: 'D.9',
    basis: 'cohérence',
    description: 'issue fatale sans section décès',
  },
  { id: 'BV-D-003', element: 'D.2.2b', basis: '§10.1 (UCUM)', description: 'unité d’âge reconnue' },
  {
    id: 'BV-E-001',
    element: 'E.i',
    basis: 'cohérence',
    description: 'identifiants de réaction uniques',
  },
  {
    id: 'BV-E-002',
    element: 'E.i.4/E.i.5',
    basis: 'cohérence',
    description: 'fin non antérieure au début',
  },
  {
    id: 'BV-E-003',
    element: 'E.i.3.1',
    basis: 'cohérence (codes non vérifiés)',
    description: 'terme mis en évidence cohérent avec la gravité',
  },
  {
    id: 'BV-G-001',
    element: 'G.k.1',
    basis: 'REQ-M1-006',
    description: 'au moins un produit suspect ou en interaction',
  },
  {
    id: 'BV-G-002',
    element: 'G.k.9.i.1',
    basis: 'cohérence',
    description: 'référence à une réaction existante ; produits uniques',
  },
  {
    id: 'BV-G-003',
    element: 'G.k.9.i.2.r',
    basis: 'REQ-M1-008',
    description: 'causalité évaluée pour un cas sollicité',
  },
  {
    id: 'BV-H-001',
    element: 'H.1',
    basis: 'REQ-M1-037',
    description: 'récit obligatoire et non vide',
  },
  {
    id: 'BV-H-002',
    element: 'H.1',
    basis: '§10.1 (aucun nom ni coordonnée)',
    description: 'récit sans nom ni coordonnée',
  },
  {
    id: 'BV-CL-001',
    element: '*',
    basis: 'REQ-M1-037 (Appendix I(F))',
    description: 'code présent dans la liste de codes',
  },
  {
    id: 'BV-MEDDRA-001',
    element: '*',
    basis: 'REQ-M1-020',
    description: 'version MedDRA active seulement',
  },
];

const AGE_UNITS = new Set(['10.a', 'a', 'mo', 'wk', 'd', 'h']);

export function zodIssues(err: ZodError, prefix = ''): ValidationIssue[] {
  return err.issues.map((i) => ({
    ruleId: 'BV-SCHEMA',
    path:
      prefix +
      i.path
        .map((p) => (typeof p === 'number' ? `[${p}]` : `.${String(p)}`))
        .join('')
        .replace(/^\./, ''),
    severity: 'error',
    // Messages Zod génériques : ils ne reprennent pas la valeur reçue.
    message: i.message,
  }));
}

const present = (v: unknown) => v !== undefined && v !== null && v !== '';
const value = <T>(v: T | NullFlavored | undefined): T | undefined =>
  v === undefined || isNullFlavored(v) ? undefined : v;

/** Recherche `word` comme mot entier (lettres Unicode), sans interprétation regex. */
function containsWord(haystack: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'u').test(haystack);
}

/** Compare deux TS HL7 sur leur précision commune ; `undefined` si non comparable. */
function compareTs(a: string | undefined, b: string | undefined): number | undefined {
  if (!a || !b) return undefined;
  const n = Math.min(a.replace(/[+-]\d{4}$/, '').length, b.replace(/[+-]\d{4}$/, '').length, 8);
  return a.slice(0, n).localeCompare(b.slice(0, n));
}

export function checkIcsr(icsr: Icsr, opts: RuleOptions = {}): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  const add = (
    ruleId: string,
    path: string,
    message: string,
    severity: ValidationIssue['severity'] = 'error',
  ) => out.push({ ruleId, path, severity, message });
  const cl = opts.codeLists ?? defaultCodeLists;
  const { c, d, e, g, h } = icsr;

  // C.1.1
  const [country, company] = c.safetyReportId.split('-');
  if (!country || !/^[A-Z]{2}$/.test(country) || !company || /-/.test(company)) {
    add('BV-C-001', 'C.1.1', 'format pays-entreprise-numéro invalide');
  }
  const primary = c.primarySources.filter((p) => p.primaryForRegulatory);
  if (primary.length !== 1) {
    add(
      'BV-C-003',
      'C.2.r.5',
      `C.2.r.5 doit apparaître exactement une fois (trouvé : ${primary.length})`,
    );
  } else if (primary[0]?.country && primary[0].country !== country) {
    add('BV-C-002', 'C.1.1', 'le pays de C.1.1 diffère de celui de la source primaire', 'warning');
  }
  if (c.nullificationAmendment && !c.nullificationReason) {
    add('BV-C-004', 'C.1.11.2', 'motif requis pour une annulation ou un amendement');
  }
  if (c.nullificationReason && !c.nullificationAmendment) {
    add('BV-C-004', 'C.1.11.1', 'motif fourni sans C.1.11.1');
  }
  if (c.otherCaseIdentifiers === true && c.otherIdentifiers.length === 0) {
    add('BV-C-005', 'C.1.9.1.r', 'identifiants requis lorsque C.1.9.1 est vrai');
  }
  if (c.otherIdentifiers.length > 0 && c.otherCaseIdentifiers !== true) {
    add('BV-C-005', 'C.1.9.1', 'C.1.9.1 doit être vrai lorsque des identifiants sont fournis');
  }
  if (c.additionalDocumentsAvailable && c.documents.length === 0) {
    add('BV-C-006', 'C.1.6.1.r', 'documents à lister lorsque C.1.6.1 est vrai', 'warning');
  }
  if (c.reportType === '2' && !c.study) {
    add('BV-C-007', 'C.5', 'renseignements sur l’étude requis pour un rapport d’étude (C.1.3 = 2)');
  }
  const cmp = compareTs(c.initialReceiptDate, c.latestReceiptDate);
  if (cmp !== undefined && cmp > 0) add('BV-C-008', 'C.1.5', 'C.1.5 est antérieure à C.1.4');

  // D
  const identifiable =
    present(d.name) ||
    present(d.birthDate) ||
    present(d.ageAtOnset) ||
    present(d.ageGroup) ||
    present(d.sex);
  if (!identifiable)
    add('BV-D-001', 'D', 'aucun descripteur structuré du patient (âge, sexe, initiales…)');
  if (e.some((r) => r.outcome === '5') && !d.death) {
    add('BV-D-002', 'D.9', 'issue fatale (E.i.7 = 5) sans section décès', 'warning');
  }
  if (d.ageAtOnset && !AGE_UNITS.has(d.ageAtOnset.unit)) {
    add('BV-D-003', 'D.2.2b', 'unité d’âge non reconnue');
  }

  // E
  const reactionIds = new Set<string>();
  e.forEach((r, i) => {
    if (reactionIds.has(r.id)) add('BV-E-001', `E.i[${i}]`, 'identifiant de réaction en double');
    reactionIds.add(r.id);
    const ce = compareTs(value(r.startDate), value(r.endDate));
    if (ce !== undefined && ce > 0) add('BV-E-002', `E.i[${i}].5`, 'fin antérieure au début');
    const serious = SERIOUSNESS_KEYS.some((k) => r.seriousness[k] === true);
    if (
      r.termHighlighted &&
      ((serious && ['1', '2'].includes(r.termHighlighted)) ||
        (!serious && ['3', '4'].includes(r.termHighlighted)))
    ) {
      add(
        'BV-E-003',
        `E.i[${i}].3.1`,
        'E.i.3.1 incohérent avec les critères de gravité',
        'warning',
      );
    }
  });

  // G
  if (!g.some((x) => x.role === '1' || x.role === '3')) {
    add('BV-G-001', 'G.k.1', 'aucun produit suspect ou en interaction');
  }
  const drugIds = new Set<string>();
  g.forEach((x, k) => {
    if (drugIds.has(x.id)) add('BV-G-002', `G.k[${k}]`, 'identifiant de produit en double');
    drugIds.add(x.id);
    x.reactionAssessments.forEach((a, j) => {
      if (!reactionIds.has(a.reactionId)) {
        add('BV-G-002', `G.k[${k}].9.i[${j}].1`, 'référence à une réaction inexistante');
      }
    });
    if (
      c.reportType === '2' &&
      (x.role === '1' || x.role === '3') &&
      !x.reactionAssessments.some((a) => a.causality.length > 0)
    ) {
      add(
        'BV-G-003',
        `G.k[${k}].9.i.2.r`,
        'causalité à évaluer avant la soumission d’un cas sollicité',
      );
    }
  });

  // H
  if (h.narrative.trim() === '') add('BV-H-001', 'H.1', 'récit H.1 vide');
  const narrative = h.narrative.toLowerCase();
  const identifying = [
    ...c.primarySources.flatMap((p) => [
      value(p.givenName),
      value(p.familyName),
      value(p.telephone),
      value(p.street),
    ]),
    value(d.name),
  ].filter((s): s is string => typeof s === 'string' && s.length >= 3);
  if (
    identifying.some((s) => containsWord(narrative, s.toLowerCase())) ||
    /[\w.+-]+@[\w-]+\.[\w.]+/.test(h.narrative) ||
    /\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/.test(h.narrative)
  ) {
    add('BV-H-002', 'H.1', 'le récit contient un nom ou une coordonnée');
  }

  // Listes de codes
  const coded: [string, string, string | undefined][] = [
    ['reportType', 'C.1.3', c.reportType],
    ['firstSender', 'C.1.8.2', c.firstSender],
    ['nullificationAmendment', 'C.1.11.1', c.nullificationAmendment],
    ['senderType', 'C.3.1', c.sender.type],
    ['studyType', 'C.5.4', c.study?.studyType],
    ['sex', 'D.5', value(d.sex)],
    ['sex', 'D.10.6', value(d.parent?.sex)],
    ['ageGroup', 'D.2.3', d.ageGroup],
    ...c.primarySources.map((p, i): [string, string, string | undefined] => [
      'qualification',
      `C.2.r[${i}].4`,
      value(p.qualification),
    ]),
    ...e.flatMap((r, i): [string, string, string | undefined][] => [
      ['termHighlighted', `E.i[${i}].3.1`, r.termHighlighted],
      ['outcome', `E.i[${i}].7`, r.outcome],
    ]),
    ...icsr.f.map((t, i): [string, string, string | undefined] => [
      'testResult',
      `F.r[${i}].3.1`,
      t.resultCode,
    ]),
    ...g.flatMap((x, k): [string, string, string | undefined][] => [
      ['drugRole', `G.k[${k}].1`, x.role],
      ['actionTaken', `G.k[${k}].8`, x.actionTaken],
      ...x.reactionAssessments.map((a, j): [string, string, string | undefined] => [
        'recurrence',
        `G.k[${k}].9.i[${j}].4`,
        a.recurrence,
      ]),
      ...x.additionalInfoCodes.map((code, j): [string, string, string | undefined] => [
        'additionalInfo',
        `G.k[${k}].10.r[${j}]`,
        code,
      ]),
    ]),
  ];
  for (const [list, path, code] of coded) {
    if (code !== undefined && !cl.has(list, code))
      add('BV-CL-001', path, `code absent de la liste ${list}`);
  }

  // MedDRA
  if (opts.meddraVersion) {
    const terms: [string, MeddraTerm | undefined][] = [
      ...e.map((r, i): [string, MeddraTerm] => [`E.i[${i}].2.1`, r.term]),
      ...d.medicalHistory.map((m, i): [string, MeddraTerm] => [`D.7.1.r[${i}]`, m.term]),
      ...icsr.f.map((t, i): [string, MeddraTerm | undefined] => [`F.r[${i}].2.2`, t.term]),
      ...g.flatMap((x, k) =>
        x.indications.map((ind, j): [string, MeddraTerm | undefined] => [
          `G.k[${k}].7.r[${j}]`,
          ind.term,
        ]),
      ),
      ...h.senderDiagnoses.map((t, i): [string, MeddraTerm] => [`H.3.r[${i}]`, t]),
    ];
    for (const [path, t] of terms) {
      if (t && t.version !== opts.meddraVersion)
        add('BV-MEDDRA-001', path, 'version MedDRA non active');
    }
  }
  return out;
}

export function checkBatch(batch: Batch, opts: RuleOptions = {}): ValidationIssue[] {
  const max = opts.maxMessagesPerBatch ?? 1;
  const out: ValidationIssue[] = [];
  if (batch.messages.length > max) {
    out.push({
      ruleId: 'BV-N-001',
      path: 'N.1',
      severity: 'warning',
      message: `plus de ${max} ICSR dans le lot`,
    });
  }
  batch.messages.forEach((m, i) => {
    for (const issue of checkIcsr(m.icsr, opts))
      out.push({ ...issue, path: `N.2.r[${i}] ${issue.path}` });
  });
  return out;
}

/** Valide une entrée brute (modèle + règles). */
export function validateIcsr(input: unknown, opts: RuleOptions = {}): ValidationReport {
  const parsed = IcsrSchema.safeParse(input);
  if (!parsed.success) return report(zodIssues(parsed.error));
  return report(checkIcsr(parsed.data, opts));
}

export function validateBatch(input: unknown, opts: RuleOptions = {}): ValidationReport {
  const parsed = BatchSchema.safeParse(input);
  if (!parsed.success) return report(zodIssues(parsed.error));
  return report(checkBatch(parsed.data, opts));
}

/** BV-C-009 : un retransmetteur ne modifie jamais C.1.8.1 ni C.1.8.2 (REQ-M1-037). */
export function checkRetransmission(previous: Icsr, next: Icsr): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  if (previous.c.worldwideUniqueId !== next.c.worldwideUniqueId) {
    out.push({
      ruleId: 'BV-C-009',
      path: 'C.1.8.1',
      severity: 'error',
      message: 'C.1.8.1 modifié',
    });
  }
  if (previous.c.firstSender !== next.c.firstSender) {
    out.push({
      ruleId: 'BV-C-009',
      path: 'C.1.8.2',
      severity: 'error',
      message: 'C.1.8.2 modifié',
    });
  }
  return out;
}
