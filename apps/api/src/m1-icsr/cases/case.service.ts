/**
 * Service des cas versionné (lot M1-19) : création depuis un intake valide (numéro, C.1.1,
 * C.1.8.1, version 1 `initial`), correctif des sections d'une version brouillon, nouvelles versions
 * par copie à l'écriture (`followup` avec ou sans nouveau jour 0, `amendment` sans jour 0,
 * REQ-M1-014/015), transitions du §3.3 avec leurs contrôles, signatures `reviewed` et `approved`
 * par `@biovigil/esign` (défi + jeton OIDC frais, instantané canonique calculé ici), verrouillage
 * d'une version approuvée (immuable ensuite, REQ-M1-031/032), clôture justifiée, transitions
 * système (M6, ACK). Toute écriture est auditée et publie son événement `icsr.case.*`.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type EsignProof,
  type JsonValue,
  type RequestContext,
  type SignatureChallenge,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import {
  icsrCaseCreated,
  icsrCaseFollowupReceived,
  icsrCaseStatusChanged,
  icsrCaseUpdated,
  icsrCaseVersionCreated,
  icsrCaseVersionLocked,
  type CaseSection,
  type CaseStatus,
  type ReportType,
} from '@biovigil/contracts/m1';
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
import { earliest, torontoYear } from '../common/time.js';
import type { IcsrPiiCodec } from '../crypto/pii-codec.js';
import {
  safetyReportIdFor,
  worldwideUidFor,
  type NumberAllocator,
} from '../numbering/numbering.js';
import {
  emptySections,
  type CaseRecord,
  type VersionRecord,
  type VersionSections,
} from '../store/model.js';
import type { IcsrRepository } from '../store/repository.js';
import type { IntakeService } from '../validity/intake.service.js';
import { applySectionsPatch } from './sections.js';
import { buildSnapshot, signedTargetHash, snapshotHash } from './snapshot.js';
import {
  EDITABLE_STATUSES,
  VERSIONABLE_STATUSES,
  findTransition,
  versionStatusFor,
  type CaseTransitionDef,
  type TransitionGuard,
} from './state-machine.js';

/** Options de création d'un cas. */
export interface CaseCreateOptions {
  /** Version MedDRA active (codage de la version 1). */
  meddraVersion: string;
  reportType?: ReportType;
  /** C.1.8.1 déjà attribué par un partenaire ou une autorité. */
  worldwideUid?: string;
  /** C.1.8.2 : 1 = autorité, 2 = autre. */
  firstSender?: 1 | 2;
  licensorPartnerId?: UUID;
  cvAerNumber?: string;
}

/** Entrée d'une nouvelle version (`POST /cases/{id}/versions`). */
export interface VersionCreateInput {
  kind: 'followup' | 'amendment';
  significantNewInfo: boolean;
  latestInfoAt: string;
  changeSummary: string;
  meddraVersion?: string;
}

/** Résultat d'une transition. */
export interface TransitionResult {
  caseId: UUID;
  versionNo: number;
  from: CaseStatus;
  to: CaseStatus;
  versionStatus: VersionRecord['status'];
}

/** Vue d'une version et de son cas (sections chiffrées : la PII n'est jamais en clair). */
export interface CaseVersionState {
  case: CaseRecord;
  version: VersionRecord;
  sections: VersionSections;
}

/** Service des cas. */
export class CaseService {
  constructor(
    private readonly p: M1Platform,
    private readonly repo: IcsrRepository,
    private readonly numbers: NumberAllocator,
    private readonly codec: IcsrPiiCodec,
    private readonly intakes: IntakeService,
  ) {}

  // ───────────────────────────── Lecture ─────────────────────────────

  async requireCase(caseId: UUID): Promise<CaseRecord> {
    return (await this.repo.getCase(caseId)) ?? fail('NOT_FOUND', 'case_not_found', { caseId });
  }

