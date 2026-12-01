/**
 * API agrégée des cas (lot M1-32, DC-M2-03, consommée par M2 et M8) et métriques du sommaire
 * annuel (§9.11), recherche des cas de littérature (DC-M3-02). **Aucune PII** : identifiants,
 * codes, dates, booléens et comptes seulement ; les champs chiffrés ne sont jamais lus.
 *
 * Reproductibilité (`asOf`) : seule la dernière version **verrouillée** (`lockedAt ≤ asOf`) d'un
 * cas créé avant `asOf` est retenue ; un cas sans version verrouillée à `asOf` est exclu. Le
 * même `asOf` donne donc le même résultat, quelles que soient les écritures ultérieures (les
 * versions verrouillées sont immuables). Annulation : `nullified` si `nullifiedAt ≤ asOf`.
 *
 * @packageDocumentation
 */
import type { IsoInstant, RequestContext, UUID } from '@biovigil/contracts';
import {
  aggregateCasesQuerySchema,
  annualSummaryQuerySchema,
  isLiteratureCaseSearchQueryComplete,
  literatureCaseSearchQuerySchema,
  type AggregateCase,
} from '@biovigil/contracts/m1';
import type { z } from 'zod';
import { fail, parseInput, type M1Platform } from '../common/platform.js';
import { torontoIsoDate } from '../common/time.js';
import type { CaseRecord, VersionRecord, VersionSections } from '../store/model.js';
import type { IcsrRepository } from '../store/repository.js';

/** Substances d'un produit (référentiel de M0) ; absent : filtre par substance refusé. */
export type ProductSubstanceResolver = (productId: UUID) => Promise<readonly UUID[]>;

const SERIOUS_FLAGS = [
  ['seriousDeath', 'death'],
  ['seriousLifeThreat', 'life_threatening'],
  ['seriousHospital', 'hospitalization'],
  ['seriousDisability', 'disability'],
  ['seriousCongenital', 'congenital_anomaly'],
  ['seriousOtherMedical', 'other_medically_important'],
] as const;

/** Gravité de l'évolution (la pire retenue pour le cas). */
const OUTCOME_RANK = [
  'unknown',
  'recovered',
  'recovering',
  'recovered_with_sequelae',
  'not_recovered',
  'fatal',
] as const;

/** Taille maximale d'une page (contrat). */
const MAX_PAGE = 200;

/** Ligne agrégée d'une version verrouillée (sans PII). */
export function aggregateRow(
  c: CaseRecord,
  v: VersionRecord,
  s: VersionSections,
  asOf: string,
): AggregateCase {
  const criteria = new Set<string>();
  for (const r of s.reactions) {
    for (const [flag, code] of SERIOUS_FLAGS) if (r[flag]) criteria.add(code);
  }
  const outcome = s.reactions
    .map((r) => r.outcome)
    .reduce<string>(
      (worst, o) =>
        OUTCOME_RANK.indexOf(o as never) > OUTCOME_RANK.indexOf(worst as never) ? o : worst,
      'unknown',
    );
  const expectedness =
    s.expectedness.length === 0
      ? 'not_assessed'
      : s.expectedness.some((e) => !e.expected)
        ? 'unexpected'
        : 'expected';
  const suspects = s.products.filter((p) => p.role === 'suspect' || p.role === 'interacting');
  const pts = new Map<number, { ptCode: number; socCode: number; meddraVersion: string }>();
  for (const r of s.reactions) {
    if (r.ptCode && r.primarySocCode) {
      pts.set(r.ptCode, {
        ptCode: r.ptCode,
        socCode: r.primarySocCode,
        meddraVersion: r.meddraVersion,
      });
    }
  }
  const day0 = v.day0At ?? c.day0At;
  return {
    caseId: c.id,
    versionNo: v.versionNo,
    receivedAt: c.initialReceiptAt,
    day0: torontoIsoDate(day0),
    ...(c.occurrenceCountry ? { country: c.occurrenceCountry } : {}),
    sourceType: c.reportType,
    sourceNature: c.sourceNature,
    serious: criteria.size > 0,
    seriousnessCriteria: [...criteria] as AggregateCase['seriousnessCriteria'],
    expectedness,
    outcome: outcome as AggregateCase['outcome'],
    ...(s.patient?.ageGroup ? { ageGroup: s.patient.ageGroup } : {}),
    sex: s.patient?.sex ?? 'unknown',
    pts: [...pts.values()].sort((a, b) => a.ptCode - b.ptCode),
    specialSituations: [...new Set(s.flags.map((f) => f.situation))].sort(),
    suspectPresentationIds: [
      ...new Set(suspects.map((p) => p.productPresentationId).filter((x): x is UUID => !!x)),
    ].sort(),
    suspectProductIds: [
      ...new Set(suspects.map((p) => p.productId).filter((x): x is UUID => !!x)),
    ].sort(),
    nullified: Boolean(c.nullifiedAt && c.nullifiedAt <= asOf),
  } as AggregateCase;
}

/** Service de lecture agrégée de M1. */
export class AggregateService {
  constructor(
    private readonly p: M1Platform,
    private readonly repo: IcsrRepository,
    private readonly substancesOf?: ProductSubstanceResolver,
  ) {}

