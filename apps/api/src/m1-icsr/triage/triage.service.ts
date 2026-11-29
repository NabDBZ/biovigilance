/**
 * Triage et déclarabilité (lot M1-21) : confirmation par un humain (`medical_reviewer` ou
 * `pv_head`) de la gravité par réaction (jamais sous l'avis du déclarant, REQ-M1-007), du caractère
 * prévu (proposition de la RSI en vigueur, motif obligatoire si la décision diffère, REQ-M1-004), du
 * pays (inconnu ⇒ canadien) et des situations spéciales ; décision de déclarabilité par destinataire
 * (moteur de règles versionné, REQ-M1-033) ; programmation des échéances ; audit et
 * `icsr.case.triaged`.
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import { icsrCaseTriaged, type SourceNature, type SpecialSituation } from '@biovigil/contracts/m1';
import type { M1Flags, TriageFlags } from '../common/flags.js';
import {
  audit,
  fail,
  m1Ref,
  newId,
  nowIso,
  publish,
  write,
  type M1Platform,
} from '../common/platform.js';
import type { CaseService, CaseVersionState } from '../cases/case.service.js';
import { assertNoReporterDowngrade, type SERIOUSNESS_FIELDS } from '../cases/sections.js';
import type { RsiService } from '../rsi/rsi.service.js';
import type {
  DecisionRecord,
  ExpectednessRecord,
  ReactionRecord,
  VersionSections,
} from '../store/model.js';
import type { IcsrRepository } from '../store/repository.js';
import {
  evaluateReportability,
  isSeriousReaction,
  type ReportabilityFacts,
  type ReportabilityOutcome,
} from '../rules/reportability-rules.js';
import type { ReportabilityScheduler } from './scheduler.js';

/** Phrase ajoutée au récit H.1 quand la marque n'a pas pu être identifiée (REQ-M1-011). */
export const BRAND_UNIDENTIFIED_NOTE =
  'The brand of the suspect product could not be identified; the case is presumed to concern the Biomed product.';

/** Entrée du triage (corps `caseTriageBodySchema` + extensions de la demande `2026-11-29-m1-domaine`). */
export interface TriageInput {
  reactionSeriousness: (Pick<
    ReactionRecord,
    'seriousnessSource' | (typeof SERIOUSNESS_FIELDS)[number]
  > & {
    reactionSeq: number;
  })[];
  expectedness: {
    productSeq: number;
    reactionSeq: number;
    rsiId: UUID;
    systemProposal: boolean;
    expected: boolean;
    rationale?: string;
  }[];
  occurrenceCountry?: string;
  isDomestic: boolean;
  sourceNature: SourceNature;
  specialSituations: SpecialSituation[];
  reason?: string;
  /** Manque d'efficacité jugé inhabituel (REQ-M1-025). */
  lackOfEfficacyUnusual?: boolean;
  /** Exclusion d'un cas étranger par les critères de l'Avis 4.3 (REQ-M1-011). */
  foreignExclusion?: { criterion: string; rationale: string };
  /** Marque inconnue : produit Biomed présumé, mention au récit (REQ-M1-011). */
  brandUnidentified?: boolean;
  /** Le produit est la marque étrangère du concédant (QO-05). */
  foreignLicensorBrand?: boolean;
  /** Statut « drogue nouvelle » (titre 8) connu du produit (QO-23). */
  isNewDrugDiv8?: boolean;
}

/** Résultat du triage. */
export interface TriageResult {
  caseId: UUID;
  versionNo: number;
  isSerious: boolean;
  isUnexpected: boolean;
  isDomestic: boolean;
  decisions: DecisionRecord[];
  ruleCodes: string[];
  downgradeStop: boolean;
}

/** Service de triage. */
export class TriageService {
  constructor(
    private readonly p: M1Platform,
    private readonly repo: IcsrRepository,
    private readonly cases: CaseService,
    private readonly rsi: RsiService,
    private readonly flags: M1Flags,
    private readonly scheduler: ReportabilityScheduler,
  ) {}

