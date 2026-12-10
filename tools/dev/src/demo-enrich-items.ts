/**
 * Éléments de `pnpm demo:enrich`, par module : tous **SYNTHÉTIQUES**, créés par l'API réelle
 * (audit, événements, échéances comme en usage normal), au nom des comptes de test. Les
 * signatures électroniques passent par la réauthentification de l'émetteur OIDC de développement
 * (MFA simulée), comme un utilisateur dans le navigateur.
 *
 * Aucune limite connue à ce jour (voir `docs/DEMARRAGE_LOCAL.md`).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import type { EnrichContext } from './demo-enrich-core.js';
import type { HttpSession } from './http-session.js';
import { activateSyntheticMeddra } from './prepare.js';
import {
  containsTag,
  enrichLabel,
  hasStamp,
  idOf,
  isoDate,
  isoIn,
  listAll,
  sameJson,
  signDocumentStep,
  signedCall,
  stampedInstant,
  waitUntil,
  type EnrichItem,
} from './demo-enrich-core.js';

type Json = Record<string, unknown>;

/** Item dont la présence se lit dans une liste de l'API par le repère `DEMO-ENRICH <clé>`. */
function tagged(
  module: string,
  key: string,
  label: string,
  list: { account: string; path: string; paged?: boolean },
  run: (ctx: EnrichContext) => Promise<string>,
): EnrichItem {
  return {
    key,
    module,
    label,
    async exists(ctx) {
      const memoKey = `list:${list.account}:${list.path}`;
      let rows = ctx.memo.get(memoKey) as unknown[] | undefined;
      if (!rows) {
        rows = await listAll(await ctx.as(list.account), list.path, list.paged ?? true);
        ctx.memo.set(memoKey, rows);
      }
      return containsTag(rows, key);
    },
    async run(c) {
      const state = await run(c);
      c.memo.delete(`list:${list.account}:${list.path}`);
      return state;
    },
  };
}

const doc = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

// ---------------------------------------------------------------------------------------------
// IA : assistant de rédaction (FakeProvider), comme `enableAiLocally()` du guide.
// ---------------------------------------------------------------------------------------------

/** Valeurs locales de l'assistant (FakeProvider : aucun appel à un modèle). */
export const AI_LOCAL_FLAGS: readonly (readonly [string, unknown])[] = [
  ['m2.ai.provider', 'fake'],
  ['m2.ai.tokens.max_per_report', 1_000_000],
  ['m2.ai.tokens.max_per_month', 10_000_000],
  ['m2.ai.asr_drafting.enabled', true],
];

interface ConfigChange {
  id: string;
  target: { kind: string; key: string };
  proposed: unknown;
  current?: unknown;
  status: string;
  createdAt: string;
}

/**
 * Décision pour un flag d'après les demandes de changement existantes : `skip` si la dernière
 * demande appliquée a déjà la valeur, `approve` si une demande en attente la propose, sinon
 * `propose`.
 */
export function flagAction(
  changes: readonly ConfigChange[],
  key: string,
  value: unknown,
): { action: 'skip' } | { action: 'approve'; id: string } | { action: 'propose' } {
  const mine = changes
    .filter((c) => c.target.kind === 'flag' && c.target.key === key)
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  const applied = mine.filter((c) => c.status === 'applied').at(-1);
  if (applied && sameJson(applied.proposed, value)) return { action: 'skip' };
  const pending = mine.find((c) => c.status === 'proposed' && sameJson(c.proposed, value));
  if (pending) return { action: 'approve', id: pending.id };
  return { action: 'propose' };
}

function aiFlagItems(): EnrichItem[] {
  const reason = `${enrichLabel('IA', 'démonstration locale : FakeProvider, données synthétiques')}`;
  return AI_LOCAL_FLAGS.map(([key, value]) => {
    let decided: ReturnType<typeof flagAction> | undefined;
    return {
      key: `IA-FLAG-${key}`,
      module: 'IA',
      label: `${key} = ${JSON.stringify(value)}`,
      async exists(ctx) {
        const admin = await ctx.as('admin_system');
        decided = flagAction(await listAll<ConfigChange>(admin, '/m0/config-changes'), key, value);
        return decided.action === 'skip';
      },
      async run(ctx) {
        const qa = await ctx.as('qa');
        let id = decided?.action === 'approve' ? decided.id : undefined;
        if (!id) {
          const admin = await ctx.as('admin_system');
          const c = await admin.ok<ConfigChange>('POST', '/m0/config-changes', {
            target: { kind: 'flag', key },
            proposed: value,
            reason,
          });
          if (sameJson(c.current, value)) {
            // Déjà à la bonne valeur (autre mécanisme) : la demande inutile est rejetée.
            await qa.ok('POST', `/m0/config-changes/${c.id}/reject`, { reason });
            return 'déjà à la bonne valeur';
          }
          id = c.id;
        }
        await qa.ok('POST', `/m0/config-changes/${id}/approve`, {
          reason: `${enrichLabel('IA', 'approbation locale (FakeProvider)')}`,
        });
        return 'proposé (admin_system) et approuvé (qa)';
      },
    };
  });
}

// ---------------------------------------------------------------------------------------------
// M6 : profil de l'entreprise (numéro de compagnie REP fictif) et contacts.
// ---------------------------------------------------------------------------------------------

/**
 * Numéro de compagnie REP **fictif** : aucun format n'est validé par l'API (QO-28 ouvert) ; le
 * préfixe alphabétique `SYNTH-` le place hors de toute plage réelle (les numéros de compagnie de
 * Santé Canada sont numériques). Jamais un vrai identifiant.
 */
export const DEMO_HC_COMPANY_ID = 'SYNTH-99999';

function m6Items(): EnrichItem[] {
  const contacts = [
    { key: 'M6-CT-01', role: 'regulatory_primary', name: 'Affaires réglementaires (fictif)' },
    { key: 'M6-CT-02', role: 'pv_primary', name: 'Pharmacovigilance (fictif)' },
  ];
  return [
    {
      key: 'M6-PROFILE',
      module: 'M6',
      label: `numéro de compagnie REP fictif ${DEMO_HC_COMPANY_ID}`,
      async exists(ctx) {
        const ra = await ctx.as('regulatory_affairs');
        const r = await ra.call('GET', '/m6/company-profile');
        // Une valeur déjà saisie (fictive ou non) n'est jamais remplacée.
        return (
          r.status < 300 && typeof r.body.hcCompanyId === 'string' && r.body.hcCompanyId !== ''
        );
      },
      async run(ctx) {
        const ra = await ctx.as('regulatory_affairs');
        await ra.ok('PUT', '/m6/company-profile', {
          hcCompanyId: DEMO_HC_COMPANY_ID,
          reason: enrichLabel('M6-PROFILE', 'numéro de compagnie REP fictif (démonstration)'),
        });
        return `hcCompanyId = ${DEMO_HC_COMPANY_ID}`;
      },
    },
    ...contacts.map((c, i) => ({
      key: c.key,
      module: 'M6',
      label: `contact ${c.role}`,
      async exists(ctx: EnrichContext) {
        const ra = await ctx.as('regulatory_affairs');
        const r = await ra.call('GET', '/m6/company-profile');
        return r.status < 300 && containsTag([r.body], c.key);
      },
      async run(ctx: EnrichContext) {
        const ra = await ctx.as('regulatory_affairs');
        await ra.ok('POST', '/m6/company-profile/contacts', {
          role: c.role,
          authority: 'HC_CV',
          fullName: enrichLabel(c.key, c.name),
          email: `demo-contact-${i + 1}@example.test`,
          validFrom: isoIn(ctx.now, -24 * 30),
          reason: enrichLabel(c.key, 'contact fictif de démonstration'),
        });
        return 'contact actif';
      },
    })),
  ];
}

// ---------------------------------------------------------------------------------------------
// M0 : SOP à différents stades du circuit de signature.
// ---------------------------------------------------------------------------------------------

type SopStage = 'draft' | 'in_review' | 'reviewed' | 'signed';

interface DocView {
  id: string;
  currentVersion: {
    id: string;
    status: string;
    steps: { id: string; meaning: string; assignee?: string; status: string }[];
  };
}

/** Crée un document généré et le fait avancer jusqu'à `stage` (signatures par l'émetteur). */
async function createDocument(
  ctx: EnrichContext,
  input: {
    author: string;
    type: string;
    module: string;
    title: string;
    text: string;
    stage: SopStage;
    signaturePlanOverride?: { order: number; meaning: string; assigneeRole: string }[];
  },
): Promise<{ id: string; versionId: string; status: string }> {
  const author = await ctx.as(input.author);
  const created = await author.ok<DocView>('POST', '/m0/documents', {
    type: input.type,
    title: input.title,
    module: input.module,
    language: 'fr',
    classificationCode: 'PV-03-02',
    ...(input.signaturePlanOverride ? { signaturePlanOverride: input.signaturePlanOverride } : {}),
    source: { kind: 'generated', tiptapJson: doc(input.text) },
  });
  const versionId = created.currentVersion.id;
  if (input.stage === 'draft') return { id: created.id, versionId, status: 'draft' };
  await author.ok('POST', `/m0/document-versions/${versionId}/submit-for-review`);
  if (input.stage === 'in_review') return { id: created.id, versionId, status: 'in_review' };
  const view = await author.ok<DocView>('GET', `/m0/documents/${created.id}`);
  const steps = [...view.currentVersion.steps];
  const wanted = input.stage === 'reviewed' ? steps.slice(0, 1) : steps;
  for (const step of wanted) {
    const signer = step.assignee ?? (step.meaning === 'reviewed' ? 'qa' : 'pv_head');
    await signDocumentStep(await ctx.as(signer), versionId, step);
  }
  if (input.stage === 'reviewed')
    return { id: created.id, versionId, status: 'in_review (revue signée)' };
  // Rendu PDF/A (LibreOffice) : « approved » puis « signed ».
  const status = await waitUntil(
    async () => {
      const v = await author.ok<DocView>('GET', `/m0/documents/${created.id}`);
      return v.currentVersion.status === 'signed' ? 'signed' : undefined;
    },
    60_000,
    2_000,
  );
  return { id: created.id, versionId, status: status ?? 'approved (rendu PDF/A en attente)' };
}

