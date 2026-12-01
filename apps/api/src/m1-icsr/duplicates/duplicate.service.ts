/**
 * Doublons (lot M1-18, REQ-M1-016, REQ-M1-013) : dépistage d'un intake (identifiants externes) et
 * d'un cas (index aveugles, produit, PT, début, sexe, âge), liste des candidats (score et règles,
 * sans PII), décision. Une fusion (`duplicate`, `followup_of`) exige **deux personnes distinctes**
 * dont un `medical_reviewer` ; rien n'est fusionné ni annulé sur la seule foi du score. Un doublon
 * confirmé rattache l'intake au cas principal ; pour un cas déjà soumis, une proposition d'annulation
 * (tâche signée par `pv_head`, lot M1-28) est ouverte.
 *
 * @packageDocumentation
 */
import type { RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  duplicateCandidateViewSchema,
  duplicateCheckResultSchema,
  duplicateDecisionBodySchema,
  icsrCaseDuplicateConfirmed,
} from '@biovigil/contracts/m1';
import type { z } from 'zod';
import type { CaseService } from '../cases/case.service.js';
import {
  audit,
  fail,
  m1Ref,
  newId,
  nowIso,
  parseInput,
  publish,
  write,
  type M1Platform,
} from '../common/platform.js';
import type { NullificationService } from '../nullification/nullification.service.js';
import type { IntakeRecord } from '../store/model.js';
import type { IcsrRepository } from '../store/repository.js';
import type { IntakeService } from '../validity/intake.service.js';
import type { DuplicateScreen, DuplicateScreenResult } from './ports.js';
import {
  DUPLICATE_REVIEW_THRESHOLD,
  blocks,
  factsOfCase,
  scoreFacts,
  type DuplicateFacts,
} from './scoring.js';
import type { DuplicateRecord, DuplicateStore } from './store.js';

/** Vue d'un candidat (contrat `duplicateCandidateViewSchema`). */
export type DuplicateView = z.infer<typeof duplicateCandidateViewSchema>;
type DecisionBody = z.infer<typeof duplicateDecisionBodySchema>;

/** Rôle exigé pour l'une des deux approbations d'une fusion. */
export const DUPLICATE_REVIEWER_ROLE = 'medical_reviewer';

/** Service des doublons. */
export class DuplicateService implements DuplicateScreen {
  constructor(
    private readonly p: M1Platform,
    private readonly repo: IcsrRepository,
    private readonly store: DuplicateStore,
    private readonly cases: CaseService,
    private readonly intakes: IntakeService,
    private readonly nullification?: Pick<NullificationService, 'propose'>,
  ) {}

  private view(r: DuplicateRecord): DuplicateView {
    return duplicateCandidateViewSchema.parse({
      id: r.id,
      ...(r.intakeId ? { intakeId: r.intakeId } : {}),
      ...(r.caseAId ? { caseAId: r.caseAId } : {}),
      caseBId: r.caseBId,
      score: r.score,
      ruleHits: r.ruleHits,
      decision: r.decision,
      ...(r.masterCaseId ? { masterCaseId: r.masterCaseId } : {}),
      ...(r.decidedById ? { decidedById: r.decidedById } : {}),
      ...(r.decidedAt ? { decidedAt: r.decidedAt } : {}),
      ...(r.rationale ? { rationale: r.rationale } : {}),
    });
  }

  private async record(
    tctx: TxRequestContext,
    subject: { intakeId?: UUID; caseAId?: UUID },
    caseBId: UUID,
    score: number,
    ruleHits: string[],
  ): Promise<DuplicateRecord> {
    const existing = await this.store.findPair(subject, caseBId);
    if (existing) return existing;
    const rec: DuplicateRecord = {
      id: newId(this.p.clock),
      ...subject,
      caseBId,
      score,
      ruleHits,
      decision: 'pending',
      createdAt: nowIso(this.p.clock),
    };
    await this.store.save(tctx, rec);
    await audit(this.p, tctx, {
      action: 'create',
      entity: m1Ref('icsr_duplicate_candidate', rec.id),
      after: { ...subject, caseBId, score, ruleHits },
      reason: 'duplicate_screen',
    });
    return rec;
  }

  // ───────────────────────────── Dépistage ─────────────────────────────

