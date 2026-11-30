/**
 * Jeu fixe `fixture-kpi@1` de M8 (lot M8-03, REQ-M8-004) : faits **synthétiques** (aucune donnée
 * réelle, aucune PII) qui donnent exactement les valeurs attendues du catalogue
 * (`M8_METRIC_CATALOGUE[].fixture.expected`) pour la période 2027-01-01 → 2027-02-28
 * (granularité mensuelle, `asOf` = 2027-03-01 00:00 HE).
 *
 * Conventions : un fait = une ligne d'agrégat (`count`, `sum` facultative) ; `pulledDay` = jour de
 * la lecture d'agrégats. Deux lectures (2027-01-31 et 2027-02-28) servent aux indicateurs « à
 * date » ; les opérations datées lisent la dernière lecture à `asOf`. Les faits d'événements et
 * d'états n'ont pas de `pulledDay`.
 *
 * Le fichier `fixture-kpi.json` est généré par `generate.ts` ; un test vérifie qu'il est à jour.
 * Ce module n'importe rien (structure du fait redéclarée : voir `M8Fact` dans les contrats).
 */

/** Fait du jeu fixe (même forme que `M8Fact` des contrats). */
export interface FixtureFact {
  kind: string;
  at: string;
  until?: string | null;
  dims: Record<string, string | number | boolean | null | string[]>;
  count: number;
  sum?: number;
  pulledDay?: string;
}

/** Référence, période et `asOf` du jeu. */
export const FIXTURE_REF = 'packages/db/seed/m8/fixture-kpi@1';
export const FIXTURE_PERIOD = {
  from: '2027-01-01',
  to: '2027-02-28',
  asOf: '2027-03-01T05:00:00.000Z',
} as const;

const P1 = '2027-01-31';
const P2 = '2027-02-28';

type Dims = FixtureFact['dims'];

const pulled = (
  kind: string,
  pulledDay: string,
  at: string,
  dims: Dims,
  extra: Partial<FixtureFact> = {},
): FixtureFact => ({ kind, at, dims, count: 1, pulledDay, ...extra });

const event = (
  kind: string,
  at: string,
  dims: Dims,
  extra: Partial<FixtureFact> = {},
): FixtureFact => ({ kind, at, dims, count: 1, ...extra });

/** Cas d'EI (KPI-M8-001 à 007) : lecture unique, `at` = jour 0. */
function cases(): FixtureFact[] {
  const c = (
    at: string,
    d: {
      seriousness: 'serious' | 'non_serious';
      expectedness: string;
      sourceType: string;
      country: string;
      specialSituations?: string[];
      nullified?: boolean;
      duplicate?: boolean;
    },
  ) =>
    pulled('m1.cases', P2, at, {
      nullified: d.nullified ?? false,
      duplicate: d.duplicate ?? false,
      seriousness: d.seriousness,
      expectedness: d.expectedness,
      sourceType: d.sourceType,
      country: d.country,
      specialSituations: d.specialSituations ?? [],
    });
  return [
    c('2027-01-05', {
      seriousness: 'serious',
      expectedness: 'unexpected',
      sourceType: 'spontaneous',
      country: 'CA',
      specialSituations: ['overdose'],
    }),
    c('2027-01-12', {
      seriousness: 'serious',
      expectedness: 'unexpected',
      sourceType: 'spontaneous',
      country: 'CA',
    }),
    c('2027-01-18', {
      seriousness: 'serious',
      expectedness: 'expected',
      sourceType: 'literature',
      country: 'US',
    }),
    c('2027-01-25', {
      seriousness: 'non_serious',
      expectedness: 'expected',
      sourceType: 'spontaneous',
      country: 'CA',
    }),
    // Exclus : cas annulé et doublon confirmé.
    c('2027-01-08', {
      seriousness: 'serious',
      expectedness: 'unexpected',
      sourceType: 'spontaneous',
      country: 'CA',
      nullified: true,
    }),
    c('2027-01-20', {
      seriousness: 'non_serious',
      expectedness: 'expected',
      sourceType: 'spontaneous',
      country: 'FR',
      duplicate: true,
    }),
    c('2027-02-03', {
      seriousness: 'serious',
      expectedness: 'expected',
      sourceType: 'spontaneous',
      country: 'CA',
      specialSituations: ['misuse'],
    }),
    c('2027-02-17', {
      seriousness: 'non_serious',
      expectedness: 'expected',
      sourceType: 'study',
      country: 'FR',
    }),
    c('2027-02-10', {
      seriousness: 'serious',
      expectedness: 'unexpected',
      sourceType: 'study',
      country: 'CA',
      nullified: true,
    }),
  ];
}