function m0Items(): EnrichItem[] {
  const sops: { key: string; title: string; stage: SopStage }[] = [
    { key: 'M0-SOP-01', title: 'SOP gestion des plaintes produit', stage: 'draft' },
    { key: 'M0-SOP-02', title: 'SOP détection des signaux', stage: 'in_review' },
    { key: 'M0-SOP-03', title: 'SOP rapports périodiques (RSA)', stage: 'reviewed' },
    { key: 'M0-SOP-04', title: 'SOP gestion des rappels', stage: 'signed' },
  ];
  return sops.map((s) =>
    tagged(
      'M0',
      s.key,
      `${s.title} (${s.stage})`,
      { account: 'pv_specialist', path: `/m0/documents?q=${encodeURIComponent('DEMO-ENRICH')}` },
      async (ctx) => {
        const d = await createDocument(ctx, {
          author: 'pv_specialist',
          type: 'sop',
          module: 'm0',
          title: enrichLabel(s.key, s.title),
          text: `${enrichLabel(s.key, 'contenu fictif de démonstration')}`,
          stage: s.stage,
        });
        return d.status;
      },
    ),
  );
}

// ---------------------------------------------------------------------------------------------
// M1 : cas individuels à tous les stades, jusqu'à la transmission E2B au simulateur (M6).
// ---------------------------------------------------------------------------------------------

/** Termes MedDRA **fictifs** 29.1 (codes 19999xxx) : LLT, PT, SOC principale. */
const MEDDRA = {
  drowsiness: { llt: 19999101, pt: 19999001, soc: 19999901, fr: 'somnolence' },
  liver: { llt: 19999103, pt: 19999002, soc: 19999902, fr: 'inflammation hépatique' },
  noEffect: { llt: 19999104, pt: 19999003, soc: 19999903, fr: 'absence d’effet' },
  headache: { llt: 19999105, pt: 19999004, soc: 19999901, fr: 'céphalée' },
  overdose: { llt: 19999005, pt: 19999005, soc: 19999903, fr: 'surdose intentionnelle' },
} as const;

type CaseStage =
  | 'linked'
  | 'data_entry'
  | 'coding'
  | 'triage'
  | 'triaged'
  | 'medical_review'
  | 'approval'
  | 'acknowledged'
  | 'closed';

const STAGE_ORDER: readonly CaseStage[] = [
  'linked',
  'data_entry',
  'coding',
  'triage',
  'triaged',
  'medical_review',
  'approval',
  'acknowledged',
  'closed',
];

interface CaseSpec {
  n: number;
  hoursAgo: number;
  stage: CaseStage;
  term: keyof typeof MEDDRA;
  serious: 'none' | 'hospital' | 'life' | 'other';
  sex: 'female' | 'male';
  age: number;
  product: string;
  foreign?: boolean;
  outcome: 'recovered' | 'recovering' | 'not_recovered' | 'unknown';
}

/** 20 cas : jour 0 de 1 h à 18 jours (échéances à venir, proches et dépassées). */
export const CASE_SPECS: readonly CaseSpec[] = [
  {
    n: 1,
    hoursAgo: 1,
    stage: 'linked',
    term: 'headache',
    serious: 'none',
    sex: 'female',
    age: 34,
    product: 'Bio-Méthylphénidate',
    outcome: 'unknown',
  },
  {
    n: 2,
    hoursAgo: 4,
    stage: 'linked',
    term: 'drowsiness',
    serious: 'none',
    sex: 'male',
    age: 52,
    product: 'Bio-Sémaglutide',
    outcome: 'unknown',
  },
  {
    n: 3,
    hoursAgo: 30,
    stage: 'linked',
    term: 'liver',
    serious: 'none',
    sex: 'female',
    age: 61,
    product: 'Bio-Méthylphénidate',
    outcome: 'unknown',
  },
  {
    n: 4,
    hoursAgo: 20,
    stage: 'data_entry',
    term: 'noEffect',
    serious: 'none',
    sex: 'male',
    age: 45,
    product: 'Bio-Sémaglutide',
    outcome: 'not_recovered',
  },
  {
    n: 5,
    hoursAgo: 50,
    stage: 'data_entry',
    term: 'headache',
    serious: 'none',
    sex: 'female',
    age: 29,
    product: 'Bio-Méthylphénidate',
    outcome: 'recovered',
  },
  {
    n: 6,
    hoursAgo: 26,
    stage: 'coding',
    term: 'drowsiness',
    serious: 'none',
    sex: 'male',
    age: 17,
    product: 'Bio-Méthylphénidate',
    outcome: 'recovering',
  },
  {
    n: 7,
    hoursAgo: 72,
    stage: 'coding',
    term: 'liver',
    serious: 'other',
    sex: 'female',
    age: 58,
    product: 'Bio-Sémaglutide',
    outcome: 'recovering',
  },
  {
    n: 8,
    hoursAgo: 40,
    stage: 'triage',
    term: 'overdose',
    serious: 'hospital',
    sex: 'male',
    age: 23,
    product: 'Bio-Méthylphénidate',
    outcome: 'recovered',
  },
  {
    n: 9,
    hoursAgo: 96,
    stage: 'triage',
    term: 'noEffect',
    serious: 'none',
    sex: 'female',
    age: 70,
    product: 'Bio-Sémaglutide',
    outcome: 'not_recovered',
  },
  {
    n: 10,
    hoursAgo: 48,
    stage: 'triaged',
    term: 'liver',
    serious: 'hospital',
    sex: 'female',
    age: 66,
    product: 'Bio-Sémaglutide',
    outcome: 'recovering',
  },
  {
    n: 11,
    hoursAgo: 14 * 24 - 6,
    stage: 'triaged',
    term: 'overdose',
    serious: 'life',
    sex: 'male',
    age: 31,
    product: 'Bio-Méthylphénidate',
    outcome: 'recovered',
  },
  {
    n: 12,
    hoursAgo: 18 * 24,
    stage: 'triaged',
    term: 'drowsiness',
    serious: 'other',
    sex: 'female',
    age: 44,
    product: 'Bio-Méthylphénidate',
    outcome: 'recovered',
    foreign: true,
  },
  {
    n: 13,
    hoursAgo: 5 * 24,
    stage: 'medical_review',
    term: 'liver',
    serious: 'hospital',
    sex: 'male',
    age: 59,
    product: 'Bio-Sémaglutide',
    outcome: 'recovering',
  },
  {
    n: 14,
    hoursAgo: 6 * 24,
    stage: 'medical_review',
    term: 'headache',
    serious: 'none',
    sex: 'female',
    age: 38,
    product: 'Bio-Méthylphénidate',
    outcome: 'recovered',
  },
  {
    n: 15,
    hoursAgo: 7 * 24,
    stage: 'approval',
    term: 'overdose',
    serious: 'hospital',
    sex: 'male',
    age: 27,
    product: 'Bio-Méthylphénidate',
    outcome: 'recovered',
  },
  {
    n: 16,
    hoursAgo: 8 * 24,
    stage: 'approval',
    term: 'liver',
    serious: 'other',
    sex: 'female',
    age: 63,
    product: 'Bio-Sémaglutide',
    outcome: 'recovering',
  },
  {
    n: 17,
    hoursAgo: 9 * 24,
    stage: 'acknowledged',
    term: 'liver',
    serious: 'hospital',
    sex: 'female',
    age: 55,
    product: 'Bio-Sémaglutide',
    outcome: 'recovered',
  },
  {
    n: 18,
    hoursAgo: 10 * 24,
    stage: 'acknowledged',
    term: 'overdose',
    serious: 'life',
    sex: 'male',
    age: 19,
    product: 'Bio-Méthylphénidate',
    outcome: 'recovered',
  },
  {
    n: 19,
    hoursAgo: 12 * 24,
    stage: 'closed',
    term: 'drowsiness',
    serious: 'hospital',
    sex: 'female',
    age: 47,
    product: 'Bio-Méthylphénidate',
    outcome: 'recovered',
  },
  {
    n: 20,
    hoursAgo: 13 * 24,
    stage: 'closed',
    term: 'liver',
    serious: 'hospital',
    sex: 'male',
    age: 68,
    product: 'Bio-Sémaglutide',
    outcome: 'recovered',
  },
];

const reached = (stage: CaseStage, step: CaseStage) =>
  STAGE_ORDER.indexOf(stage) >= STAGE_ORDER.indexOf(step);

