/**
 * Évaluations des risques pour la santé (ERS, lot M4-06 ; M4 §3.1 B) : danger, population exposée,
 * probabilité × gravité → classe proposée (assistant, REQ-M4-005), nécessité médicale (11 rubriques
 * de l'annexe A) et risque de pénurie (REQ-M4-011), décision signée par le responsable AQ. **La
 * signature de la décision fixe le jour 0 du rappel (`decidedAt` = `M4Recall.decisionAt`).**
 *
 * @packageDocumentation
 */
import type { JsonValue, RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  m4HhaCreateBodySchema,
  m4HhaDecideBodySchema,
  m4HhaPatchBodySchema,
  supplyHhaDecided,
  type m4HhaSchema,
} from '@biovigil/contracts/m4';
import type { z } from 'zod';
import type { M4NumberAllocator } from '../common/numbering.js';
import {
  audit,
  consumeSignature,
  m4Fail,
  m4Ref,
  newId,
  nowIso,
  parseM4Input,
  publish,
  signatureChallenge,
  torontoYear,
  write,
  type M4Platform,
} from '../common/platform.js';
import type { ComplaintService } from '../complaints/complaint.service.js';
import type { HhaRow } from '../store/model.js';
import { mustGet, type M4Store } from '../store/store.js';

/** Vue d'une ERS. */
export type HhaView = z.infer<typeof m4HhaSchema>;
/** Corps d'une décision. */
export type HhaDecision = z.infer<typeof m4HhaDecideBodySchema>;

/** Rubriques de l'annexe A de GUI-0039 (nécessité médicale). */
export const ANNEX_A_SECTIONS = Array.from({ length: 11 }, (_, i) => `A${i + 1}`);

/**
 * Assistant de classe (GUI-0039, POL-0016 ; REQ-M4-005) : type I si des conséquences graves ou le
 * décès sont raisonnablement probables ; type II pour des conséquences temporaires ou une faible
 * probabilité de conséquences graves ; type III si aucune conséquence indésirable n'est probable.
 * Proposition seulement : la classe retenue est signée par le responsable AQ.
 */
export function proposeRecallClass(probability: string, severity: string): 'I' | 'II' | 'III' {
  if (severity === 'life_threatening') return probability === 'low' ? 'II' : 'I';
  if (severity === 'serious') return probability === 'low' ? 'II' : 'I';
  if (severity === 'moderate') return 'II';
  return probability === 'high' ? 'II' : 'III';
}

const entity = (id: UUID) => m4Ref('hha', id);
const PROOF_PLACEHOLDER = (id: UUID) => ({ challengeId: id, idToken: 'pending.pending.pending' });

/** Instantané signé de la décision (calculé côté serveur). */
export function decisionSnapshot(h: HhaRow, decision: HhaDecision): JsonValue {
  return {
    id: h.id,
    number: h.number,
    hazard: h.hazard,
    probability: h.probability,
    severity: h.severity,
    medicalNecessity: h.medicalNecessity,
    shortageRisk: h.shortageRisk,
    decision: decision.decision,
    proposedClass: decision.proposedClass ?? null,
    recall: (decision.recall ?? null) as JsonValue,
  };
}

/** Création du rappel à la signature (branchée par le lot M4-07). */
export type RecallFromHha = (
  tctx: TxRequestContext,
  hha: HhaRow,
  decision: HhaDecision,
) => Promise<UUID>;

/** Service des ERS. */
export class HhaService {
  /** Création du rappel (M4-07). */
  recallFactory: RecallFromHha | undefined;

  constructor(
    private readonly p: M4Platform,
    private readonly store: M4Store,
    private readonly numbers: M4NumberAllocator,
    private readonly complaints: ComplaintService,
  ) {}

  private async view(row: HhaRow): Promise<HhaView> {
    const recalls = await this.recallIdFor(row.id);
    return {
      id: row.id,
      number: row.number,
      sourceType: row.sourceType as HhaView['sourceType'],
      sourceId: row.sourceId,
      hazard: row.hazard,
      exposedPopulation: row.exposedPopulation,
      probability: row.probability as HhaView['probability'],
      severity: row.severity as HhaView['severity'],
      proposedClass: row.proposedClass,
      medicalNecessity: row.medicalNecessity as HhaView['medicalNecessity'],
      shortageRisk: row.shortageRisk,
      decision: row.decision as HhaView['decision'],
      decidedAt: row.decidedAt,
      documentVersionId: row.documentVersionId,
      recallId: recalls,
    };
  }

  /** Rappel créé par la décision (lu par le lot M4-07). */
  recallIdFor: (hhaId: UUID) => Promise<UUID | null> = async () => null;

  async get(ctx: RequestContext, id: UUID): Promise<HhaView> {
    await this.p.authz.assert(ctx, 'm4.hha.read');
    return this.view(await mustGet(this.store, 'm4HealthHazardAssessment', id));
  }

  /** `POST /hha`. La classe proposée par défaut vient de l'assistant. */
  async create(ctx: RequestContext, raw: unknown): Promise<HhaView> {
    const body = parseM4Input(m4HhaCreateBodySchema, raw);
    const row = await write(this.p, ctx, 'm4.hha.edit', undefined, async (tctx) => {
      const now = nowIso(this.p.clock);
      const h: HhaRow = {
        id: newId(this.p.clock),
        number: await this.numbers.next(tctx, 'ERS', torontoYear(now)),
        sourceType: body.sourceType,
        sourceId: body.sourceId ?? null,
        hazard: body.hazard,
        exposedPopulation: body.exposedPopulation,
        probability: body.probability,
        severity: body.severity,
        proposedClass: body.proposedClass ?? proposeRecallClass(body.probability, body.severity),
        medicalNecessity: body.medicalNecessity as JsonValue,
        shortageRisk: body.shortageRisk,
        decision: null,
        decidedAt: null,
        decisionSignatureId: null,
        documentVersionId: null,
        createdAt: now,
      };
      await this.store.insert(tctx, 'm4HealthHazardAssessment', h);
      await audit(this.p, tctx, {
        action: 'create',
        entity: entity(h.id),
        after: { number: h.number, sourceType: h.sourceType, proposedClass: h.proposedClass },
      });
      if (h.sourceType === 'complaint' && h.sourceId) {
        await this.complaints.attachHha(tctx, h.sourceId, h.id);
      }
      return h;
    });
    return this.view(row);
  }