/** Ventes (unités, M4) et exposition (patients-années, M2-05). */
function exposure(): FixtureFact[] {
  return [
    pulled(
      'm4.sales',
      P2,
      '2027-01-01',
      { presentationId: 'SYNTH-PRES-1', month: '2027-01' },
      { sum: 2000 },
    ),
    pulled(
      'm4.sales',
      P2,
      '2027-01-01',
      { presentationId: 'SYNTH-PRES-2', month: '2027-01' },
      { sum: 1000 },
    ),
    pulled(
      'm4.sales',
      P2,
      '2027-02-01',
      { presentationId: 'SYNTH-PRES-1', month: '2027-02' },
      { sum: 1000 },
    ),
    // Jeu validé de 59 jours (janvier-février) pour 500 patients-années ; jeu non validé ignoré.
    pulled(
      'm2.exposure',
      P2,
      '2027-01-01',
      {
        substanceId: 'SYNTH-SUB-1',
        periodStart: '2027-01-01',
        periodEnd: '2027-02-28',
        validated: true,
        method: 'ddd',
      },
      { until: '2027-02-28', sum: 500 },
    ),
    pulled(
      'm2.exposure',
      P2,
      '2026-12-01',
      {
        substanceId: 'SYNTH-SUB-1',
        periodStart: '2026-12-01',
        periodEnd: '2027-12-31',
        validated: false,
        method: 'ddd',
      },
      { until: '2027-12-31', sum: 100 },
    ),
  ];
}

/** Signaux, mesures étrangères, communications, PGR (M2). */
function safety(): FixtureFact[] {
  const sig = (at: string, until: string | null, validated: boolean) =>
    event('state.signal', at, { validated }, { until });
  const fa = (awareness: string, notified: string | null, delay: number | null) =>
    pulled('m2.foreign_actions', P2, awareness, {
      substanceId: 'SYNTH-SUB-1',
      country: 'US',
      status: notified ? 'submitted' : 'assessing',
      awarenessDay: awareness,
      notifiedDay: notified,
      delayDays: delay,
    });
  const rmp = (day: string, status: string, count: number) =>
    pulled('m2.rmp_commitments', day, day, { kind: 'study', status }, { count });
  return [
    sig('2026-12-10', '2027-01-15', true),
    sig('2027-01-05', '2027-02-10', true),
    sig('2027-01-20', null, true),
    sig('2027-02-12', null, false),
    fa('2027-01-05', '2027-01-07', 2),
    fa('2027-01-20', null, null),
    fa('2027-02-03', '2027-02-16', 13),
    event('ev.safety.risk_communication.disseminated', '2027-02-20', { type: 'hprc_hcp' }),
    rmp(P1, 'completed', 1),
    rmp(P1, 'overdue', 1),
    rmp(P2, 'completed', 2),
  ];
}