  /** Version `versionNo` (défaut : courante) avec ses sections. */
  async state(caseId: UUID, versionNo?: number): Promise<CaseVersionState> {
    const c = await this.requireCase(caseId);
    const v =
      versionNo === undefined
        ? c.currentVersionId && (await this.repo.getVersionById(c.currentVersionId))
        : await this.repo.getVersion(caseId, versionNo);
    if (!v) fail('NOT_FOUND', 'version_not_found', { caseId, versionNo: versionNo ?? null });
    return { case: c, version: v, sections: await this.repo.getSections(v.id) };
  }

  // ───────────────────────────── Création ─────────────────────────────

  /** `POST /intakes/{id}/link` mode `new_case` : crée le cas depuis un intake valide. */
  async createFromIntake(
    ctx: RequestContext,
    intakeId: UUID,
    opts: CaseCreateOptions,
  ): Promise<CaseVersionState> {
    return write(
      this.p,
      ctx,
      'm1.intake.validate',
      { entity: m1Ref('icsr_intake', intakeId) },
      (tctx) => this.createFromIntakeTx(tctx, intakeId, opts),
    );
  }

  /** Création du cas dans une transaction ouverte (sans garde : appelants de service). */
  async createFromIntakeTx(
    tctx: TxRequestContext,
    intakeId: UUID,
    opts: CaseCreateOptions,
  ): Promise<CaseVersionState> {
    {
      {
        const intake = await this.intakes.require(intakeId);
        if (intake.status !== 'valid' || !intake.day0At) {
          fail('INVALID_STATE', 'intake_not_valid', { intakeId, status: intake.status });
        }
        const now = nowIso(this.p.clock);
        const caseId = newId(this.p.clock);
        const versionId = newId(this.p.clock);
        const caseNumber = await this.numbers.next(tctx, 'ICSR', torontoYear(now));
        const safetyReportId = safetyReportIdFor(caseNumber);
        const c: CaseRecord = {
          id: caseId,
          caseNumber,
          safetyReportId,
          worldwideUid: worldwideUidFor(safetyReportId, opts.worldwideUid),
          firstSender: opts.firstSender ?? 2,
          status: 'data_entry',
          reportType:
            opts.reportType ?? (intake.sourceNature === 'solicited' ? 'study' : 'spontaneous'),
          sourceNature: intake.sourceNature,
          initialReceiptAt:
            earliest(intake.partnerReceivedAt, intake.receivedAt) ?? intake.receivedAt,
          day0At: intake.day0At,
          // Pays inconnu à la création ⇒ traité comme canadien (UNKNOWN_COUNTRY_IS_DOMESTIC).
          isDomestic: true,
          isSerious: false,
          isUnexpectedAnySuspect: false,
          isControlledSubstance: false,
          ...(opts.licensorPartnerId ? { licensorPartnerId: opts.licensorPartnerId } : {}),
          ...(opts.cvAerNumber ? { cvAerNumber: opts.cvAerNumber } : {}),
          createdAt: now,
          updatedAt: now,
        };
        const v: VersionRecord = {
          id: versionId,
          caseId,
          versionNo: 1,
          kind: 'initial',
          status: 'draft',
          latestInfoAt: intake.day0At,
          significantNewInfo: true,
          day0At: intake.day0At,
          changeSummary: `initial:${intake.intakeNumber}`,
          meddraVersion: opts.meddraVersion,
          createdById: tctx.actor.id,
          createdAt: now,
        };
        await this.repo.insertCase(tctx, c);
        const sections = emptySections();
        sections.flags = intake.specialSituations.map((situation) => ({ situation }));
        await this.repo.insertVersion(tctx, v, sections);
        c.currentVersionId = versionId;
        await this.repo.updateCase(tctx, c);
        await this.intakes.link(tctx, intakeId, 'linked_new_case', caseId, 'new_case');
        await audit(this.p, tctx, {
          action: 'create',
          entity: m1Ref('icsr_case', caseId),
          after: caseAudit(c),
          metadata: { intakeId, versionNo: 1 },
        });
        await audit(this.p, tctx, {
          action: 'create',
          entity: m1Ref('icsr_case_version', versionId),
          after: versionAudit(v),
        });
        await publish(this.p, tctx, icsrCaseCreated, {
          caseId,
          caseNumber,
          productIds: [],
          day0At: c.day0At,
          isControlledSubstance: false,
        });
        return { case: c, version: v, sections };
      }
    }
  }