  /** `PATCH /hha/{id}` (avant la décision seulement). */
  async patch(ctx: RequestContext, id: UUID, raw: unknown, reason: string): Promise<HhaView> {
    const body = parseM4Input(m4HhaPatchBodySchema, raw);
    const row = await write(this.p, ctx, 'm4.hha.edit', { entity: entity(id) }, async (tctx) => {
      const h = await mustGet(this.store, 'm4HealthHazardAssessment', id, tctx);
      if (h.decidedAt) m4Fail('M4_INVALID_TRANSITION', { entity: 'hha', from: 'decided' });
      const before = { ...h } as unknown as JsonValue;
      Object.assign(h, body);
      await this.store.update(tctx, 'm4HealthHazardAssessment', h);
      await audit(this.p, tctx, {
        action: 'update',
        entity: entity(id),
        before,
        after: h as unknown as JsonValue,
        reason,
      });
      return h;
    });
    return this.view(row);
  }

  /** Contrôles d'une décision de rappel (REQ-M4-005, -008, -011). */
  private checkDecision(h: HhaRow, d: HhaDecision): void {
    if (d.decision !== 'recall') return;
    const sections = (h.medicalNecessity as { sections?: { code: string }[] }).sections ?? [];
    const codes = new Set(sections.map((s) => s.code));
    const missing = ANNEX_A_SECTIONS.filter((c) => !codes.has(c));
    if (missing.length > 0) m4Fail('M4_MISSING_FIELD', { field: 'medicalNecessity', missing });
    const r = d.recall;
    if (!r) return m4Fail('M4_MISSING_FIELD', { field: 'recall' });
    const retail = ['retail_pharmacy', 'hospital', 'clinic'];
    if (!r.levels.some((l) => retail.includes(l)) && !r.retailExclusionJustification) {
      m4Fail('M4_MISSING_FIELD', { field: 'retailExclusionJustification' });
    }
    if (r.orderedByMinister && !r.orderReceivedAt) {
      m4Fail('M4_MISSING_FIELD', { field: 'orderReceivedAt' });
    }
  }

  /** Défi de signature de la décision (instantané calculé côté serveur). */
  async decisionChallenge(ctx: RequestContext, id: UUID, raw: Record<string, unknown>) {
    // La preuve n'existe pas encore : la décision est validée avec une preuve de forme.
    const d = parseM4Input(m4HhaDecideBodySchema, { ...raw, esign: PROOF_PLACEHOLDER(id) });
    await this.p.authz.assert(ctx, 'm4.hha.decide', { entity: entity(id) });
    const h = await mustGet(this.store, 'm4HealthHazardAssessment', id);
    this.checkDecision(h, d);
    return signatureChallenge(this.p, ctx, entity(id), decisionSnapshot(h, d), 'approved');
  }

  /**
   * `POST /hha/{id}/decide` : signature `approved` du responsable AQ ; l'instant de la signature
   * est le jour 0 du rappel ; un rappel est créé et ses échéances sont programmées (M4-07).
   */
  async decide(
    ctx: RequestContext,
    id: UUID,
    raw: unknown,
  ): Promise<{ hha: HhaView; recallId: UUID | null }> {
    const d = parseM4Input(m4HhaDecideBodySchema, raw);
    const out = await write(this.p, ctx, 'm4.hha.decide', { entity: entity(id) }, async (tctx) => {
      const h = await mustGet(this.store, 'm4HealthHazardAssessment', id, tctx);
      if (h.decidedAt) m4Fail('M4_INVALID_TRANSITION', { entity: 'hha', from: 'decided' });
      this.checkDecision(h, d);
      const snapshot = decisionSnapshot(h, d);
      const sig = await consumeSignature(this.p, tctx, d.esign, 'approved', {
        entity: entity(id),
        snapshot,
      });
      Object.assign(h, {
        decision: d.decision,
        proposedClass: d.proposedClass ?? h.proposedClass,
        decidedAt: sig.signedAt,
        decisionSignatureId: sig.id,
      });
      await this.store.update(tctx, 'm4HealthHazardAssessment', h);
      await audit(this.p, tctx, {
        action: 'sign',
        entity: entity(id),
        after: { decision: h.decision, proposedClass: h.proposedClass, decidedAt: h.decidedAt },
        metadata: { signatureId: sig.id, flags: await this.p.flags.snapshot() },
      });
      await publish(this.p, tctx, supplyHhaDecided, {
        hhaId: id,
        decision: d.decision,
        ...(h.proposedClass ? { proposedClass: h.proposedClass } : {}),
        decidedAt: sig.signedAt,
      });
      let recallId: UUID | null = null;
      if (d.decision === 'recall') {
        if (!this.recallFactory) m4Fail('M4_MISSING_FIELD', { field: 'recallFactory' });
        recallId = await this.recallFactory(tctx, h, d);
      }
      return { h, recallId };
    });
    return { hha: await this.view(out.h), recallId: out.recallId };
  }
}