/** Plaintes, rappels, pénuries, incidents RSD (M4). */
function supply(): FixtureFact[] {
  const complaint = (recv: string, closed: string | null) =>
    pulled(
      'm4.complaints',
      P2,
      recv,
      {
        presentationId: 'SYNTH-PRES-1',
        category: 'quality',
        status: closed ? 'closed' : 'open',
        critical: false,
        receivedDay: recv,
        closedDay: closed,
      },
      { until: closed },
    );
  const recall = (day: string, recallClass: string) =>
    pulled('m4.recalls', P2, day, {
      recallClass,
      status: 'open',
      decisionDay: day,
      closedDay: null,
    });
  const shortage = (
    kind: string,
    status: string,
    start: string,
    end: string | null,
    duration: number | null,
  ) =>
    pulled(
      'm4.shortages',
      P2,
      start,
      {
        presentationId: 'SYNTH-PRES-1',
        kind,
        status,
        startDay: start,
        endDay: end,
        durationDays: duration,
      },
      { until: end },
    );
  const rsd = (day: string, type: string) =>
    pulled('m4.rsd_incidents', P2, day, { type, status: 'open', day0Day: day, closedDay: null });
  return [
    complaint('2027-01-10', '2027-01-25'),
    complaint('2027-01-12', '2027-02-05'),
    complaint('2027-02-03', '2027-02-20'),
    complaint('2026-12-15', null),
    recall('2027-01-14', 'II'),
    recall('2027-02-02', 'I'),
    recall('2027-02-18', 'II'),
    shortage('shortage', 'resolved', '2027-01-10', '2027-02-09', 30),
    shortage('shortage', 'posted_actual', '2027-02-15', null, null),
    shortage('shortage', 'dismissed', '2027-01-20', null, null),
    shortage('discontinuation', 'posted', '2027-02-01', null, null),
    rsd('2027-01-08', 'explained_loss'),
    rsd('2027-01-22', 'theft'),
    rsd('2027-02-12', 'inventory_discrepancy'),
  ];
}

/** Homologations : autorisations, jalons, frais, marché (M5). */
function homologation(): FixtureFact[] {
  const auth = (day: string, status: string, decision: string | null, within: boolean | null) =>
    pulled('m5.authorizations', day, day, {
      subtype: 'din_application_div1',
      status,
      authority: 'hc',
      decisionDay: decision,
      withinStandard: within,
    });
  const ms = (day: string, status: string, slip: number | null) =>
    pulled('m5.milestones', day, day, {
      kind: 'milestone',
      status,
      critical: false,
      baseEndDay: '2027-01-01',
      actualEndDay: null,
      slipDays: slip,
    });
  const market = (day: string, type: string, status: string, count = 1) =>
    pulled('m5.market', day, day, { presentationId: 'SYNTH-PRES-1', type, status }, { count });
  return [
    // Lecture du 31 janvier : 2 délivrées, 1 en examen (décision du 10 février encore inconnue).
    auth(P1, 'issued', '2026-12-20', true),
    auth(P1, 'issued', '2027-01-14', true),
    auth(P1, 'in_review', null, null),
    // Lecture du 28 février : 4 délivrées.
    auth(P2, 'issued', '2026-12-20', true),
    auth(P2, 'issued', '2027-01-14', true),
    auth(P2, 'issued', '2027-02-10', true),
    auth(P2, 'issued', '2027-02-24', false),
    ...[0, 2, 3, 10].map((slip) => ms(P1, 'done', slip)),
    ms(P1, 'not_started', null),
    ...[2, 10, 30].map((slip) => ms(P2, 'in_progress', slip)),
    ms(P2, 'not_started', null),
    pulled(
      'm5.fees',
      P2,
      '2027-01-18',
      { feeCode: 'DIN_DIV1', day: '2027-01-18', paid: true },
      { sum: 3000 },
    ),
    pulled(
      'm5.fees',
      P2,
      '2027-01-28',
      { feeCode: 'ANDS_MINOR', day: '2027-01-28', paid: false },
      { sum: 1500 },
    ),
    market(P1, 'ramq_listing', 'active'),
    market(P1, 'ramq_listing', 'pending'),
    market(P2, 'ramq_listing', 'active', 2),
    market(P2, 'right_to_sell', 'active'),
  ];
}