  /** Dépistage d'un intake par ses identifiants externes (AER, numéro de cas partenaire). */
  async screenIntake(tctx: TxRequestContext, intakeId: UUID): Promise<DuplicateScreenResult> {
    const intake = await this.intakes.require(intakeId);
    const found = new Map<UUID, { score: number; hits: string[] }>();
    const note = (caseId: UUID, score: number, hit: string) => {
      const cur = found.get(caseId);
      if (!cur || cur.score < score) found.set(caseId, { score, hits: [hit] });
    };
    if (intake.externalRef && intake.externalRefType === 'cv_aer') {
      for (const c of await this.repo.listCases({ limit: 1000 })) {
        if (c.cvAerNumber === intake.externalRef) note(c.id, 100, 'id_aer');
      }
    }
    if (intake.externalRef && intake.externalRefType === 'partner_case') {
      for (const o of await this.sameExternalRef(intake)) {
        if (o.caseId) note(o.caseId, 90, 'id_partner');
      }
    }
    let top: { id: UUID; score: number } | undefined;
    for (const [caseId, f] of found) {
      if (f.score < DUPLICATE_REVIEW_THRESHOLD) continue;
      await this.record(tctx, { intakeId }, caseId, f.score, f.hits);
      if (!top || f.score > top.score) top = { id: caseId, score: f.score };
    }
    const count = [...found.values()].filter((f) => f.score >= DUPLICATE_REVIEW_THRESHOLD).length;
    return { candidates: count, ...(top ? { topCaseId: top.id } : {}) };
  }

  private async sameExternalRef(intake: IntakeRecord): Promise<IntakeRecord[]> {
    return (await this.repo.listIntakes({ limit: 1000 })).filter(
      (o) =>
        o.id !== intake.id &&
        o.externalRefType === intake.externalRefType &&
        o.externalRef === intake.externalRef,
    );
  }

  /** `POST /intakes/{id}/duplicate-check`. */
  async checkIntake(ctx: RequestContext, intakeId: UUID) {
    return write(
      this.p,
      ctx,
      'm1.intake.validate',
      { entity: m1Ref('icsr_intake', intakeId) },
      async (tctx) => {
        await this.screenIntake(tctx, intakeId);
        const rows = (await this.store.list({ limit: 1000 })).filter(
          (r) => r.intakeId === intakeId,
        );
        return duplicateCheckResultSchema.parse({
          intakeId,
          candidates: await Promise.all(
            rows.map(async (r) => ({
              candidateId: r.id,
              caseId: r.caseBId,
              caseNumber: (await this.cases.requireCase(r.caseBId)).caseNumber,
              score: r.score,
              ruleHits: r.ruleHits,
            })),
          ),
        });
      },
    );
  }

  /** Dépistage d'un cas (données saisies) contre les autres cas ; candidats à revoir. */
  async screenCase(ctx: RequestContext, caseId: UUID): Promise<DuplicateView[]> {
    return write(
      this.p,
      ctx,
      'm1.case.edit',
      { entity: m1Ref('icsr_case', caseId) },
      async (tctx) => {
        const st = await this.cases.state(caseId);
        const mine = factsOfCase(st.case, st.sections);
        const out: DuplicateView[] = [];
        for (const other of await this.repo.listCases({ limit: 1000 })) {
          if (other.id === caseId || other.status === 'nullified') continue;
          const theirs = await this.factsOf(other.id);
          if (!theirs || !blocks(mine, theirs)) continue;
          const { score, ruleHits } = scoreFacts(mine, theirs);
          if (score < DUPLICATE_REVIEW_THRESHOLD) continue;
          out.push(
            this.view(await this.record(tctx, { caseAId: caseId }, other.id, score, ruleHits)),
          );
        }
        return out.sort((a, b) => b.score - a.score);
      },
    );
  }

  private async factsOf(caseId: UUID): Promise<DuplicateFacts | undefined> {
    try {
      const st = await this.cases.state(caseId);
      return factsOfCase(st.case, st.sections);
    } catch {
      return undefined;
    }
  }

  // ───────────────────────────── Liste et décision ─────────────────────────────

  /** `GET /duplicates`. */
  async list(ctx: RequestContext, query: { decision?: string[]; limit?: number }) {
    await this.p.authz.assert(ctx, 'm1.case.read');
    const rows = await this.store.list({
      ...(query.decision ? { decision: query.decision } : {}),
      limit: query.limit ?? 100,
    });
    return { items: rows.map((r) => this.view(r)), total: rows.length };
  }