  // ───────────────────────────── Sections ─────────────────────────────

  /** `PATCH /cases/{id}/versions/{v}` : correctif de sections d'une version brouillon. */
  async patchVersion(
    ctx: RequestContext,
    caseId: UUID,
    versionNo: number,
    sectionsInput: unknown,
    reason?: string,
  ): Promise<{ caseId: UUID; versionNo: number; changedSections: CaseSection[] }> {
    const entity = m1Ref('icsr_case', caseId);
    return write(this.p, ctx, 'm1.case.edit', { entity }, (tctx) =>
      this.patchVersionTx(tctx, caseId, versionNo, sectionsInput, reason),
    );
  }

  /** Correctif de sections dans une transaction ouverte (sans garde). */
  async patchVersionTx(
    tctx: TxRequestContext,
    caseId: UUID,
    versionNo: number,
    sectionsInput: unknown,
    reason?: string,
  ): Promise<{ caseId: UUID; versionNo: number; changedSections: CaseSection[] }> {
    {
      const st = await this.state(caseId, versionNo);
      this.assertCurrentEditable(st);
      const result = await applySectionsPatch(this.codec, caseId, st.sections, sectionsInput, () =>
        newId(this.p.clock),
      );
      await this.repo.saveSections(tctx, st.version.id, result.sections);
      const c: CaseRecord = { ...st.case, ...result.caseFields, updatedAt: nowIso(this.p.clock) };
      if (result.caseFields.occurrenceCountry)
        c.isDomestic = result.caseFields.occurrenceCountry === 'CA';
      await this.repo.updateCase(tctx, c);
      await audit(this.p, tctx, {
        action: 'update',
        entity: m1Ref('icsr_case_version', st.version.id),
        before: sectionsAudit(st.sections, result.changedSections),
        after: sectionsAudit(result.sections, result.changedSections),
        reason: reason ?? `sections:${result.changedSections.join(',')}`,
        metadata: { caseId, versionNo, changedSections: result.changedSections },
      });
      await publish(this.p, tctx, icsrCaseUpdated, {
        caseId,
        versionNo,
        changedSections: result.changedSections,
      });
      return { caseId, versionNo, changedSections: result.changedSections };
    }
  }

  /** Remplace des sections calculées par un autre lot (triage, causalité) dans la transaction. */
  async saveDerived(
    tctx: TxRequestContext,
    st: CaseVersionState,
    sections: VersionSections,
    caseFields: Partial<CaseRecord>,
  ): Promise<CaseVersionState> {
    this.assertCurrentEditable(st);
    await this.repo.saveSections(tctx, st.version.id, sections);
    const c = { ...st.case, ...caseFields, updatedAt: nowIso(this.p.clock) };
    await this.repo.updateCase(tctx, c);
    return { case: c, version: st.version, sections };
  }

  private assertCurrentEditable(st: CaseVersionState): void {
    if (st.case.currentVersionId !== st.version.id) {
      fail('INVALID_STATE', 'version_not_current', { versionNo: st.version.versionNo });
    }
    if (st.version.lockedAt) fail('LOCKED', 'version_locked', { versionNo: st.version.versionNo });
    if (!EDITABLE_STATUSES.includes(st.case.status)) {
      fail('INVALID_STATE', 'case_not_editable', { status: st.case.status });
    }
  }

  // ───────────────────────────── Versions ─────────────────────────────

  /**
   * `POST /cases/{id}/versions` : nouvelle version clonée (copie à l'écriture). Un suivi important
   * fixe un nouveau jour 0 (= `latestInfoAt`, REQ-M1-014) ; un amendement n'en a pas (REQ-M1-015).
   */
  async createVersion(
    ctx: RequestContext,
    caseId: UUID,
    input: VersionCreateInput,
  ): Promise<CaseVersionState> {
    return write(this.p, ctx, 'm1.case.edit', { entity: m1Ref('icsr_case', caseId) }, (tctx) =>
      this.newVersion(tctx, caseId, input),
    );
  }