/** Qualité : PNF, formation, déviations, CAPA, validation, GUI-0063 (M7). */
function quality(): FixtureFact[] {
  const sop = (day: string, status: string, reviewState: string) =>
    pulled('m7.sops', day, day, {
      family: 'PV',
      status,
      reviewState,
      effectiveDay: null,
      nextReviewDay: null,
    });
  const training = (day: string, status: string, overdue: boolean, count: number) =>
    pulled(
      'm7.training',
      day,
      day,
      { sopCode: 'SYNTH-SOP-1', status, dueDay: null, completedDay: null, overdue },
      { count },
    );
  const validation = (day: string, dims: Dims, count: number) =>
    pulled('m7.validation', day, day, dims, { count });
  const gui = (code: string, numerator: number, denominator: number) =>
    pulled('m7.gui0063', P2, P2, {
      code,
      category: 'procedures',
      numerator,
      denominator,
      alert: false,
    });
  return [
    sop(P1, 'effective', 'ok'),
    sop(P1, 'effective', 'due_30d'),
    sop(P1, 'effective', 'ok'),
    sop(P1, 'draft', 'none'),
    sop(P2, 'effective', 'ok'),
    sop(P2, 'effective', 'due_30d'),
    sop(P2, 'effective', 'overdue'),
    sop(P2, 'retired', 'none'),
    training(P1, 'completed', false, 7),
    training(P1, 'assigned', true, 1),
    training(P1, 'assigned', false, 2),
    training(P1, 'waived', false, 1),
    training(P2, 'completed', false, 9),
    training(P2, 'assigned', true, 1),
    training(P2, 'waived', false, 1),
    ...['2027-01-06', '2027-01-20', '2027-02-09'].map((d) =>
      pulled('m7.deviations', P2, d, {
        source: 'process',
        status: 'open',
        detectedDay: d,
        closedDay: null,
      }),
    ),
    pulled('m7.capa', P2, '2027-02-12', {
      sourceType: 'deviation',
      status: 'closed',
      dueDay: '2027-02-20',
      implementedDay: '2027-02-12',
    }),
    ...[P1, P2].flatMap((day) => [
      validation(
        day,
        { kind: 'test_execution', result: 'pass', reqStatus: null, covered: null },
        115,
      ),
      validation(
        day,
        { kind: 'test_execution', result: 'fail', reqStatus: null, covered: null },
        2,
      ),
      validation(
        day,
        { kind: 'test_execution', result: 'blocked', reqStatus: null, covered: null },
        3,
      ),
      validation(
        day,
        { kind: 'test_execution', result: 'not_run', reqStatus: null, covered: null },
        5,
      ),
      validation(
        day,
        { kind: 'requirement', result: null, reqStatus: 'confirmed', covered: true },
        96,
      ),
      validation(
        day,
        { kind: 'requirement', result: null, reqStatus: 'confirmed', covered: false },
        4,
      ),
      validation(
        day,
        { kind: 'requirement', result: null, reqStatus: 'proposed', covered: false },
        10,
      ),
    ]),
    gui('GVP-01', 9, 10),
    gui('GVP-02', 3, 4),
  ];
}

/** Veille bibliographique (M3) : deux stratégies actives (7 j et 14 j) et une retirée. */
function literature(): FixtureFact[] {
  const run = (strategyId: string, freq: number, status: string, day: string) =>
    pulled('m3.runs', P2, day, {
      strategyId,
      substanceId: 'SYNTH-SUB-1',
      frequencyDays: freq,
      strategyStatus: status,
      runStatus: 'completed',
      scheduledDay: day,
      completedDay: day,
    });
  return [
    ...[
      '2027-01-04',
      '2027-01-11',
      '2027-01-18',
      '2027-01-25',
      '2027-02-01',
      '2027-02-08',
      '2027-02-22',
    ].map((d) => run('SYNTH-STRAT-7', 7, 'active', d)),
    ...['2027-01-05', '2027-01-19', '2027-02-02', '2027-02-16'].map((d) =>
      run('SYNTH-STRAT-14', 14, 'approved', d),
    ),
    ...['2027-01-06', '2027-01-13'].map((d) => run('SYNTH-STRAT-OLD', 7, 'retired', d)),
    pulled(
      'm3.screening',
      P2,
      '2027-01-15',
      { substanceId: 'SYNTH-SUB-1', kind: 'screened', day: '2027-01-15' },
      { count: 40 },
    ),
    pulled(
      'm3.screening',
      P2,
      '2027-02-15',
      { substanceId: 'SYNTH-SUB-1', kind: 'screened', day: '2027-02-15' },
      { count: 35 },
    ),
    pulled('m3.screening', P2, '2027-01-21', {
      substanceId: 'SYNTH-SUB-1',
      kind: 'case_created',
      day: '2027-01-21',
    }),
  ];
}