async function createCase(ctx: EnrichContext, spec: CaseSpec): Promise<string> {
  const pv = await ctx.as('pv_specialist');
  const product = ctx.product(spec.product);
  const presentation = ctx.presentation(spec.product);
  const term = MEDDRA[spec.term];
  const awareAt = stampedInstant(ctx.now, spec.hoursAgo, spec.n);
  const productName = `${product.brandName} ${presentation.strength ?? ''}`.trim();
  const form = await pv.ok('POST', '/m1/intakes/internal-form', {
    awareAt,
    reporter: { isSelf: false, qualification: 'physician', name: 'SYNTHÉTIQUE Dre Fictive' },
    patient: { initials: 'SY', sex: spec.sex, age: `${spec.age} ans` },
    products: [{ name: productName, ...(presentation.din ? { din: presentation.din } : {}) }],
    event: { description: enrichLabel(`M1-CAS-${spec.n}`, `${term.fr} (fictif)`) },
  });
  const intakeId = idOf(form, 'réception');
  const criteria = Object.fromEntries(
    ['reporter', 'patient', 'suspectProduct', 'event'].map((k) => [
      k,
      { met: true, metAt: awareAt },
    ]),
  );
  await pv.ok('POST', `/m1/intakes/${intakeId}/validity`, {
    criteria,
    descriptors: {
      reporter: { qualification: 'physician', hasName: true },
      patient: { sex: spec.sex, ageAtOnset: { value: spec.age, unit: 'year' }, hasInitials: true },
      suspectProduct: { nameAsReported: productName, productPresentationId: presentation.id },
      event: { described: true },
    },
  });
  const linked = await pv.ok('POST', `/m1/intakes/${intakeId}/link`, {
    mode: 'new_case',
    meddraVersion: '29.1',
  });
  const caseId = (linked.caseId ?? linked.id) as string | undefined;
  if (typeof caseId !== 'string') throw new Error('liaison sans identifiant de cas');
  if (spec.stage === 'linked') return 'réception liée, cas en saisie (vide)';

  const base = `/m1/cases/${caseId}/versions/1`;
  const country = spec.foreign ? 'US' : 'CA';
  await pv.ok('PATCH', base, {
    sections: {
      occurrenceCountry: country,
      primarySourceCountry: country,
      reporters: [
        {
          seq: 1,
          qualification: 'physician',
          isPrimaryForRegulatory: true,
          country,
          givenName: 'SYNTHÉTIQUE',
          familyName: 'Fictive',
        },
      ],
      patient: { sex: spec.sex, ageAtOnset: { value: spec.age, unit: 'year' }, initials: 'SY' },
      products: [
        {
          seq: 1,
          role: 'suspect',
          isBiomedProduct: true,
          productPresentationId: presentation.id,
          productId: product.id,
          nameAsReported: productName,
          substances: [
            {
              name:
                ctx.refs.substances.find((s) => product.substanceIds.includes(s.id))?.innFr ??
                'substance fictive',
            },
          ],
        },
      ],
      reactions: [
        {
          seq: 1,
          verbatim: `SYNTHÉTIQUE ${term.fr}`,
          verbatimLanguage: 'fra',
          term: {
            meddraVersion: '29.1',
            lltCode: term.llt,
            ptCode: term.pt,
            primarySocCode: term.soc,
          },
          seriousnessSource: 'reporter',
          outcome: spec.outcome,
        },
      ],
      narrative: {
        narrativeEn: `SYNTHETIC fictitious narrative (DEMO-ENRICH M1-CAS-${spec.n}).`,
        narrativeFr: enrichLabel(`M1-CAS-${spec.n}`, 'récit fictif de démonstration'),
      },
    },
    reason: enrichLabel(`M1-CAS-${spec.n}`, 'saisie de démonstration'),
  });
  if (spec.stage === 'data_entry') return 'saisie complétée (data_entry)';
  await pv.ok('POST', `${base}/transition`, { to: 'coding' });
  if (spec.stage === 'coding') return 'codage (coding)';
  await pv.ok('POST', `${base}/transition`, { to: 'triage' });
  if (spec.stage === 'triage') return 'à trier (triage)';

  const mr = await ctx.as('medical_reviewer');
  const s = spec.serious;
  const triage = await mr.ok('POST', `${base}/triage`, {
    reactionSeriousness: [
      {
        reactionSeq: 1,
        seriousDeath: false,
        seriousLifeThreat: s === 'life',
        seriousHospital: s === 'hospital' || s === 'life',
        seriousDisability: false,
        seriousCongenital: false,
        seriousOtherMedical: s === 'other',
        seriousnessSource: 'reporter',
      },
    ],
    expectedness: [],
    occurrenceCountry: country,
    isDomestic: !spec.foreign,
    sourceNature: 'unsolicited',
    specialSituations: spec.term === 'overdose' ? ['overdose'] : [],
  });
  const reportable = Array.isArray(triage.decisions) && triage.decisions.length > 0;
  if (spec.stage === 'triaged') {
    return `trié (${triage.isSerious ? 'grave' : 'non grave'}${reportable ? ', déclarable' : ''})`;
  }
  await mr.ok('POST', `${base}/transition`, { to: 'medical_review' });
  if (spec.stage === 'medical_review') return 'évaluation médicale (medical_review)';
  await signedCall(mr, `${base}/sign-challenge`, { meaning: 'reviewed' }, `${base}/sign`, {
    meaning: 'reviewed',
  });
  if (spec.stage === 'approval') return 'revue signée, en approbation (approval)';

  const head = await ctx.as('pv_head');
  const approved = await signedCall<Json>(
    head,
    `${base}/sign-challenge`,
    { meaning: 'approved' },
    `${base}/sign`,
    { meaning: 'approved' },
  );
  if (!reportable) return `approuvé (${String(approved.status)})`;
  const message = await head.ok('POST', `${base}/messages`, { destination: 'HC_CV' });
  const messageId = idOf(message, 'message E2B');
  await signedCall(
    head,
    `/m1/messages/${messageId}/sign-challenge`,
    undefined,
    `/m1/messages/${messageId}/submit`,
    {},
  );
  // Transmission par M6 au simulateur (bac à sable), puis accusé : quelques secondes.
  const ack = await waitUntil(async () => {
    const c = await pv.ok<{ case: { status: string } }>('GET', `/m1/cases/${caseId}`);
    return c.case.status === 'acknowledged' ? c.case.status : undefined;
  }, 45_000);
  if (!ack) return 'soumis à M6 (accusé du simulateur en attente)';
  if (!reached(spec.stage, 'closed')) return 'soumis (E2B, simulateur) et accusé (acknowledged)';
  await pv.ok('POST', `${base}/transition`, {
    to: 'closed',
    reason: enrichLabel(`M1-CAS-${spec.n}`, 'clôture de démonstration'),
  });
  return 'soumis, accusé puis clos (closed)';
}

function m1Items(): EnrichItem[] {
  return CASE_SPECS.map((spec) => ({
    key: `M1-CAS-${spec.n}`,
    module: 'M1',
    label: `cas ${spec.stage}`,
    async exists(ctx) {
      let intakes = ctx.memo.get('m1:intakes') as
        | { receivedAt?: string; day0At?: string }[]
        | undefined;
      if (!intakes) {
        intakes = await listAll(await ctx.as('pv_specialist'), '/m1/intakes');
        ctx.memo.set('m1:intakes', intakes);
      }
      return intakes.some((i) => hasStamp(i.receivedAt, spec.n) || hasStamp(i.day0At, spec.n));
    },
    run: (ctx) => createCase(ctx, spec),
  }));
}

// ---------------------------------------------------------------------------------------------
// M2 : signaux, calendrier de RSA (rapports planifiés et données verrouillées), demande de SC.
// ---------------------------------------------------------------------------------------------