  /** Nouvelle version dans une transaction ouverte (suivi rattaché depuis un intake). */
  async newVersion(
    tctx: TxRequestContext,
    caseId: UUID,
    input: VersionCreateInput,
  ): Promise<CaseVersionState> {
    if (input.kind === 'amendment' && input.significantNewInfo) {
      fail('VALIDATION', 'amendment_without_new_info');
    }
    if (!input.changeSummary.trim()) fail('REASON_REQUIRED', 'change_summary_required');
    const st = await this.state(caseId);
    if (!VERSIONABLE_STATUSES.includes(st.case.status)) {
      fail('INVALID_STATE', 'case_transition', { from: st.case.status, to: 'data_entry' });
    }
    if (!st.version.lockedAt) fail('INVALID_STATE', 'current_version_not_locked');
    const now = nowIso(this.p.clock);
    const day0At =
      input.kind === 'amendment'
        ? undefined
        : input.significantNewInfo
          ? new Date(input.latestInfoAt).toISOString()
          : (st.version.day0At ?? st.case.day0At);
    const v: VersionRecord = {
      id: newId(this.p.clock),
      caseId,
      versionNo: st.version.versionNo + 1,
      kind: input.kind,
      status: 'draft',
      latestInfoAt: new Date(input.latestInfoAt).toISOString(),
      significantNewInfo: input.significantNewInfo,
      ...(day0At ? { day0At } : {}),
      changeSummary: input.changeSummary,
      meddraVersion: input.meddraVersion ?? st.version.meddraVersion,
      ...(st.version.rsiVersionId ? { rsiVersionId: st.version.rsiVersionId } : {}),
      createdById: tctx.actor.id,
      createdAt: now,
    };
    // Copie à l'écriture : sections cliniques clonées ; triage et caractère prévu à refaire.
    const sections: VersionSections = {
      ...structuredClone(st.sections),
      decisions: [],
      expectedness: [],
    };
    await this.repo.insertVersion(tctx, v, sections);
    const from = st.case.status;
    const c: CaseRecord = {
      ...st.case,
      status: 'data_entry',
      currentVersionId: v.id,
      updatedAt: now,
    };
    if (from === 'closed') {
      delete c.closedAt;
      delete c.closureReason;
    }
    await this.repo.updateCase(tctx, c);
    await audit(this.p, tctx, {
      action: 'create',
      entity: m1Ref('icsr_case_version', v.id),
      after: versionAudit(v),
      metadata: { caseId, clonedFrom: st.version.versionNo },
    });
    await audit(this.p, tctx, {
      action: 'status_change',
      entity: m1Ref('icsr_case', caseId),
      before: { status: from },
      after: { status: 'data_entry', versionNo: v.versionNo },
      reason: from === 'closed' ? `reopen:${input.changeSummary}` : input.changeSummary,
    });
    await publish(this.p, tctx, icsrCaseVersionCreated, { caseId, versionNo: v.versionNo });
    await publish(this.p, tctx, icsrCaseStatusChanged, {
      caseId,
      versionNo: v.versionNo,
      from,
      to: 'data_entry',
    });
    if (v.kind === 'followup') {
      await publish(this.p, tctx, icsrCaseFollowupReceived, {
        caseId,
        versionNo: v.versionNo,
        significantNewInfo: v.significantNewInfo,
        ...(v.significantNewInfo && v.day0At ? { day0At: v.day0At } : {}),
      });
    }
    return { case: c, version: v, sections };
  }

