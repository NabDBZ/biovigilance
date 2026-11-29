/**
 * Scénarios réutilisables des tests de M3 (données synthétiques) : signature e-sign, stratégie
 * approuvée et active, etc.
 *
 * @packageDocumentation
 */
import type {
  EsignProof,
  IsoDate,
  RequestContext,
  SignatureChallenge,
  UUID,
} from '@biovigil/contracts';
import type { FakePubmedRecord } from '../connectors/pubmed/fake.js';
import { SYNTH_SOURCES, type M3TestBed } from './setup.js';

/** Preuve e-sign d'un défi (jeton OIDC frais avec MFA, simulé). */
export function proofFor(
  t: M3TestBed,
  ctx: RequestContext,
  challenge: SignatureChallenge,
): EsignProof {
  const nonce = t.biz.esign.nonceOf(challenge.challengeId);
  const idToken = t.biz.oidc.issueIdToken({ sub: ctx.actor.id, nonce: nonce ?? '' });
  return { challengeId: challenge.challengeId, idToken };
}

/** Termes complets (catégories obligatoires). */
export function fullTerms(inn: string) {
  return [
    { category: 'inn', value: inn },
    { category: 'indexed_term', value: `"${inn}"[MeSH]` },
    { category: 'brand_name', value: `Bio-${inn}` },
    { category: 'drug_class', value: 'Synthetic class' },
  ];
}

/** Brouillon complet prêt à soumettre (requêtes PubMed et Embase). */
export async function draftStrategy(
  t: M3TestBed,
  substanceId: UUID,
  opts: {
    inn?: string;
    effectiveFrom?: IsoDate;
    frequencyDays?: number;
    justification?: string;
    author?: RequestContext;
  } = {},
) {
  const author = opts.author ?? t.as('pv_specialist', 'auteur');
  const inn = opts.inn ?? 'synthetine';
  const s = await t.strategies.create(author, { substanceId });
  const id = s.strategy.id;
  await t.strategies.patch(author, id, {
    relevanceCriteria: 'SYNTH critères de pertinence',
    effectiveFrom: opts.effectiveFrom ?? '2027-01-01',
    ...(opts.frequencyDays ? { frequencyDays: opts.frequencyDays } : {}),
    ...(opts.justification ? { riskJustification: opts.justification } : {}),
  });
  await t.strategies.putTerms(author, id, fullTerms(inn));
  const embase = await t.store.get('sources', SYNTH_SOURCES.embase);
  await t.strategies.putQueries(author, id, [
    { sourceId: SYNTH_SOURCES.pubmed, queryText: `${inn}[tiab]` },
    ...(embase?.active ? [{ sourceId: SYNTH_SOURCES.embase, queryText: `'${inn}'/exp` }] : []),
  ]);
  return { id, author };
}

/** Stratégie soumise puis approuvée par un `pv_head` (active si `effectiveFrom` ≤ aujourd'hui). */
export async function approvedStrategy(
  t: M3TestBed,
  substanceId: UUID,
  opts: Parameters<typeof draftStrategy>[2] = {},
) {
  const { id, author } = await draftStrategy(t, substanceId, opts);
  await t.strategies.submit(author, id);
  const head = t.as('pv_head', 'chef');
  const ch = await t.strategies.signChallenge(head, id);
  const b = await t.strategies.approve(head, id, { esign: proofFor(t, head, ch) });
  return { ...b, author, head };
}

/** Désactive Embase (stratégies PubMed seulement, tests de couverture). */
export async function pubmedOnly(t: M3TestBed) {
  const embase = await t.store.get('sources', SYNTH_SOURCES.embase);
  if (!embase) return;
  await t.core.transactions.run(t.core.ctx, (tctx) =>
    t.store.update(tctx, 'sources', { ...embase, active: false }),
  );
}

/** Avance l'horloge au jour HE donné, 02 h HE (heure de planification). */
export function at(t: M3TestBed, date: string) {
  t.clock.set(new Date(`${date}T07:00:00Z`));
}

/** Notice PubMed synthétique. */
export function synthRecord(
  pmid: string,
  edat: string,
  extra: Partial<FakePubmedRecord> = {},
): FakePubmedRecord {
  return {
    pmid,
    title: `Synthetic article ${pmid}`,
    abstract: 'Synthetic abstract for testing only.',
    authors: [{ last: `Auteur${pmid.slice(-3)}`, fore: 'Synth' }],
    pubYear: Number(edat.slice(0, 4)),
    edat,
    ...extra,
  };
}