function m2Items(): EnrichItem[] {
  const signals: {
    key: string;
    title: string;
    substance: string;
    term: keyof typeof MEDDRA;
    source: string;
    emerging?: boolean;
    validate?: { validated: boolean; priority?: 'high' | 'medium' | 'low' };
  }[] = [
    {
      key: 'M2-SIG-01',
      title: 'atteinte hépatique (problème émergent)',
      substance: 'sémaglutide',
      term: 'liver',
      source: 'icsr_case_series',
      emerging: true,
    },
    {
      key: 'M2-SIG-02',
      title: 'céphalées (littérature)',
      substance: 'lisdexamfétamine',
      term: 'headache',
      source: 'literature',
    },
    {
      key: 'M2-SIG-03',
      title: 'surdoses intentionnelles',
      substance: 'méthylphénidate',
      term: 'overdose',
      source: 'aggregate_detection',
      validate: { validated: true, priority: 'high' },
    },
    {
      key: 'M2-SIG-04',
      title: 'absence d’effet',
      substance: 'sémaglutide',
      term: 'noEffect',
      source: 'quality_complaint',
      validate: { validated: true, priority: 'medium' },
    },
    {
      key: 'M2-SIG-05',
      title: 'somnolence (non confirmé)',
      substance: 'amphétamine',
      term: 'drowsiness',
      source: 'foreign_action',
      validate: { validated: false },
    },
  ];
  const list = { account: 'pv_specialist', path: '/m2/signals' };
  const items: EnrichItem[] = signals.map((sig) =>
    tagged(
      'M2',
      sig.key,
      `signal ${sig.validate ? (sig.validate.validated ? 'validé' : 'non validé') : 'détecté'}`,
      list,
      async (ctx) => {
        const pv = await ctx.as('pv_specialist');
        const created = await pv.ok('POST', '/m2/signals', {
          substanceId: ctx.substance(sig.substance).id,
          title: enrichLabel(sig.key, sig.title),
          meddraPtCode: MEDDRA[sig.term].pt,
          meddraVersion: '29.1',
          sourceType: sig.source,
          ...(sig.emerging ? { emergingIssue: true } : {}),
        });
        if (!sig.validate) return 'détecté (detected)';
        const id = idOf(created, 'signal');
        const head = await ctx.as('pv_head');
        const v = await signedCall<Json>(
          head,
          `/m2/signals/${id}/sign-challenge`,
          { meaning: 'reviewed' },
          `/m2/signals/${id}/validate`,
          {
            validated: sig.validate.validated,
            rationale: enrichLabel(sig.key, 'justification fictive de la validation'),
            ...(sig.validate.priority ? { priority: sig.validate.priority } : {}),
          },
        );
        return `${String(v.status)} (validation signée par pv_head)`;
      },
    ),
  );

  // Signal mené jusqu'à la décision : validé (pv_head), évalué sur un rapport `TPL-M2-SIG-ASSESS`
  // (version de document M0, medical_reviewer), puis décidé (pv_head, information du concédant).
  items.push(
    tagged('M2', 'M2-SIG-06', 'signal évalué puis décidé', list, async (ctx) => {
      const key = 'M2-SIG-06';
      const pv = await ctx.as('pv_specialist');
      const created = await pv.ok('POST', '/m2/signals', {
        substanceId: ctx.substance('méthylphénidate').id,
        title: enrichLabel(key, 'inflammation hépatique (évaluée puis décidée)'),
        meddraPtCode: MEDDRA.liver.pt,
        meddraVersion: '29.1',
        sourceType: 'icsr_case_series',
      });
      const id = idOf(created, 'signal');
      const head = await ctx.as('pv_head');
      await signedCall(
        head,
        `/m2/signals/${id}/sign-challenge`,
        { meaning: 'reviewed' },
        `/m2/signals/${id}/validate`,
        {
          validated: true,
          rationale: enrichLabel(key, 'justification fictive de la validation'),
          priority: 'high',
        },
      );
      const report = await createDocument(ctx, {
        author: 'medical_reviewer',
        type: 'report',
        module: 'm2',
        title: enrichLabel(key, 'rapport d’évaluation du signal (TPL-M2-SIG-ASSESS)'),
        text: enrichLabel(key, 'rapport fictif : série de cas, exposition, plausibilité'),
        stage: 'draft',
      });
      const reviewer = await ctx.as('medical_reviewer');
      await reviewer.ok('POST', `/m2/signals/${id}/assess`, {
        assessmentDocumentVersionId: report.versionId,
        conclusion: 'potential_risk',
      });
      const decided = await signedCall<Json>(
        head,
        `/m2/signals/${id}/sign-challenge`,
        { meaning: 'approved' },
        `/m2/signals/${id}/decide`,
        {
          decisionRationale: enrichLabel(key, 'décision fictive : surveillance renforcée'),
          conclusion: 'potential_risk',
          actions: [
            {
              type: 'licensor_communication',
              description: enrichLabel(key, 'aviser le concédant (fictif)'),
              ownerId: await ctx.userId('pv_head'),
            },
          ],
        },
      );
      return `évalué (assessed) puis décidé : ${String(decided.status)}`;
    }),
  );

  items.push(
    tagged(
      'M2',
      'M2-CAL-01',
      'calendrier RSA approuvé (méthylphénidate) et RSA planifiés',
      { account: 'pv_specialist', path: '/m2/schedules' },
      async (ctx) => {
        const pv = await ctx.as('pv_specialist');
        const anchor = `${Number(isoDate(ctx.now).slice(0, 4)) - 2}-01-15`;
        const created = await pv.ok('POST', '/m2/schedules', {
          substanceId: ctx.substance('méthylphénidate').id,
          presentationIds: [ctx.presentation('Bio-Méthylphénidate').id],
          anchor: 'canadian_authorization',
          anchorDate: anchor,
          firstPeriodStart: anchor,
          periodMonths: 12,
          defaultFormat: 'hc_asr',
          justification: enrichLabel('M2-CAL-01', 'calendrier fictif de démonstration'),
        });
        const id = idOf(created, 'calendrier');
        const head = await ctx.as('pv_head');
        await signedCall(
          head,
          `/m2/schedules/${id}/sign-challenge`,
          { meaning: 'approved' },
          `/m2/schedules/${id}/approve`,
          {},
        );
        // Le planificateur crée les RSA des périodes ; le plus ancien (période échue) est verrouillé.
        const reports = (
          await listAll<{ id: string; scheduleId?: string; periodEnd: string; status: string }>(
            pv,
            '/m2/reports',
          )
        )
          .filter((r) => r.scheduleId === id)
          .sort((a, b) => (a.periodEnd < b.periodEnd ? -1 : 1));
        const due = reports.find((r) => r.periodEnd < isoDate(ctx.now) && r.status === 'scheduled');
        if (due) await head.ok('POST', `/m2/reports/${due.id}/lock`);
        return `${reports.length} RSA planifié(s)${due ? ', 1 verrouillé (data_locked)' : ''}`;
      },
    ),
  );

  // RSA compilé : le RSA verrouillé du calendrier M2-CAL-01 (MedDRA fictif activé au besoin, pour
  // une base préparée avant que `dev:all` ne l'active).
  const calendarReports = async (ctx: EnrichContext) => {
    const pv = await ctx.as('pv_specialist');
    const schedule = (await listAll<{ id: string }>(pv, '/m2/schedules')).find((x) =>
      containsTag([x], 'M2-CAL-01'),
    );
    if (!schedule) return [];
    return (
      await listAll<{ id: string; scheduleId?: string; periodEnd: string; status: string }>(
        pv,
        '/m2/reports',
      )
    )
      .filter((r) => r.scheduleId === schedule.id)
      .sort((a, b) => (a.periodEnd < b.periodEnd ? -1 : 1));
  };
  items.push({
    key: 'M2-RSA-01',
    module: 'M2',
    label: 'RSA compilé (instantané des données)',
    async exists(ctx) {
      return (await calendarReports(ctx)).some(
        (r) => !['scheduled', 'data_locked', 'cancelled'].includes(r.status),
      );
    },
    async run(ctx) {
      const locked = (await calendarReports(ctx)).find((r) => r.status === 'data_locked');
      if (!locked) throw new Error('aucun RSA verrouillé (data_locked) du calendrier M2-CAL-01');
      await activateSyntheticMeddra(await ctx.as('pv_head'));
      const snap = await (
        await ctx.as('pv_specialist')
      ).ok<Json>('POST', `/m2/reports/${locked.id}/compile`, {
        exposureDatasetIds: [],
        exposureUnavailableJustification: enrichLabel(
          'M2-RSA-01',
          'données de ventes fictives non reçues',
        ),
      });
      return `compilé (${String(snap.intervalCaseCount)} cas, MedDRA ${String(snap.meddraVersion)})`;
    },
  });

  items.push(
    tagged(
      'M2',
      'M2-HCR-01',
      'demande de Santé Canada (RSA sur demande)',
      { account: 'pv_specialist', path: '/m2/hc-requests' },
      async (ctx) => {
        const pv = await ctx.as('pv_specialist');
        const letter = await pv.upload(
          'lettre-sc-fictive.txt',
          'text/plain',
          new TextEncoder().encode(
            `${enrichLabel('M2-HCR-01', 'lettre fictive de Santé Canada')}\n`,
          ),
        );
        await pv.ok('POST', '/m2/hc-requests', {
          type: 'asr_request',
          legalBasis: 'C.01.019 (fictif)',
          letterAttachmentId: letter,
          letterDate: isoDate(ctx.now, -3),
          receivedAt: isoIn(ctx.now, -60),
          substanceId: ctx.substance('sémaglutide').id,
          scope: enrichLabel('M2-HCR-01', 'demande fictive de rapport de synthèse'),
        });
        return 'reçue (échéance de réponse)';
      },
    ),
  );
  return items;
}

// ---------------------------------------------------------------------------------------------
// M3 : stratégies (brouillon, en approbation, actives), exécution importée, tri et résultat.
// ---------------------------------------------------------------------------------------------

const SOURCES = { pubmed: 'pubmed', embase: 'embase' } as const;

async function sourceId(ctx: EnrichContext, code: string): Promise<string> {
  const key = `m3:source:${code}`;
  let id = ctx.memo.get(key) as string | undefined;
  if (!id) {
    const rows = await listAll<{ id: string; code: string }>(
      await ctx.as('pv_specialist'),
      '/m3/sources',
      false,
    );
    id = rows.find((r) => r.code === code)?.id;
    if (!id) throw new Error(`source M3 absente : ${code}`);
    ctx.memo.set(key, id);
  }
  return id;
}

function risRecords(key: string, substance: string, n: number): string {
  return Array.from({ length: n }, (_, i) =>
    [
      'TY  - JOUR',
      `TI  - ${enrichLabel(key, `article fictif ${i + 1} sur ${substance}`)}`,
      'AU  - Fictif, A.',
      'JO  - Revue fictive de pharmacovigilance',
      'PY  - 2026',
      `DO  - 10.99999/demo-enrich.${key.toLowerCase()}.${i + 1}`,
      `AB  - SYNTHÉTIQUE résumé fictif ${i + 1}.`,
      'ER  - ',
      '',
    ].join('\n'),
  ).join('\n');
}