  /**
   * Version `nullification` (C.1.11.1 = 1, REQ-M1-016, REQ-M1-040), signée par `pv_head` : copie
   * verrouillée de la version acceptée, cas `acknowledged` → `nullification_pending`. Appelée par
   * le service d'annulation, dans sa transaction (la signature est vérifiée en amont).
   */
  async createNullificationVersion(
    tctx: TxRequestContext,
    caseId: UUID,
    input: { reasonCode: string; reason: string; masterCaseId?: UUID; signatureId: UUID },
  ): Promise<CaseVersionState> {
    const st = await this.state(caseId);
    this.requireTransition(st.case.status, 'nullification_pending', 'manual');
    if (!st.version.lockedAt) fail('INVALID_STATE', 'current_version_not_locked');
    if (!input.reason.trim()) fail('REASON_REQUIRED', 'reason_required');
    const now = nowIso(this.p.clock);
    const v: VersionRecord = {
      id: newId(this.p.clock),
      caseId,
      versionNo: st.version.versionNo + 1,
      kind: 'nullification',
      status: 'locked',
      latestInfoAt: st.version.latestInfoAt,
      significantNewInfo: false,
      ...(st.version.day0At ? { day0At: st.version.day0At } : {}),
      changeSummary: `nullification:${input.reasonCode}`,
      nullificationReason: input.reason,
      meddraVersion: st.version.meddraVersion,
      ...(st.version.rsiVersionId ? { rsiVersionId: st.version.rsiVersionId } : {}),
      approvalSignatureId: input.signatureId,
      lockedAt: now,
      createdById: tctx.actor.id,
      createdAt: now,
    };
    const sections: VersionSections = structuredClone(st.sections);
    const snapshot = buildSnapshot(st.case, v, sections);
    v.snapshot = snapshot as unknown;
    v.snapshotSha256 = snapshotHash(snapshot);
    await this.repo.insertVersion(tctx, v, sections);
    const from = st.case.status;
    const c: CaseRecord = {
      ...st.case,
      status: 'nullification_pending',
      currentVersionId: v.id,
      updatedAt: now,
    };
    await this.repo.updateCase(tctx, c);
    await audit(this.p, tctx, {
      action: 'create',
      entity: m1Ref('icsr_case_version', v.id),
      after: versionAudit(v),
      metadata: { caseId, clonedFrom: st.version.versionNo, reasonCode: input.reasonCode },
    });
    await audit(this.p, tctx, {
      action: 'status_change',
      entity: m1Ref('icsr_case', caseId),
      before: { status: from },
      after: { status: c.status, versionNo: v.versionNo },
      reason: input.reason,
      metadata: {
        reasonCode: input.reasonCode,
        ...(input.masterCaseId ? { masterCaseId: input.masterCaseId } : {}),
      },
    });
    await publish(this.p, tctx, icsrCaseVersionCreated, { caseId, versionNo: v.versionNo });
    await publish(this.p, tctx, icsrCaseStatusChanged, {
      caseId,
      versionNo: v.versionNo,
      from,
      to: c.status,
    });
    return { case: c, version: v, sections };
  }

  /** `POST /intakes/{id}/link` mode `followup` : version `followup` depuis un intake valide. */
  async linkFollowup(
    ctx: RequestContext,
    intakeId: UUID,
    caseId: UUID,
    significantNewInfo: boolean,
    changeSummary: string,
  ): Promise<CaseVersionState> {
    return write(
      this.p,
      ctx,
      'm1.case.edit',
      { entity: m1Ref('icsr_case', caseId) },
      async (tctx) => {
        const intake = await this.intakes.require(intakeId);
        if (intake.status !== 'valid' || !intake.day0At) {
          fail('INVALID_STATE', 'intake_not_valid', { intakeId, status: intake.status });
        }
        const st = await this.newVersion(tctx, caseId, {
          kind: 'followup',
          significantNewInfo,
          latestInfoAt: intake.day0At,
          changeSummary,
        });
        await this.intakes.link(tctx, intakeId, 'linked_followup', caseId, changeSummary);
        return st;
      },
    );
  }

  // ───────────────────────────── Transitions ─────────────────────────────