  /** `POST /cases/{id}/versions/{v}/triage`. */
  async confirm(
    ctx: RequestContext,
    caseId: UUID,
    versionNo: number,
    input: TriageInput,
  ): Promise<TriageResult> {
    return write(
      this.p,
      ctx,
      'm1.assessment.confirm',
      { entity: m1Ref('icsr_case', caseId) },
      async (tctx) => {
        const st = await this.cases.state(caseId, versionNo);
        if (st.case.status !== 'triage')
          fail('INVALID_STATE', 'case_not_in_triage', { status: st.case.status });
        const flags = await this.flags.triageSnapshot();
        const now = nowIso(this.p.clock);

        // Gravité par réaction (REQ-M1-007).
        const reactions = st.sections.reactions.map((r) => {
          const s = input.reactionSeriousness.find((x) => x.reactionSeq === r.seq);
          if (!s) fail('VALIDATION', 'seriousness_missing', { reactionSeq: r.seq });
          const { reactionSeq: _seq, ...criteria } = s;
          return { ...r, ...criteria };
        });
        assertNoReporterDowngrade(st.sections.reactions, reactions);
        const isSerious = reactions.some((r) => isSeriousReaction(r, flags));

        // Pays (inconnu ⇒ canadien, UNKNOWN_COUNTRY_IS_DOMESTIC).
        const country = input.occurrenceCountry;
        const isDomestic = country
          ? country === 'CA'
          : flags.unknownCountryIsDomestic
            ? true
            : input.isDomestic;
        if (country && input.isDomestic !== isDomestic)
          fail('VALIDATION', 'country_domestic_mismatch', { country });

        // Caractère prévu (REQ-M1-004) : proposition recalculée, motif si la décision diffère.
        const proposals = await this.rsi.propose(
          { products: st.sections.products, reactions },
          now,
        );
        const expectedness: ExpectednessRecord[] = [];
        let isUnexpected = false;
        for (const prop of proposals) {
          const d = input.expectedness.find(
            (e) => e.productSeq === prop.productSeq && e.reactionSeq === prop.reactionSeq,
          );
          if (!prop.rsiId) {
            // Aucune RSI en vigueur : imprévu (prudent) ; aucune décision humaine ne peut l'infirmer.
            if (d?.expected)
              fail('VALIDATION', 'expected_without_rsi', { productSeq: prop.productSeq });
            isUnexpected = true;
            continue;
          }
          if (!d)
            fail('VALIDATION', 'expectedness_missing', {
              productSeq: prop.productSeq,
              reactionSeq: prop.reactionSeq,
            });
          if (d.rsiId !== prop.rsiId || d.systemProposal !== prop.systemProposal) {
            fail('VALIDATION', 'expectedness_proposal_mismatch', {
              productSeq: prop.productSeq,
              reactionSeq: prop.reactionSeq,
            });
          }
          if (d.expected !== d.systemProposal && !d.rationale?.trim()) {
            fail('REASON_REQUIRED', 'expectedness_rationale_required', {
              productSeq: prop.productSeq,
            });
          }
          if (!d.expected) isUnexpected = true;
          expectedness.push({
            productSeq: d.productSeq,
            reactionSeq: d.reactionSeq,
            rsiId: d.rsiId,
            systemProposal: d.systemProposal,
            expected: d.expected,
            ...(d.rationale ? { rationale: d.rationale } : {}),
            assessedById: tctx.actor.id,
            assessedAt: now,
          });
        }

        if (input.foreignExclusion && (isDomestic || !input.foreignExclusion.rationale.trim())) {
          fail('VALIDATION', 'foreign_exclusion_invalid');
        }
        const situations = [...new Set(input.specialSituations)];
        const facts = await this.facts(st, {
          isSerious,
          isUnexpected,
          isDomestic,
          sourceNature: input.sourceNature,
          input,
          situations,
          flags,
        });
        const outcome = evaluateReportability(facts, flags);
        const decided = outcome.decisions.map(
          (d): DecisionRecord => ({
            id: newId(this.p.clock),
            destination: d.destination,
            ...(d.partnerId ? { partnerId: d.partnerId as UUID } : {}),
            required: d.required,
            ...(d.ruleCode ? { ruleCode: d.ruleCode } : {}),
            ruleSetVersion: outcome.ruleSetVersion,
            rationale: [
              ...d.reasons,
              ...(input.foreignExclusion && d.destination === 'HC_CV'
                ? [`exclusion:${input.foreignExclusion.criterion}`]
                : []),
            ].join(';'),
            decidedById: tctx.actor.id,
            decidedAt: now,
          }),
        );

        let narrative = st.sections.narrative;
        if (input.brandUnidentified && !narrative?.narrativeEn.includes(BRAND_UNIDENTIFIED_NOTE)) {
          narrative = {
            senderDiagnosis: [],
            ...narrative,
            narrativeEn: [narrative?.narrativeEn, BRAND_UNIDENTIFIED_NOTE]
              .filter(Boolean)
              .join(' '),
          };
        }
        const sections: VersionSections = {
          ...st.sections,
          reactions,
          expectedness,
          flags: situations.map((situation) => ({
            situation,
            ...(st.sections.flags.find((f) => f.situation === situation)?.m4NotifiedAt
              ? {
                  m4NotifiedAt: st.sections.flags.find((f) => f.situation === situation)
                    ?.m4NotifiedAt,
                }
              : {}),
          })),
          ...(narrative ? { narrative } : {}),
          decisions: decided,
        };
        const saved = await this.cases.saveDerived(tctx, st, sections, {
          isSerious,
          isUnexpectedAnySuspect: isUnexpected,
          isDomestic,
          sourceNature: input.sourceNature,
          ...(country ? { occurrenceCountry: country } : {}),
        });
        const scheduled = await this.scheduler.schedule(tctx, saved, decided, {
          downgradeStop: outcome.downgradeStop,
        });
        await this.repo.saveSections(tctx, st.version.id, { ...sections, decisions: scheduled });

        const ruleCodes = scheduled
          .filter((d) => d.required && d.ruleCode)
          .map((d) => d.ruleCode as string);
        await audit(this.p, tctx, {
          action: 'update',
          entity: m1Ref('icsr_case_version', st.version.id),
          before: {
            decisions: jsonOf(st.sections.decisions),
            expectedness: jsonOf(st.sections.expectedness),
          },
          after: {
            decisions: jsonOf(scheduled),
            expectedness: jsonOf(expectedness),
            isSerious,
            isUnexpected,
            isDomestic,
            flags: jsonOf(flags),
            facts: jsonOf(facts),
          },
          reason: input.reason ?? 'triage_confirmed',
          metadata: { caseId, versionNo, ruleSetVersion: outcome.ruleSetVersion },
        });
        await publish(this.p, tctx, icsrCaseTriaged, {
          caseId,
          versionNo,
          isSerious,
          isUnexpected,
          isDomestic,
          ruleCodes,
        });
        return {
          caseId,
          versionNo,
          isSerious,
          isUnexpected,
          isDomestic,
          decisions: scheduled,
          ruleCodes,
          downgradeStop: outcome.downgradeStop,
        };
      },
    );
  }