function m3Items(): EnrichItem[] {
  const strategies: {
    key: string;
    substance: string;
    inn: string;
    brand: string;
    stage: 'draft' | 'in_review' | 'active' | 'active_run';
  }[] = [
    {
      key: 'M3-STR-01',
      substance: 'buprénorphine',
      inn: 'buprenorphine',
      brand: 'Bio-Buprénorphine',
      stage: 'draft',
    },
    {
      key: 'M3-STR-02',
      substance: 'naloxone',
      inn: 'naloxone',
      brand: 'Bio-Naloxone',
      stage: 'in_review',
    },
    {
      key: 'M3-STR-03',
      substance: 'lisdexamfétamine',
      inn: 'lisdexamfetamine',
      brand: 'Bio-Lisdexamfétamine',
      stage: 'active_run',
    },
    {
      key: 'M3-STR-04',
      substance: 'amphétamine',
      inn: 'amphetamine',
      brand: 'Bio-Amphétamine',
      stage: 'active',
    },
  ];
  return strategies.map((st) =>
    tagged(
      'M3',
      st.key,
      `stratégie ${st.substance} (${st.stage})`,
      { account: 'pv_specialist', path: '/m3/strategies' },
      async (ctx) => {
        const pv = await ctx.as('pv_specialist');
        const substanceId = ctx.substance(st.substance).id;
        const id = idOf(await pv.ok('POST', '/m3/strategies', { substanceId }), 'stratégie');
        await pv.ok('PATCH', `/m3/strategies/${id}`, {
          frequencyDays: 7,
          relevanceCriteria: enrichLabel(st.key, 'critères de pertinence fictifs'),
          riskJustification: 'SYNTHÉTIQUE — justification fictive',
          // Date d'effet passée : la première fenêtre d'exécution n'est pas vide.
          effectiveFrom: isoDate(ctx.now, -40),
        });
        await pv.ok('PUT', `/m3/strategies/${id}/terms`, [
          { category: 'inn', value: st.inn, language: 'en' },
          { category: 'indexed_term', value: st.inn },
          { category: 'drug_class', value: 'synthetic demo class' },
          { category: 'brand_name', value: st.brand },
        ]);
        await pv.ok('PUT', `/m3/strategies/${id}/queries`, [
          {
            sourceId: await sourceId(ctx, SOURCES.pubmed),
            queryText: `${st.inn}[tiab] AND (adverse OR safety)`,
          },
          { sourceId: await sourceId(ctx, SOURCES.embase), queryText: `${st.inn} AND adverse` },
        ]);
        if (st.stage === 'draft') return 'brouillon (termes et requêtes)';
        await pv.ok('POST', `/m3/strategies/${id}/submit`);
        if (st.stage === 'in_review') return 'soumise, en approbation (in_review)';
        await signedCall(
          await ctx.as('pv_head'),
          `/m3/strategies/${id}/sign-challenge`,
          undefined,
          `/m3/strategies/${id}/approve`,
          {},
        );
        if (st.stage === 'active') {
          // Exécution PubMed en attente d'import manuel (PubMed désactivé en développement).
          await pv.ok('POST', '/m3/runs', {
            strategyId: id,
            sourceId: await sourceId(ctx, SOURCES.pubmed),
          });
          return 'approuvée (active), exécution PubMed à importer';
        }
        const run = idOf(
          await pv.ok('POST', '/m3/runs', {
            strategyId: id,
            sourceId: await sourceId(ctx, SOURCES.embase),
          }),
          'exécution',
        );
        const fileId = await pv.upload(
          `${st.key}.ris`,
          'application/x-research-info-systems',
          new TextEncoder().encode(risRecords(st.key, st.substance, 4)),
        );
        const evidence = await pv.upload(
          `${st.key}-preuve.txt`,
          'text/plain',
          new TextEncoder().encode(enrichLabel(st.key, 'capture fictive de la recherche Embase\n')),
        );
        await pv.ok('POST', `/m3/runs/${run}/import`, {
          fileId,
          format: 'ris',
          reportedCount: 4,
          executedAt: isoIn(ctx.now, -2),
          evidenceFileId: evidence,
        });
        const queue = (
          await listAll<{ articleId: string; substanceId: string; title?: string }>(
            pv,
            '/m3/screening/queue?level=L1',
            false,
          )
        )
          .filter((q) => q.substanceId === substanceId && containsTag([q.title], st.key))
          .sort((a, b) => String(a.title).localeCompare(String(b.title)));
        const decisions: Json[] = [
          { l1Decision: 'not_relevant', notRelevantReason: 'animal_or_in_vitro_only' },
          { l1Decision: 'relevant_aggregate' },
          {
            l1Decision: 'potential_icsr',
            criteriaChecklist: [
              { patientIndex: 1, reporter: true, patient: true, product: true, reaction: true },
            ],
          },
        ];
        let screened = 0;
        for (const [i, d] of decisions.entries()) {
          const a = queue[i];
          if (!a) break;
          await pv.ok('POST', '/m3/screening', {
            articleId: a.articleId,
            substanceId,
            level: 'L1',
            rationale: 'SYNTHÉTIQUE — décision fictive',
            ...d,
          });
          screened++;
        }
        const aggregate = queue[1];
        if (aggregate) {
          await pv.ok('POST', `/m3/articles/${aggregate.articleId}/outcomes`, [
            {
              substanceId,
              type: 'asr_relevant',
              summary: enrichLabel(st.key, 'résultat fictif pertinent pour le RSA'),
            },
          ]);
        }
        return `active ; exécution Embase importée (4 articles), ${screened} triés, 1 résultat proposé`;
      },
    ),
  );
}

// ---------------------------------------------------------------------------------------------
// M4 : lots (import ERP), plaintes à tous les stades, ERS et rappel, pénuries, incidents RSD.
// ---------------------------------------------------------------------------------------------

/** JSON canonique (clés triées) : empreinte du lot d'import (même règle que l'API). */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

/** Mouvements de réception **fixes** (empreinte stable : un second dépôt rend le lot existant). */
function receiptRows(din: string): Json[] {
  return [
    {
      erp_movement_id: 'DEMO-ENRICH-MV-001',
      movement_type: 'receipt',
      occurred_at: '2026-11-05T14:00:00.000Z',
      din,
      lot_number: 'DEMO-ENRICH-L001',
      expiry_date: '2028-06-30',
      qty_units: 500,
    },
    {
      erp_movement_id: 'DEMO-ENRICH-MV-002',
      movement_type: 'receipt',
      occurred_at: '2026-11-06T14:00:00.000Z',
      din,
      lot_number: 'DEMO-ENRICH-L002',
      expiry_date: '2028-09-30',
      qty_units: 400,
    },
  ];
}

/** Identifiants des lots de démonstration (registre RSD des réceptions, export audité). */
async function demoLots(ctx: EnrichContext): Promise<Map<string, string>> {
  const cached = ctx.memo.get('m4:lots') as Map<string, string> | undefined;
  if (cached) return cached;
  const rsd = await ctx.as('qp_rsd');
  const reg = await rsd.ok<{ csv: string }>(
    'GET',
    '/m4/rsd/registers/receipts?from=2026-11-01&to=2026-11-30',
  );
  const lots = new Map<string, string>();
  for (const line of reg.csv.split('\n')) {
    const [mv, , , lotId] = line.split(',');
    if (mv?.startsWith('DEMO-ENRICH-MV-') && lotId) lots.set(mv.replace('MV', 'L'), lotId);
  }
  ctx.memo.set('m4:lots', lots);
  return lots;
}

type ComplaintStage = 'received' | 'triaged' | 'investigating' | 'monitor' | 'recall' | 'capa';

/** Réponses fictives des 11 sections (A1 à A11) de l'évaluation de la nécessité médicale. */
const MEDICAL_NECESSITY = {
  sections: Array.from({ length: 11 }, (_, i) => ({
    code: `A${i + 1}`,
    answer: 'SYNTHÉTIQUE — réponse fictive',
  })),
};