  /** `POST /cases/{id}/versions/{v}/transition` (transitions manuelles du §3.3). */
  async transition(
    ctx: RequestContext,
    caseId: UUID,
    versionNo: number,
    to: CaseStatus,
    reason?: string,
  ): Promise<TransitionResult> {
    const st0 = await this.state(caseId, versionNo);
    const def = this.requireTransition(st0.case.status, to, 'manual');
    return write(
      this.p,
      ctx,
      def.permission,
      { entity: m1Ref('icsr_case', caseId) },
      async (tctx) => {
        const st = await this.state(caseId, versionNo);
        if (st.case.currentVersionId !== st.version.id)
          fail('INVALID_STATE', 'version_not_current');
        this.checkGuards(def, st, reason);
        return this.apply(tctx, st, def, reason);
      },
    );
  }

  /** Transition système (M6 : envoi ; ACK : acceptation, rejet, annulation). */
  async systemTransition(
    ctx: RequestContext,
    caseId: UUID,
    to: CaseStatus,
    reason: string,
  ): Promise<TransitionResult> {
    if (ctx.actor.kind === 'user') fail('FORBIDDEN', 'system_transition_only');
    const st0 = await this.state(caseId);
    const def = this.requireTransition(st0.case.status, to, 'system');
    return this.p.transactions.run(ctx, async (tctx) =>
      this.apply(tctx, await this.state(caseId), def, reason),
    );
  }

  /**
   * Transition système dans une transaction ouverte (abonnements M6 → M1, lot M1-27). Le contexte
   * est celui du système ou d'un compte de service (jamais un utilisateur).
   */
  async applySystemTransition(
    tctx: TxRequestContext,
    caseId: UUID,
    to: CaseStatus,
    reason: string,
  ): Promise<TransitionResult> {
    if (tctx.actor.kind === 'user') fail('FORBIDDEN', 'system_transition_only');
    const st = await this.state(caseId);
    const def = this.requireTransition(st.case.status, to, 'system');
    return this.apply(tctx, st, def, reason);
  }

  private requireTransition(
    from: CaseStatus,
    to: CaseStatus,
    mode: CaseTransitionDef['mode'],
  ): CaseTransitionDef {
    const def = findTransition(from, to);
    if (!def || def.mode !== mode) fail('INVALID_STATE', 'case_transition', { from, to });
    return def;
  }

  /** Contrôles du §3.3 (colonne « Contrôle »). */
  checkGuards(def: CaseTransitionDef, st: CaseVersionState, reason?: string): void {
    for (const g of def.guards) this.checkGuard(g, st, reason);
  }

  private checkGuard(g: TransitionGuard, st: CaseVersionState, reason?: string): void {
    const s = st.sections;
    switch (g) {
      case 'e2b_required_fields': {
        const missing: string[] = [];
        if (s.reporters.filter((r) => r.isPrimaryForRegulatory).length !== 1)
          missing.push('C.2.r.5');
        if (!s.patient) missing.push('D');
        if (!s.products.some((p) => p.role === 'suspect' || p.role === 'interacting'))
          missing.push('G.k.1');
        if (!s.reactions.length) missing.push('E.i');
        if (missing.length) fail('VALIDATION', 'e2b_required_fields', { missing });
        return;
      }
      case 'meddra_fully_coded': {
        const v = st.version.meddraVersion;
        const uncoded = [
          ...s.reactions.filter((r) => r.meddraVersion !== v).map((r) => `E.i:${r.seq}`),
          ...s.products.flatMap((p) =>
            p.indications.filter((i) => i.term?.meddraVersion !== v).map(() => `G.k.7:${p.seq}`),
          ),
        ];
        if (uncoded.length)
          fail('VALIDATION', 'meddra_not_fully_coded', { uncoded, meddraVersion: v });
        return;
      }
      case 'reportability_recorded':
        if (!s.decisions.length) fail('VALIDATION', 'reportability_not_recorded');
        return;
      case 'causality_and_narrative': {
        if (!s.narrative?.narrativeEn.trim())
          fail('VALIDATION', 'narrative_required', { field: 'H.1' });
        // REQ-M1-008 : causalité évaluée avant la soumission d'un cas sollicité.
        if (st.case.sourceNature === 'solicited') {
          const suspects = s.products.filter(
            (p) => p.role === 'suspect' || p.role === 'interacting',
          );
          const missing = suspects.flatMap((p) =>
            s.reactions
              .filter(
                (r) =>
                  !s.causalities.some((c) => c.productSeq === p.seq && c.reactionSeq === r.seq),
              )
              .map((r) => `${p.seq}x${r.seq}`),
          );
          if (missing.length || !s.causalities.length) {
            fail('VALIDATION', 'causality_required_for_solicited', { missing });
          }
        }
        return;
      }
      case 'reason_required':
      case 'justification_required':
        if (!reason?.trim()) fail('REASON_REQUIRED', 'reason_required');
        return;
      case 'locked_reportable':
        if (!s.decisions.some((d) => d.required)) fail('INVALID_STATE', 'not_reportable');
        return;
      case 'locked_not_reportable':
        if (s.decisions.some((d) => d.required)) fail('INVALID_STATE', 'reportable');
        if (!reason?.trim()) fail('REASON_REQUIRED', 'non_reportable_justification_required');
        return;
    }
  }