  /**
   * `POST /duplicates/{id}/decision`. `not_duplicate` : une personne. `duplicate` ou `followup_of` :
   * deux personnes distinctes, dont un `medical_reviewer`, sur le même cas principal.
   */
  async decide(ctx: RequestContext, id: UUID, input: unknown): Promise<DuplicateView> {
    const body = parseInput<DecisionBody>(duplicateDecisionBodySchema, input);
    return write(this.p, ctx, 'm1.duplicate.decide', undefined, async (tctx) => {
      const rec = await this.store.get(id);
      if (!rec) fail('NOT_FOUND', 'duplicate_not_found', { duplicateId: id });
      if (rec.decision !== 'pending') fail('INVALID_STATE', 'duplicate_already_decided');
      const now = nowIso(this.p.clock);
      const before = this.view(rec);
      if (body.decision === 'not_duplicate') {
        const done: DuplicateRecord = {
          ...rec,
          decision: 'not_duplicate',
          decidedById: ctx.actor.id,
          decidedAt: now,
          rationale: body.rationale,
        };
        await this.store.save(tctx, done);
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: m1Ref('icsr_duplicate_candidate', id),
          before,
          after: this.view(done),
          reason: body.rationale,
        });
        return this.view(done);
      }
      const master = body.masterCaseId as UUID;
      if (master !== rec.caseBId && master !== rec.caseAId) {
        fail('VALIDATION', 'master_not_in_pair');
      }
      const first = rec.firstApproval;
      if (!first) {
        const pending: DuplicateRecord = {
          ...rec,
          firstApproval: {
            userId: ctx.actor.id,
            roles: [...ctx.actor.roles],
            decision: body.decision as 'duplicate' | 'followup_of',
            masterCaseId: master,
            rationale: body.rationale,
            at: now,
          },
        };
        await this.store.save(tctx, pending);
        await audit(this.p, tctx, {
          action: 'update',
          entity: m1Ref('icsr_duplicate_candidate', id),
          reason: body.rationale,
          metadata: { firstApproval: body.decision, masterCaseId: master },
        });
        return this.view(pending);
      }
      if (first.userId === ctx.actor.id) fail('FORBIDDEN', 'two_person_rule');
      if (first.decision !== body.decision || first.masterCaseId !== master) {
        fail('CONFLICT', 'second_approval_differs');
      }
      if (
        !first.roles.includes(DUPLICATE_REVIEWER_ROLE) &&
        !ctx.actor.roles.includes(DUPLICATE_REVIEWER_ROLE)
      ) {
        fail('FORBIDDEN', 'medical_reviewer_required');
      }
      const done: DuplicateRecord = {
        ...rec,
        decision: body.decision as 'duplicate' | 'followup_of',
        masterCaseId: master,
        decidedById: ctx.actor.id,
        decidedAt: now,
        rationale: body.rationale,
      };
      await this.store.save(tctx, done);
      await this.apply(tctx, ctx, done, body.rationale);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: m1Ref('icsr_duplicate_candidate', id),
        before,
        after: this.view(done),
        reason: body.rationale,
        metadata: { approvedBy: [first.userId, ctx.actor.id] },
      });
      return this.view(done);
    });
  }

  /** Effets d'une fusion confirmée. */
  private async apply(
    tctx: TxRequestContext,
    ctx: RequestContext,
    rec: DuplicateRecord,
    rationale: string,
  ): Promise<void> {
    const master = rec.masterCaseId as UUID;
    if (rec.intakeId) {
      // Les renseignements de la réception sont rattachés au cas principal.
      const intake = await this.intakes.require(rec.intakeId);
      if (intake.status === 'valid') {
        await this.intakes.link(tctx, rec.intakeId, 'duplicate', master, rationale);
      }
      return;
    }
    if (rec.decision !== 'duplicate' || !rec.caseAId) return;
    const dupId = master === rec.caseBId ? rec.caseAId : rec.caseBId;
    await publish(this.p, tctx, icsrCaseDuplicateConfirmed, {
      masterCaseId: master,
      duplicateCaseId: dupId,
    });
    const dup = await this.cases.requireCase(dupId);
    if (dup.status === 'acknowledged' && this.nullification) {
      // Déjà déclaré à Santé Canada : annulation à faire signer par pv_head (REQ-M1-016).
      await this.nullification.propose(ctx, dupId, {
        reasonCode: 'duplicate',
        reason: rationale,
        masterCaseId: master,
      });
    }
  }
}