async function createComplaint(
  ctx: EnrichContext,
  c: {
    n: number;
    hoursAgo: number;
    category: string;
    channel: string;
    reporterType: string;
    stage: ComplaintStage;
    critical?: boolean;
  },
): Promise<string> {
  const qa = await ctx.as('qa');
  const product = ctx.product('Bio-Sémaglutide');
  const lots = await demoLots(ctx);
  const lotId =
    c.stage === 'recall' || c.stage === 'monitor' ? lots.get('DEMO-ENRICH-L-001') : undefined;
  const receivedAt = stampedInstant(ctx.now, c.hoursAgo, c.n);
  const key = `M4-PQ-${c.n}`;
  const created = await qa.ok('POST', '/m4/complaints', {
    receivedAt,
    channel: c.channel,
    reporterType: c.reporterType,
    productPresentationId: ctx.presentation('Bio-Sémaglutide').id,
    ...(lotId ? { lotId } : {}),
    category: c.category,
    description: enrichLabel(key, 'plainte fictive de démonstration'),
    hasAdverseEvent: false,
    ...(c.hoursAgo > 20
      ? { backdatedReason: enrichLabel(key, 'date de réception antérieure (démonstration)') }
      : {}),
  });
  const id = idOf(created, 'plainte');
  if (c.stage === 'received') return 'reçue (received)';
  await qa.ok('POST', `/m4/complaints/${id}/triage`, {
    category: c.category,
    hasAdverseEvent: false,
    rsdRelevant: false,
    critical: Boolean(c.critical),
  });
  if (c.stage === 'triaged') return `triée (${c.critical ? 'critique' : 'non critique'})`;
  const notice = await qa.upload(
    `${key}-avis.txt`,
    'text/plain',
    new TextEncoder().encode(enrichLabel(key, 'avis fictif au concédant\n')),
  );
  await qa.ok('POST', `/m4/complaints/${id}/licensor-notice`, {
    licensorPartnerId: product.licensorPartnerId,
    notifiedAt: isoIn(ctx.now, -Math.max(1, c.hoursAgo - 2)),
    attachmentId: notice,
  });
  if (c.stage === 'investigating') return 'enquête, concédant avisé (investigating)';
  if (c.stage === 'capa') {
    const answer = await qa.upload(
      `${key}-reponse.txt`,
      'text/plain',
      new TextEncoder().encode(enrichLabel(key, 'réponse fictive du concédant\n')),
    );
    await qa.ok('POST', `/m4/complaints/${id}/licensor-response`, {
      receivedAt: isoIn(ctx.now, -1),
      licensorReference: 'SYNTH-REF-001',
      attachmentId: answer,
      rootCause: 'SYNTHÉTIQUE — cause fictive',
    });
    await qa.ok('POST', `/m4/complaints/${id}/capa`, {
      rootCause: 'SYNTHÉTIQUE — cause fictive',
      capaRef: 'SYNTH-CAPA-001',
    });
    return 'réponse du concédant, CAPA (capa)';
  }
  const hha = await qa.ok('POST', '/m4/hha', {
    sourceType: 'complaint',
    sourceId: id,
    hazard: enrichLabel(key, 'danger fictif'),
    exposedPopulation: 'SYNTHÉTIQUE — population fictive',
    probability: c.stage === 'recall' ? 'medium' : 'low',
    severity: c.stage === 'recall' ? 'moderate' : 'minor',
    proposedClass: c.stage === 'recall' ? 'II' : 'III',
    medicalNecessity: MEDICAL_NECESSITY,
    shortageRisk: false,
  });
  const hhaId = idOf(hha, 'ERS');
  const decision: Json =
    c.stage === 'recall'
      ? {
          decision: 'recall',
          proposedClass: 'II',
          recall: {
            lotIds: [lots.get('DEMO-ENRICH-L-001') ?? lotId],
            levels: ['wholesaler', 'retail_pharmacy', 'hospital'],
            reason: enrichLabel(key, 'rappel fictif de démonstration'),
            problemIdentifiedAt: receivedAt,
            plannedStartAt: isoIn(ctx.now, 24),
            plannedEndAt: isoIn(ctx.now, 24 * 40),
            causesShortage: false,
            orderedByMinister: false,
          },
        }
      : { decision: 'monitor', proposedClass: 'III' };
  await signedCall(
    qa,
    `/m4/hha/${hhaId}/decide/challenge`,
    decision,
    `/m4/hha/${hhaId}/decide`,
    decision,
  );
  return c.stage === 'recall'
    ? 'ERS signée : rappel de classe II décidé (rapport initial à SC : M4-RAP-01)'
    : 'ERS signée : surveillance (sans rappel)';
}

interface RecallRow {
  id: string;
  status: string;
  reason: string;
  hcReports: { type: string; submissionId: string | null }[];
}

/** Rappel de classe II décidé par la plainte M4-PQ-7 (repère dans son motif). */
async function demoRecall(ctx: EnrichContext): Promise<RecallRow | undefined> {
  const rows = await listAll<RecallRow>(await ctx.as('qa'), '/m4/recalls', false);
  return rows.find((r) => containsTag([r.reason], 'M4-PQ-7'));
}

/**
 * Rapport initial (24 h, FRM-0356) du rappel : version de document approuvée (gabarit Biomed,
 * synthétique), puis `POST /m4/recalls/{id}/hc-reports` ; M4 la soumet à M6 sous son compte de
 * service (`svc_m4_supply`). M6 prépare la soumission en **mode paquet** (Santé Canada, courriel) :
 * rien n'est transmis, l'envoi reste manuel dans l'écran des soumissions.
 */
async function recallInitialReport(ctx: EnrichContext): Promise<string> {
  const recall = await demoRecall(ctx);
  if (!recall) throw new Error('rappel M4-PQ-7 introuvable (plainte M4-PQ-7 à créer d’abord)');
  const ra = await ctx.as('regulatory_affairs');
  const doc =
    (await approvedReportDocument(ctx)) ??
    (await createDocument(ctx, {
      author: 'regulatory_affairs',
      type: 'report',
      module: 'm4',
      title: enrichLabel('M4-RAP-01', 'FRM-0356 — rapport initial de rappel (24 h)'),
      text: enrichLabel('M4-RAP-01', 'rapport de rappel fictif (gabarit Biomed FRM-0356)'),
      stage: 'signed',
      signaturePlanOverride: [{ order: 1, meaning: 'approved', assigneeRole: 'qa' }],
    }));
  const out = await ra.ok<{ submissionId: string }>('POST', `/m4/recalls/${recall.id}/hc-reports`, {
    type: 'initial_24h',
    documentVersionId: doc.versionId,
  });
  return `rapport ${doc.status}, soumission M6 ${out.submissionId.slice(0, 8)}… (mode paquet, aucun envoi)`;
}

/** Document du rapport déjà approuvé (reprise après un échec de la soumission). */
async function approvedReportDocument(
  ctx: EnrichContext,
): Promise<{ versionId: string; status: string } | undefined> {
  const ra = await ctx.as('regulatory_affairs');
  const rows = await listAll<{ id: string }>(
    ra,
    `/m0/documents?q=${encodeURIComponent('DEMO-ENRICH')}`,
  );
  for (const row of rows.filter((r) => containsTag([r], 'M4-RAP-01'))) {
    const v = (await ra.ok<DocView>('GET', `/m0/documents/${row.id}`)).currentVersion;
    if (v.status === 'approved' || v.status === 'signed') {
      return { versionId: v.id, status: v.status };
    }
  }
  return undefined;
}

interface ShortageRow {
  id: string;
  status: string;
  reasonFr: string | null;
  updates: { id: string; changeType: string; postedAt: string | null }[];
}

/** Pénurie de démonstration repérée par sa clé (motif). */
async function demoShortage(ctx: EnrichContext, key: string): Promise<ShortageRow | undefined> {
  const rows = await listAll<ShortageRow>(
    await ctx.as('regulatory_affairs'),
    '/m4/shortages',
    false,
  );
  return rows.find((r) => containsTag([r.reasonFr], key));
}

/** Capture fictive de l'affichage HPS téléversée (`POST /m0/files`) : identifiant du fichier. */
function hpsCapture(ra: HttpSession, name: string): Promise<string> {
  return ra.upload(
    `${name}.txt`,
    'text/plain',
    new TextEncoder().encode(
      enrichLabel('M4-PEN-03', `capture fictive de l’affichage HPS (${name})\n`),
    ),
  );
}

/**
 * Pénurie réelle publiée sur le site des pénuries (n° HPS fictif, capture téléversée : M4 en crée
 * la pièce jointe), puis fin constatée et affichée : `resolved`. Reprend au stade atteint.
 */
async function resolvedShortage(ctx: EnrichContext): Promise<string> {
  const key = 'M4-PEN-03';
  const ra = await ctx.as('regulatory_affairs');
  let s = await demoShortage(ctx, key);
  if (!s) {
    const created = await ra.ok('POST', '/m4/shortages', {
      productPresentationId: ctx.presentation('Bio-Méthylphénidate', 1).id,
      determinedAt: isoIn(ctx.now, -72),
      actualStartDate: isoDate(ctx.now, -3),
      estimatedEndDate: isoDate(ctx.now, 30),
      reasonFr: enrichLabel(key, 'bris d’équipement fictif'),
      reasonEn: 'SYNTHETIC — DEMO-ENRICH M4-PEN-03 — fictitious equipment failure',
    });
    s = {
      id: idOf(created, 'pénurie'),
      status: String(created.status),
      reasonFr: null,
      updates: [],
    };
  }
  if (s.status === 'confirmed') {
    await ra.ok('POST', `/m4/shortages/${s.id}/posting`, {
      hpsReportId: 'SYNTH-HPS-0003',
      postedAt: isoIn(ctx.now, -48),
      postingEvidenceId: await hpsCapture(ra, `${key}-affichage`),
    });
  }
  const view = await ra.ok<ShortageRow>('GET', `/m4/shortages/${s.id}`);
  if (view.status === 'resolved') return 'résolue (resolved)';
  let end = view.updates.find((u) => u.changeType === 'resolved');
  if (!end) {
    const created = await ra.ok('POST', `/m4/shortages/${s.id}/updates`, {
      changeType: 'resolved',
      changeIdentifiedAt: isoIn(ctx.now, -2),
      actualEndDate: isoDate(ctx.now, 0),
    });
    end = { id: idOf(created, 'mise à jour'), changeType: 'resolved', postedAt: null };
  }
  if (!end.postedAt) {
    await ra.ok('POST', `/m4/shortages/${s.id}/updates/${end.id}/posting`, {
      postedAt: isoIn(ctx.now, -1),
      postingEvidenceId: await hpsCapture(ra, `${key}-fin`),
    });
  }
  return 'publiée (HPS fictif, pièce jointe), puis résolue (resolved)';
}