/** Conformité : échéances (M0), accusés (M6), signatures (M0). */
function compliance(): FixtureFact[] {
  const M1 = 'M1_HC_SERIOUS_DOMESTIC_ADR_15D';
  const M4 = 'M4_RECALL_HC_INITIAL_24H';
  const INTERNAL = 'M8_EXEC_MONTHLY_REPORT';
  const dl = (
    rule: string,
    due: string,
    status: 'met' | 'missed',
    d: {
      late?: boolean;
      internal?: boolean;
      transmission?: boolean;
      metDay?: string | null;
      hours?: number | null;
    },
  ) =>
    pulled('m0.deadlines', P2, due, {
      ruleCode: rule,
      module: rule.slice(0, 2).toLowerCase(),
      status,
      dueDay: due,
      metDay: d.metDay ?? null,
      late: d.late ?? status === 'missed',
      internal: d.internal ?? false,
      transmission: d.transmission ?? !d.internal,
      day0ToMetHours: d.hours ?? null,
      lateByMinutes: d.late && status === 'met' ? 45 : null,
    });
  const ack = (day: string, negative: boolean, environment: string) =>
    pulled('m6.acks', P2, day, { type: 'e2b_ack', negative, environment, receivedDay: day });
  const sig = (day: string, ageDays: number) =>
    pulled('m0.signatures', day, day, {
      status: 'pending',
      meaning: 'approved',
      module: 'm4',
      openedDay: null,
      ageDays,
    });
  return [
    dl(M1, '2027-01-10', 'met', { metDay: '2027-01-08', hours: 250 }),
    dl(M1, '2027-01-12', 'met', { metDay: '2027-01-10', hours: 270 }),
    dl(M1, '2027-01-15', 'missed', {}),
    dl(M1, '2027-01-20', 'met', { late: true, metDay: '2027-01-22', hours: 290 }),
    dl(INTERNAL, '2027-01-07', 'met', { internal: true, metDay: '2027-01-06' }),
    dl(INTERNAL, '2027-01-25', 'missed', { internal: true }),
    dl(M1, '2027-02-10', 'met', { metDay: '2027-02-09', hours: 240 }),
    dl(M4, '2027-02-12', 'met', { metDay: '2027-02-11', hours: 260 }),
    ack('2027-01-05', false, 'production'),
    ack('2027-01-12', false, 'production'),
    ack('2027-01-19', true, 'production'),
    ack('2027-01-26', false, 'production'),
    ack('2027-01-27', true, 'test'),
    ack('2027-02-04', false, 'production'),
    ack('2027-02-11', false, 'production'),
    ack('2027-02-18', false, 'production'),
    event('ev.icsr.ack', '2027-01-14', { negative: false, environment: 'production' }),
    event('ev.icsr.ack', '2027-01-28', { negative: false, environment: 'production' }),
    event('ev.icsr.ack', '2027-02-25', { negative: false, environment: 'production' }),
    ...[3, 5, 9].map((age) => sig(P1, age)),
    sig(P2, 4),
  ];
}

/** Jeu fixe complet. */
export function buildFixture(): FixtureFact[] {
  return [
    ...cases(),
    ...exposure(),
    ...safety(),
    ...supply(),
    ...homologation(),
    ...quality(),
    ...literature(),
    ...compliance(),
  ];
}