  private async apply(
    tctx: TxRequestContext,
    st: CaseVersionState,
    def: CaseTransitionDef,
    reason?: string,
  ): Promise<TransitionResult> {
    const now = nowIso(this.p.clock);
    const c: CaseRecord = { ...st.case, status: def.to, updatedAt: now };
    if (def.to === 'closed') {
      c.closedAt = now;
      c.closureReason = reason;
    }
    if (def.to === 'nullified') c.nullifiedAt = now;
    let v = st.version;
    const vs = versionStatusFor(def.to);
    if (!v.lockedAt && vs !== v.status && vs !== 'locked') {
      v = { ...v, status: vs };
      await this.repo.updateVersion(tctx, v);
    }
    await this.repo.updateCase(tctx, c);
    await audit(this.p, tctx, {
      action: 'status_change',
      entity: m1Ref('icsr_case', c.id),
      before: { status: def.from },
      after: { status: def.to, versionNo: v.versionNo },
      reason: reason ?? def.event,
    });
    await publish(this.p, tctx, icsrCaseStatusChanged, {
      caseId: c.id,
      versionNo: v.versionNo,
      from: def.from,
      to: def.to,
    });
    return {
      caseId: c.id,
      versionNo: v.versionNo,
      from: def.from,
      to: def.to,
      versionStatus: v.status,
    };
  }

  // ───────────────────────────── Signatures ─────────────────────────────

  /** `POST /cases/{id}/versions/{v}/sign-challenge` : instantané calculé côté serveur. */
  async signChallenge(
    ctx: RequestContext,
    caseId: UUID,
    versionNo: number,
    meaning: 'reviewed' | 'approved',
  ): Promise<SignatureChallenge> {
    const st = await this.state(caseId, versionNo);
    const def = this.signatureTransition(st, meaning);
    await this.p.authz.assert(ctx, def.permission ?? 'm1.case.approve', {
      entity: m1Ref('icsr_case', caseId),
    });
    return this.p.esign.createChallenge(ctx, {
      target: {
        kind: 'entity_snapshot',
        entity: m1Ref('icsr_case_version', st.version.id),
        snapshot: buildSnapshot(st.case, st.version, st.sections),
      },
      meaning,
    });
  }