function m4Items(): EnrichItem[] {
  const items: EnrichItem[] = [
    {
      key: 'M4-LOTS',
      module: 'M4',
      label: 'lots fictifs DEMO-ENRICH-L001/L002 (import ERP de réceptions)',
      async exists(ctx) {
        return (await demoLots(ctx)).size >= 2;
      },
      async run(ctx) {
        const qa = await ctx.as('qa');
        const din = ctx.presentation('Bio-Sémaglutide').din;
        if (!din) throw new Error('présentation sans DIN');
        const rows = receiptRows(din);
        const batch = await qa.ok('POST', '/m4/imports', {
          kind: 'stock_movements',
          schemaVersion: 'm4-import/1.0',
          periodStart: '2026-11-01',
          periodEnd: '2026-11-30',
          periodClosed: true,
          sha256: createHash('sha256').update(canonicalJson(rows)).digest('hex'),
          rows,
        });
        if (batch.status !== 'accepted') {
          await qa.ok('POST', `/m4/imports/${idOf(batch, 'import')}/accept`, {
            reason: enrichLabel('M4-LOTS', 'import fictif'),
          });
        }
        ctx.memo.delete('m4:lots');
        return `${(await demoLots(ctx)).size} lots`;
      },
    },
  ];
  const complaints: Parameters<typeof createComplaint>[1][] = [
    {
      n: 1,
      hoursAgo: 2,
      category: 'packaging',
      channel: 'email',
      reporterType: 'pharmacist',
      stage: 'received',
    },
    {
      n: 2,
      hoursAgo: 6,
      category: 'labelling',
      channel: 'web',
      reporterType: 'hcp',
      stage: 'received',
    },
    {
      n: 3,
      hoursAgo: 30,
      category: 'missing_or_short_shipment',
      channel: 'wholesaler',
      reporterType: 'wholesaler',
      stage: 'triaged',
    },
    {
      n: 4,
      hoursAgo: 52,
      category: 'temperature_excursion',
      channel: 'phone',
      reporterType: 'hospital',
      stage: 'investigating',
    },
    {
      n: 5,
      hoursAgo: 75,
      category: 'stability',
      channel: 'licensor',
      reporterType: 'other',
      stage: 'capa',
    },
    {
      n: 6,
      hoursAgo: 28,
      category: 'quality_defect',
      channel: 'phone',
      reporterType: 'pharmacist',
      stage: 'monitor',
      critical: true,
    },
    {
      n: 7,
      hoursAgo: 26,
      category: 'foreign_matter',
      channel: 'phone',
      reporterType: 'hospital',
      stage: 'recall',
      critical: true,
    },
  ];
  for (const c of complaints) {
    items.push({
      key: `M4-PQ-${c.n}`,
      module: 'M4',
      label: `plainte ${c.category} (${c.stage})`,
      async exists(ctx) {
        let rows = ctx.memo.get('m4:complaints') as { receivedAt?: string }[] | undefined;
        if (!rows) {
          rows = await listAll(await ctx.as('qa'), '/m4/complaints', false);
          ctx.memo.set('m4:complaints', rows);
        }
        return rows.some((r) => hasStamp(r.receivedAt, c.n));
      },
      run: (ctx) => createComplaint(ctx, c),
    });
  }

  items.push({
    key: 'M4-RAP-01',
    module: 'M4',
    label: 'rapport initial (24 h) du rappel M4-PQ-7 soumis à M6',
    async exists(ctx) {
      const recall = await demoRecall(ctx);
      return Boolean(recall?.hcReports.some((r) => r.type === 'initial_24h' && r.submissionId));
    },
    run: recallInitialReport,
  });

  const shortageList = { account: 'regulatory_affairs', path: '/m4/shortages', paged: false };
  items.push(
    tagged('M4', 'M4-PEN-01', 'pénurie anticipée', shortageList, async (ctx) => {
      const ra = await ctx.as('regulatory_affairs');
      await ra.ok('POST', '/m4/shortages', {
        productPresentationId: ctx.presentation('Bio-Méthylphénidate', 1).id,
        determinedAt: isoIn(ctx.now, -1),
        anticipatedStartDate: isoDate(ctx.now, 45),
        estimatedEndDate: isoDate(ctx.now, 120),
        reasonFr: enrichLabel('M4-PEN-01', 'retard fictif de fabrication'),
        reasonEn: 'SYNTHETIC — DEMO-ENRICH M4-PEN-01 — fictitious manufacturing delay',
      });
      return 'anticipée (déclaration à publier)';
    }),
    tagged('M4', 'M4-PEN-02', 'pénurie réelle à publier', shortageList, async (ctx) => {
      const ra = await ctx.as('regulatory_affairs');
      await ra.ok('POST', '/m4/shortages', {
        productPresentationId: ctx.presentation('Bio-Sémaglutide').id,
        determinedAt: isoIn(ctx.now, -3),
        actualStartDate: isoDate(ctx.now, -1),
        estimatedEndDate: isoDate(ctx.now, 60),
        reasonFr: enrichLabel('M4-PEN-02', 'demande accrue fictive'),
        reasonEn: 'SYNTHETIC — DEMO-ENRICH M4-PEN-02 — fictitious demand increase',
      });
      return 'réelle (confirmed), publication HPS à faire';
    }),
  );
  items.push({
    key: 'M4-PEN-03',
    module: 'M4',
    label: 'pénurie réelle publiée (HPS) puis résolue',
    async exists(ctx) {
      return (await demoShortage(ctx, 'M4-PEN-03'))?.status === 'resolved';
    },
    run: resolvedShortage,
  });

  const rsdList = { account: 'qp_rsd', path: '/m4/rsd/incidents', paged: false };
  items.push(
    tagged('M4', 'M4-RSD-01', 'incident RSD : vol (police avisée)', rsdList, async (ctx) => {
      const rsd = await ctx.as('qp_rsd');
      const inc = await rsd.ok('POST', '/m4/rsd/incidents', {
        facilityLicenceId: DEV_FACILITY_LICENCE,
        knowledgeAt: isoIn(ctx.now, -5),
        type: 'theft',
        description: enrichLabel('M4-RSD-01', 'vol fictif à l’entrepôt'),
        lines: [{ substanceId: ctx.substance('méthylphénidate').id, qtyUnits: 30 }],
        backdatedReason: enrichLabel('M4-RSD-01', 'connaissance antérieure (démonstration)'),
      });
      const id = idOf(inc, 'incident');
      await rsd.ok('POST', `/m4/rsd/incidents/${id}/qualify`, {
        type: 'theft',
        explanation: 'SYNTHÉTIQUE — explication fictive',
      });
      await rsd.ok('POST', `/m4/rsd/incidents/${id}/police-report`, {
        policeService: 'SYNTHÉTIQUE — service de police fictif',
        policeFileNumber: 'SYNTH-POL-0001',
        reportedAt: isoIn(ctx.now, -3),
      });
      return 'qualifié (vol), police avisée ; rapport au ministre (72 h) à faire';
    }),
    tagged(
      'M4',
      'M4-RSD-02',
      'incident RSD : perte inexpliquée (détectée)',
      rsdList,
      async (ctx) => {
        const rsd = await ctx.as('qp_rsd');
        await rsd.ok('POST', '/m4/rsd/incidents', {
          facilityLicenceId: DEV_FACILITY_LICENCE,
          knowledgeAt: isoIn(ctx.now, -0.5),
          type: 'unexplained_loss',
          description: enrichLabel('M4-RSD-02', 'écart d’inventaire fictif'),
          lines: [{ substanceId: ctx.substance('méthylphénidate').id, qtyUnits: 12 }],
        });
        return 'détecté (échéances police 24 h et ministre 72 h)';
      },
    ),
  );
  return items;
}

/** Licence RSD d'installation synthétique (`seed/synthetic-cross`). */
const DEV_FACILITY_LICENCE = '019acb00-0000-7000-9000-0000000a4f01';

// ---------------------------------------------------------------------------------------------
// M5 : autorisations à plusieurs stades, veille.
// ---------------------------------------------------------------------------------------------

