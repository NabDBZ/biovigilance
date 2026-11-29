/**
 * Programmation des échéances après une décision de déclarabilité (port utilisé par le triage).
 * Implémentation de base : `deadlines.schedule(...)` (vue « m1 », INT-03) pour chaque décision
 * exigée qui porte un `RULE_CODE` du manifeste, jour 0 = date HE du `day0At` de la version.
 * Le lot M1-26 fournit l'implémentation complète (`M1DeadlineScheduler` : jalons, dérogations,
 * délais d'entente, ACK).
 *
 * @packageDocumentation
 */
import type { TxRequestContext, UUID } from '@biovigil/contracts';
import { m1DeadlineRule } from '@biovigil/contracts/m1';
import { m1Ref, type M1Platform } from '../common/platform.js';
import { torontoIsoDate } from '../common/time.js';
import type { CaseVersionState } from '../cases/case.service.js';
import type { DecisionRecord } from '../store/model.js';

/** Port de programmation des échéances d'une décision de déclarabilité. */
export interface ReportabilityScheduler {
  /**
   * Programme les échéances des décisions exigées ; renvoie les décisions avec `deadlineId`.
   * `downgradeStop` : fermer les échéances d'origine (cas reclassé non grave, `M1_HC_DOWNGRADE_STOP`).
   */
  schedule(
    tctx: TxRequestContext,
    st: CaseVersionState,
    decisions: DecisionRecord[],
    opts: { downgradeStop: boolean },
  ): Promise<DecisionRecord[]>;
}

/** Jour 0 d'une version : `day0At`, ou date de création pour un amendement (REQ-M1-015). */
export function versionDay0At(st: CaseVersionState): string {
  return st.version.day0At ?? st.version.createdAt;
}

/** Programmation de base par `DeadlineService.schedule`. */
export class BasicReportabilityScheduler implements ReportabilityScheduler {
  constructor(private readonly p: M1Platform) {}

  async schedule(
    tctx: TxRequestContext,
    st: CaseVersionState,
    decisions: DecisionRecord[],
  ): Promise<DecisionRecord[]> {
    const day0At = versionDay0At(st);
    const out: DecisionRecord[] = [];
    for (const d of decisions) {
      if (!d.required || !d.ruleCode || !m1DeadlineRule(d.ruleCode)) {
        out.push(d);
        continue;
      }
      const view = await this.p.deadlines.schedule(tctx, {
        rule: d.ruleCode,
        entity: m1Ref('icsr_case', st.case.id as UUID),
        day0: torontoIsoDate(day0At),
        day0At: new Date(day0At).toISOString().replace('.000Z', 'Z'),
        // Preuve du jour 0 (sans PII) : connaissance des 4 critères, version du cas (REQ-M1-005).
        day0Evidence: { note: `icsr_case_version:${st.version.id}:day0` },
      });
      out.push({ ...d, deadlineId: view.id });
    }
    return out;
  }
}