  /**
   * `POST /cases/{id}/versions/{v}/sign` : vérifie la preuve (OIDC frais par `@biovigil/esign`),
   * que la signature porte sur l'instantané actuel, puis applique la transition. `approved`
   * verrouille la version (instantané figé et haché) et publie `icsr.case.version_locked`.
   */
  async sign(
    ctx: RequestContext,
    caseId: UUID,
    versionNo: number,
    input: { meaning: 'reviewed' | 'approved'; esign: EsignProof; reason?: string },
  ): Promise<{ signatureId: UUID; locked: boolean; snapshotSha256?: string; status: CaseStatus }> {
    const st0 = await this.state(caseId, versionNo);
    const def0 = this.signatureTransition(st0, input.meaning, input.reason);
    return write(
      this.p,
      ctx,
      def0.permission,
      { entity: m1Ref('icsr_case', caseId) },
      async (tctx) => {
        const st = await this.state(caseId, versionNo);
        const def = this.signatureTransition(st, input.meaning, input.reason);
        this.checkGuards(def, st, input.reason);
        const entity = m1Ref('icsr_case_version', st.version.id);
        const snapshot = buildSnapshot(st.case, st.version, st.sections);
        const signature = await this.p.esign.sign(tctx, {
          challengeId: input.esign.challengeId,
          idToken: input.esign.idToken,
          ...(input.reason ? { reason: input.reason } : {}),
        });
        if (signature.meaning !== input.meaning) fail('VALIDATION', 'signature_meaning_mismatch');
        if (signature.signedHash !== signedTargetHash(entity, snapshot)) {
          // La version a changé depuis le défi : la signature ne la couvre pas.
          throw new BiovigilError('HASH_MISMATCH', 'm1.errors.snapshot_changed', { versionNo });
        }
        let v: VersionRecord;
        if (input.meaning === 'reviewed') {
          v = { ...st.version, reviewSignatureId: signature.id };
        } else {
          v = {
            ...st.version,
            status: 'locked',
            approvalSignatureId: signature.id,
            snapshot: snapshot as unknown,
            snapshotSha256: snapshotHash(snapshot),
            lockedAt: nowIso(this.p.clock),
          };
        }
        await this.repo.updateVersion(tctx, v);
        const res = await this.apply(tctx, { ...st, version: v }, def, input.reason);
        if (v.lockedAt && v.snapshotSha256) {
          await audit(this.p, tctx, {
            action: 'status_change',
            entity,
            before: { status: st.version.status },
            after: {
              status: 'locked',
              snapshotSha256: v.snapshotSha256,
              approvalSignatureId: signature.id,
            },
            reason: 'approved',
          });
          await publish(this.p, tctx, icsrCaseVersionLocked, {
            caseId,
            versionNo,
            snapshotSha256: v.snapshotSha256,
            meddraVersion: v.meddraVersion,
            productIds: [
              ...new Set(
                st.sections.products.map((p) => p.productId).filter((x): x is UUID => Boolean(x)),
              ),
            ],
            ptCodes: [...new Set(st.sections.reactions.map((r) => r.ptCode))],
          });
        }
        return {
          signatureId: signature.id,
          locked: Boolean(v.lockedAt),
          ...(v.snapshotSha256 ? { snapshotSha256: v.snapshotSha256 } : {}),
          status: res.to,
        };
      },
    );
  }

  /** Transition induite par une signature (`reviewed` : revue ; `approved` : selon la déclarabilité). */
  private signatureTransition(
    st: CaseVersionState,
    meaning: 'reviewed' | 'approved',
    _reason?: string,
  ): CaseTransitionDef {
    if (st.case.currentVersionId !== st.version.id) fail('INVALID_STATE', 'version_not_current');
    if (meaning === 'reviewed')
      return this.requireTransition(st.case.status, 'approval', 'signature');
    const to: CaseStatus = st.sections.decisions.some((d) => d.required)
      ? 'submission_pending'
      : 'closed_pending_followup';
    return this.requireTransition(st.case.status, to, 'signature');
  }
}

/** Vue d'audit d'un cas (aucune PII). */
export function caseAudit(c: CaseRecord): JsonValue {
  return JSON.parse(JSON.stringify(c)) as JsonValue;
}

/** Vue d'audit d'une version (aucune PII : l'instantané en est exempt). */
export function versionAudit(v: VersionRecord): JsonValue {
  const { snapshot: _s, ...rest } = v;
  return JSON.parse(JSON.stringify(rest)) as JsonValue;
}

/** Vue d'audit des sections modifiées : PII remplacées par le marqueur `«pii:changed»` (§12). */
export function sectionsAudit(s: VersionSections, changed: readonly CaseSection[]): JsonValue {
  const view = JSON.parse(
    JSON.stringify(s, (_k, v: unknown) => (v instanceof Uint8Array ? '«pii:changed»' : v)),
  ) as Record<string, JsonValue>;
  return { ...view, changedSections: [...changed] };
}