function m5Items(): EnrichItem[] {
  const auths: {
    key: string;
    subtype: string;
    product: string;
    authority: string;
    scenario: string;
    events: string[];
    days: number;
  }[] = [
    {
      key: 'M5-AUT-01',
      subtype: 'din_application_div1',
      product: 'Bio-Testostérone',
      authority: 'HC_PDD',
      scenario: 'A',
      events: [],
      days: 60,
    },
    {
      key: 'M5-AUT-02',
      subtype: 'ands',
      product: 'Bio-Buprénorphine',
      authority: 'HC_PDD',
      scenario: 'B',
      events: ['start'],
      days: 25,
    },
    {
      key: 'M5-AUT-03',
      subtype: 'ands',
      product: 'Bio-Sémaglutide',
      authority: 'HC_PDD',
      scenario: 'B',
      events: ['start', 'submit', 'acknowledge'],
      days: -20,
    },
    {
      key: 'M5-AUT-04',
      subtype: 'ramq_listing',
      product: 'Bio-Méthylphénidate',
      authority: 'RAMQ',
      scenario: 'A',
      events: ['start', 'submit'],
      days: -5,
    },
  ];
  const items: EnrichItem[] = auths.map((a) =>
    tagged(
      'M5',
      a.key,
      `autorisation ${a.subtype}`,
      { account: 'regulatory_affairs', path: '/m5/authorizations' },
      async (ctx) => {
        const ra = await ctx.as('regulatory_affairs');
        const product = ctx.product(a.product);
        const created = await ra.ok('POST', '/m5/authorizations', {
          subtype: a.subtype,
          productIds: [product.id],
          presentationIds: [ctx.presentation(a.product).id],
          scenario: a.scenario,
          authority: a.authority,
          plannedSubmissionAt: isoIn(ctx.now, a.days * 24),
          notes: enrichLabel(a.key, 'dossier fictif de démonstration'),
        });
        let status = String(created.status);
        for (const event of a.events) {
          const r = await ra.ok(
            'POST',
            `/m5/authorizations/${idOf(created, 'autorisation')}/transitions`,
            { event },
          );
          status = String(r.status);
        }
        return status;
      },
    ),
  );
  items.push(
    tagged(
      'M5',
      'M5-VEI-01',
      'veille : molécule surveillée',
      { account: 'regulatory_affairs', path: '/m5/watchlist', paged: false },
      async (ctx) => {
        const ra = await ctx.as('regulatory_affairs');
        await ra.ok('POST', '/m5/watchlist', {
          kind: 'ingredient',
          value: 'semaglutide',
          label: enrichLabel('M5-VEI-01', 'sémaglutide (molécule Biomed)'),
          substanceId: ctx.substance('sémaglutide').id,
          role: 'our_molecule',
        });
        return 'active';
      },
    ),
  );
  return items;
}

// ---------------------------------------------------------------------------------------------
// M7 : changements (brouillon → approuvé et signé), déviations (jusqu'à `capa_required`), CAPA.
// Signatures `approved` par les défis de M7 (`POST /m7/<entité>/{id}/sign-challenge`,
// instantané calculé par l'API, DC-M0-ESIGN).
// ---------------------------------------------------------------------------------------------

function m7Items(): EnrichItem[] {
  const changes: {
    key: string;
    title: string;
    category: string;
    stage: 'draft' | 'impact_assessment' | 'pending_approval' | 'approved';
  }[] = [
    {
      key: 'M7-CHG-01',
      title: 'ajout d’un filtre à la liste des cas',
      category: 'minor',
      stage: 'draft',
    },
    {
      key: 'M7-CHG-02',
      title: 'mise à jour du gabarit de RSA',
      category: 'major',
      stage: 'impact_assessment',
    },
    {
      key: 'M7-CHG-03',
      title: 'nouvelle règle d’échéance M4',
      category: 'configuration',
      stage: 'pending_approval',
    },
    {
      key: 'M7-CHG-04',
      title: 'libellé d’aide sur l’écran des échéances',
      category: 'minor',
      stage: 'approved',
    },
  ];
  const items: EnrichItem[] = changes.map((c) =>
    tagged(
      'M7',
      c.key,
      `changement (${c.stage})`,
      { account: 'qa', path: '/m7/changes', paged: false },
      async (ctx) => {
        const qa = await ctx.as('qa');
        // Le demandeur ne peut pas approuver sa propre demande (`self_approval`) : le changement
        // approuvé est demandé par pv_specialist, puis évalué et signé par l'AQ.
        const requester = c.stage === 'approved' ? await ctx.as('pv_specialist') : qa;
        const created = await requester.ok('POST', '/m7/changes', {
          title: enrichLabel(c.key, c.title),
          description: 'SYNTHÉTIQUE — description fictive',
          reason: 'SYNTHÉTIQUE — demande fictive des utilisateurs',
          category: c.category,
        });
        if (c.stage === 'draft') return 'brouillon (draft)';
        const id = idOf(created, 'changement');
        await requester.ok('POST', `/m7/changes/${id}/submit`, {});
        await qa.ok('POST', `/m7/changes/${id}/impact`, {
          changedPaths: ['apps/web/app/fictif-demo.tsx'],
        });
        if (c.stage === 'impact_assessment') return 'analyse d’impact (impact_assessment)';
        await qa.ok('POST', `/m7/changes/${id}/submit`, {});
        if (c.stage === 'pending_approval') return 'en approbation (pending_approval)';
        // Aucun REQ PV, RSD ni RP touché : seule l'AQ approuve (signature `approved`).
        const approved = await signedCall<{ status?: string }>(
          qa,
          `/m7/changes/${id}/sign-challenge`,
          {},
          `/m7/changes/${id}/approve`,
          {},
        );
        return `approuvé et signé (${approved.status ?? '?'})`;
      },
    ),
  );
  const deviations: {
    key: string;
    text: string;
    source: string;
    hoursAgo: number;
    investigate?: string;
    /** Conclusion signée de l'enquête (`capa_required`). */
    conclude?: boolean;
  }[] = [
    {
      key: 'M7-DEV-01',
      text: 'saisie tardive d’un cas (délai interne dépassé)',
      source: 'process',
      hoursAgo: 72,
      investigate: 'file de saisie fictive non surveillée la fin de semaine',
    },
    {
      key: 'M7-DEV-02',
      text: 'indisponibilité fictive du portail de soumission',
      source: 'system_incident',
      hoursAgo: 30,
    },
    { key: 'M7-DEV-03', text: 'écart d’audit interne fictif', source: 'audit', hoursAgo: 8 },
    {
      key: 'M7-DEV-04',
      text: 'échéance interne d’un rappel fictif suivie hors système',
      source: 'process',
      hoursAgo: 120,
      investigate: 'tableau de suivi fictif tenu hors BioVigil, sans revue',
      conclude: true,
    },
  ];
  for (const d of deviations) {
    items.push(
      tagged(
        'M7',
        d.key,
        `déviation ${d.source}`,
        { account: 'qa', path: '/m7/deviations', paged: false },
        async (ctx) => {
          const qa = await ctx.as('qa');
          const dev = await qa.ok('POST', '/m7/deviations', {
            planned: false,
            source: d.source,
            description: enrichLabel(d.key, d.text),
            detectedAt: isoIn(ctx.now, -d.hoursAgo),
            ownerId: await ctx.userId('qa'),
          });
          if (!d.investigate) return 'ouverte (enquête de 30 jours)';
          const id = idOf(dev, 'déviation');
          const investigation = {
            rootCause: enrichLabel(d.key, d.investigate),
            systemic: d.conclude === true,
          };
          await qa.ok('PATCH', `/m7/deviations/${id}`, {
            status: 'under_investigation',
            ...investigation,
          });
          if (!d.conclude) return 'en enquête (under_investigation), cause fondamentale saisie';
          // Conclusion signée : le défi porte sur l'enquête telle qu'elle sera enregistrée.
          const challenge = await qa.ok<{ challengeId: string; reauthUrl: string }>(
            'POST',
            `/m7/deviations/${id}/sign-challenge`,
            { decision: 'capa_required', ...investigation },
          );
          await qa.ok('PATCH', `/m7/deviations/${id}`, {
            status: 'capa_required',
            ...investigation,
            esign: await qa.esignProof(challenge),
          });
          return 'CAPA requise (capa_required), conclusion signée';
        },
      ),
    );
  }
  // CAPA issue de M7-DEV-04 (`capa_required`) : plan approuvé et signé (`planned` → `in_progress`).
  // L'échéance `M7_CAPA_PLAN` est planifiée par l'API (jour 0 : ouverture de la CAPA).
  items.push(
    tagged(
      'M7',
      'M7-CAPA-01',
      'CAPA issue d’une déviation',
      { account: 'qa', path: '/m7/capas', paged: false },
      async (ctx) => {
        const qa = await ctx.as('qa');
        const deviations = await listAll<{ id: string; status: string; description?: string }>(
          qa,
          '/m7/deviations',
          false,
        );
        const source = deviations.find((x) => containsTag([x], 'M7-DEV-04'));
        if (!source || source.status !== 'capa_required') {
          throw new Error('déviation M7-DEV-04 absente ou pas à « capa_required »');
        }
        const capa = await qa.ok('POST', '/m7/capas', {
          sourceType: 'deviation',
          sourceId: source.id,
          actionType: 'corrective',
          description: enrichLabel('M7-CAPA-01', 'intégrer le suivi des échéances à BioVigil'),
          ownerId: await ctx.userId('qa'),
          dueAt: isoIn(ctx.now, 24 * 30),
          effectivenessCriteria: 'SYNTHÉTIQUE — aucune échéance suivie hors système sur 3 mois',
        });
        const id = idOf(capa, 'CAPA');
        const challenge = await qa.ok<{ challengeId: string; reauthUrl: string }>(
          'POST',
          `/m7/capas/${id}/sign-challenge`,
          { decision: 'in_progress' },
        );
        await qa.ok('PATCH', `/m7/capas/${id}`, {
          status: 'in_progress',
          esign: await qa.esignProof(challenge),
        });
        return 'plan approuvé et signé (in_progress)';
      },
    ),
  );
  return items;
}

/** Tous les éléments, dans l'ordre d'exécution. */
export function enrichItems(): EnrichItem[] {
  return [
    ...aiFlagItems(),
    ...m6Items(),
    ...m0Items(),
    ...m1Items(),
    ...m2Items(),
    ...m3Items(),
    ...m4Items(),
    ...m5Items(),
    ...m7Items(),
  ];
}