  /** Lignes reproductibles à `asOf` sur la période de réception (HE), triées par `caseId`. */
  private async rows(q: {
    receivedFrom: string;
    receivedTo: string;
    asOf: string;
    substanceId?: string;
    productId?: string;
  }): Promise<AggregateCase[]> {
    if (q.receivedFrom > q.receivedTo) fail('VALIDATION', 'aggregate_period_inverted');
    if (q.substanceId && !this.substancesOf) {
      fail('INVALID_STATE', 'aggregate_substance_filter_unavailable');
    }
    const out: AggregateCase[] = [];
    for (const c of await this.repo.listCases({ limit: 1_000_000 })) {
      if (c.createdAt > q.asOf) continue;
      const received = torontoIsoDate(c.initialReceiptAt);
      if (received < q.receivedFrom || received > q.receivedTo) continue;
      const locked = (await this.repo.listVersions(c.id))
        .filter((v) => v.lockedAt && v.lockedAt <= q.asOf)
        .sort((a, b) => b.versionNo - a.versionNo)[0];
      if (!locked) continue;
      const row = aggregateRow(c, locked, await this.repo.getSections(locked.id), q.asOf);
      if (q.productId && !row.suspectProductIds.includes(q.productId as UUID)) continue;
      if (q.substanceId && this.substancesOf) {
        let hit = false;
        for (const pid of row.suspectProductIds) {
          if ((await this.substancesOf(pid)).includes(q.substanceId as UUID)) hit = true;
        }
        if (!hit) continue;
      }
      out.push(row);
    }
    return out.sort((a, b) => a.caseId.localeCompare(b.caseId));
  }

  /** `GET /aggregate/cases` (pagination par curseur : dernier `caseId` servi). */
  async cases(ctx: RequestContext, raw: unknown) {
    await this.p.authz.assert(ctx, 'm1.aggregate.read');
    const q = parseInput(aggregateCasesQuerySchema, raw);
    const all = await this.rows(q);
    const from = q.cursor ? all.findIndex((r) => r.caseId > (q.cursor as string)) : 0;
    const start = from < 0 ? all.length : from;
    const limit = Math.min(q.limit ?? MAX_PAGE, MAX_PAGE);
    const items = all.slice(start, start + limit);
    const last = items.at(-1);
    return {
      asOf: q.asOf,
      receivedFrom: q.receivedFrom,
      receivedTo: q.receivedTo,
      items,
      ...(last && start + limit < all.length ? { nextCursor: last.caseId } : {}),
      total: all.length,
    };
  }

  /** `GET /metrics/annual-summary` : comptes sur la période (gel à l'instant de l'appel). */
  async annualSummary(ctx: RequestContext, raw: unknown) {
    await this.p.authz.assert(ctx, 'm1.metrics.read');
    const q = parseInput(annualSummaryQuerySchema, raw);
    const asOf = this.p.clock.now().toISOString() as IsoInstant;
    const rows = await this.rows({
      receivedFrom: q.from,
      receivedTo: q.to,
      asOf,
      ...(q.productId ? { productId: q.productId } : {}),
    });
    const live = rows.filter((r) => !r.nullified);
    const count = <K extends string | number>(keys: (r: AggregateCase) => K[]) => {
      const m = new Map<K, number>();
      for (const r of live) for (const k of new Set(keys(r))) m.set(k, (m.get(k) ?? 0) + 1);
      return [...m.entries()]
        .map(([key, n]) => ({ key, count: n }))
        .sort((a, b) => String(a.key).localeCompare(String(b.key)));
    };
    return {
      from: q.from,
      to: q.to,
      asOf,
      total: live.length,
      byProduct: count((r) => r.suspectProductIds),
      byPresentation: count((r) => r.suspectPresentationIds),
      bySeriousness: count((r) => [r.serious ? 'serious' : 'non_serious']),
      byExpectedness: count((r) => [r.expectedness]),
      bySource: count((r) => [r.sourceType]),
      byCountry: count((r) => (r.country ? [r.country] : [])),
      bySoc: count((r) => r.pts.map((p) => p.socCode)),
      byPt: count((r) => r.pts.map((p) => p.ptCode)),
      bySpecialSituation: count((r) => r.specialSituations),
    };
  }

  /**
   * `GET /cases/search` (DC-M3-02) : cas de littérature par DOI (exact, insensible à la casse) ou
   * PMID (référence `PMID <n>` de la citation, ou `pmid` conservé). Sans PII.
   */
  async searchLiterature(ctx: RequestContext, raw: unknown) {
    await this.p.authz.assert(ctx, 'm1.literature_case.search');
    const q: z.infer<typeof literatureCaseSearchQuerySchema> = parseInput(
      literatureCaseSearchQuerySchema,
      raw,
    );
    if (!isLiteratureCaseSearchQueryComplete(q)) fail('VALIDATION', 'search_identifier_required');
    const out: { caseId: UUID; caseNumber: string; literaturePatientIndex: string }[] = [];
    for (const c of await this.repo.listCases({ limit: 1_000_000 })) {
      if (!c.currentVersionId) continue;
      const s = await this.repo.getSections(c.currentVersionId);
      const ref = s.literatureRefs.find((r) => {
        const pmid = (r as { pmid?: string }).pmid;
        return (
          (q.doi && r.doi?.toLowerCase() === q.doi.toLowerCase()) ||
          (q.pmid && (pmid === q.pmid || new RegExp(`\\bPMID:?\\s*${q.pmid}\\b`).test(r.citation)))
        );
      });
      if (ref) {
        out.push({
          caseId: c.id,
          caseNumber: c.caseNumber,
          literaturePatientIndex:
            (ref as { patientIndex?: string }).patientIndex ?? String(s.patient ? 1 : 0),
        });
      }
    }
    return out;
  }
}