  /** Faits du moteur (versions antérieures comprises). */
  private async facts(
    st: CaseVersionState,
    a: {
      isSerious: boolean;
      isUnexpected: boolean;
      isDomestic: boolean;
      sourceNature: SourceNature;
      input: TriageInput;
      situations: SpecialSituation[];
      flags: TriageFlags;
    },
  ): Promise<ReportabilityFacts> {
    const previous = (await this.repo.listVersions(st.case.id)).filter(
      (v) => v.versionNo < st.version.versionNo,
    );
    let previouslyReportableToHc = false;
    let previouslySubmittedToHc = false;
    let previouslySerious = false;
    for (const v of previous) {
      const s = await this.repo.getSections(v.id);
      const hc = s.decisions.some((d) => d.destination === 'HC_CV' && d.required);
      previouslyReportableToHc ||= hc;
      previouslySubmittedToHc ||= hc && Boolean(v.lockedAt);
      previouslySerious ||= s.reactions.some((r) => isSeriousReaction(r, a.flags));
    }
    const s = st.sections;
    const suspects = s.products.filter(
      (p) => p.isBiomedProduct && (p.role === 'suspect' || p.role === 'interacting'),
    );
    const intakes = await this.intakesOf(st.case.id);
    return {
      versionKind: st.version.kind,
      significantNewInfo: st.version.significantNewInfo,
      previouslyReportableToHc,
      previouslySubmittedToHc,
      previouslySerious,
      isSerious: a.isSerious,
      isUnexpected: a.isUnexpected,
      isDomestic: a.isDomestic,
      sourceNature: a.sourceNature,
      reasonablePossibility: s.causalities.some(
        (c) => c.reasonablePossibility && suspects.some((p) => p.seq === c.productSeq),
      ),
      hasBiomedSuspect: suspects.length > 0,
      foreignLicensorBrand: Boolean(a.input.foreignLicensorBrand),
      foreignExcluded: Boolean(a.input.foreignExclusion),
      unusualLackOfEfficacy:
        a.situations.includes('lack_of_efficacy') && Boolean(a.input.lackOfEfficacyUnusual),
      ...(a.input.isNewDrugDiv8 !== undefined ? { isNewDrugDiv8: a.input.isNewDrugDiv8 } : {}),
      cvDatabaseOnly: intakes.length > 0 && intakes.every((c) => c === 'canada_vigilance'),
      ...(st.case.licensorPartnerId ? { licensorPartnerId: st.case.licensorPartnerId } : {}),
    };
  }

  private async intakesOf(caseId: UUID): Promise<string[]> {
    return (await this.repo.listIntakesForCase(caseId)).map((i) => i.channel);
  }
}

/** Outcome exposé pour les tests de la matrice. */
export type { ReportabilityOutcome };

const jsonOf = <T>(v: T) => JSON.parse(JSON.stringify(v));
