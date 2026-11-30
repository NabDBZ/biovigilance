/**
 * Échanges avec les concédants et partenaires (lot M1-29, REQ-M1-017). Conditions d'entente
 * (`IcsrSdeaTerms`) signées par `pv_head`, échanges entrants et sortants avec le calcul du retard
 * contre les délais de l'entente (indicateur, jamais un report du jour 0 de Biomed), réconciliation
 * périodique avec la liste du partenaire (écarts : identifiants de cas seulement) et rapport signé.
 *
 * **`TransferGuard`** : tout échange sortant contient des renseignements de cas (valeur prudente :
 * PII présumée quel que soit le canal) ; vers une organisation hors Québec (Rusan, Inde), il est
 * **refusé** sans autorisation de transfert valide (EFVP + entente écrite, Loi 25 art. 17) et rien
 * n'est enregistré. L'organisation du partenaire inconnue est refusée. Le DAMM reste Biomed : le
 * partenaire ne soumet jamais à Santé Canada pour Biomed (`hcSubmitter = biomed`).
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type JsonValue,
  type RequestContext,
  type SignatureChallenge,
  type TransferGuard,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import type {
  sdeaTermsSchema} from '@biovigil/contracts/m1';
import {
  partnerExchangeCreateBodySchema,
  reconciliationCreateBodySchema,
  sdeaTermsPutBodySchema,
  sdeaTermsSignChallengeBodySchema,
} from '@biovigil/contracts/m1';
import type { z } from 'zod';
import type { CaseService } from '../cases/case.service.js';
import { signedTargetHash } from '../cases/snapshot.js';
import {
  audit,
  fail,
  m1Ref,
  newId,
  nowIso,
  parseInput,
  write,
  type M1Platform,
} from '../common/platform.js';
import { torontoIsoDate } from '../common/time.js';
import { endOfDayPlus } from '../deadlines/m1-deadlines.service.js';
import type { ImportFileSource } from '../intake/connectors/connectors.service.js';
import type { IcsrRepository } from '../store/repository.js';
import type { SdeaTermsRecord } from '../store/model.js';
import type {
  PartnerExchangeRecord,
  PartnerStore,
  ReconciliationDiscrepancy,
  ReconciliationRecord,
} from './store.js';

/** Organisation d'un partenaire (référentiel de M0). */
export interface PartnerDirectory {
  organizationOf(partnerId: UUID): Promise<UUID | undefined>;
}

/** Finalité d'une communication de cas à un partenaire (autorisation de transfert). */
export const PARTNER_EXCHANGE_PURPOSE = 'icsr_exchange';

type Terms = z.infer<typeof sdeaTermsSchema>;
type ExchangeBody = z.infer<typeof partnerExchangeCreateBodySchema>;

/** Dépôt du rapport de réconciliation dans le dépôt documentaire (port). */
export interface ReconciliationReportSink {
  deposit(
    ctx: RequestContext,
    input: { bytes: Uint8Array; filename: string; title: string },
  ): Promise<{ documentVersionId: UUID }>;
}

/** Dépendances du service. */
export interface PartnerServiceDeps {
  store: PartnerStore;
  directory: PartnerDirectory;
  transferGuard?: TransferGuard;
  files?: ImportFileSource;
  reports?: ReconciliationReportSink;
}

/** Service des partenaires. */
export class PartnerService {
  constructor(
    private readonly p: M1Platform,
    private readonly repo: IcsrRepository,
    private readonly cases: CaseService,
    private readonly deps: PartnerServiceDeps,
  ) {}

  // ───────────────────────────── Conditions d'entente ─────────────────────────────

  private toRecord(partnerId: UUID, t: Terms, id: UUID): SdeaTermsRecord {
    return {
      id,
      partnerId,
      agreementDocumentId: t.agreementDocumentId as UUID,
      effectiveFrom: t.effectiveFrom,
      ...(t.effectiveTo ? { effectiveTo: t.effectiveTo } : {}),
      productIds: t.productIds as UUID[],
      inboundSeriousDays: t.inboundSeriousDays,
      inboundNonSeriousDays: t.inboundNonSeriousDays,
      outboundSeriousDays: t.outboundSeriousDays,
      outboundNonSeriousDays: t.outboundNonSeriousDays,
      dayType: t.dayType,
      exchangeFormat: t.exchangeFormat,
      literatureOwner: t.literatureOwner,
      foreignCasesScope: t.foreignCasesScope,
      reconciliationFrequency: t.reconciliationFrequency,
    };
  }

  /** `GET /partners/{id}/sdea-terms`. */
  async getTerms(ctx: RequestContext, partnerId: UUID) {
    await this.p.authz.assert(ctx, 'm1.sdea_terms.read');
    return { items: await this.repo.listSdeaTerms(partnerId) };
  }

  /** `POST /partners/{id}/sdea-terms/sign-challenge`. */
  async termsChallenge(
    ctx: RequestContext,
    partnerId: UUID,
    input: unknown,
  ): Promise<SignatureChallenge> {
    await this.p.authz.assert(ctx, 'm1.sdea_terms.manage');
    const { terms } = parseInput<{ terms: Terms }>(sdeaTermsSignChallengeBodySchema, input);
    return this.p.esign.createChallenge(ctx, {
      target: {
        kind: 'entity_snapshot',
        entity: m1Ref('icsr_sdea_terms', partnerId),
        snapshot: this.termsSnapshot(partnerId, terms),
      },
      meaning: 'approved',
    });
  }

  private termsSnapshot(partnerId: UUID, t: Terms): JsonValue {
    return JSON.parse(JSON.stringify({ partnerId, terms: t })) as JsonValue;
  }

  /** `PUT /partners/{id}/sdea-terms` (signé par `pv_head`) : nouvelle version des conditions. */
  async putTerms(ctx: RequestContext, partnerId: UUID, input: unknown) {
    const body = parseInput<{ terms: Terms; esign: { challengeId: UUID; idToken: string } }>(
      sdeaTermsPutBodySchema,
      input,
    );
    return write(
      this.p,
      ctx,
      'm1.sdea_terms.manage',
      { entity: m1Ref('icsr_sdea_terms', partnerId) },
      async (tctx) => {
        const signature = await this.p.esign.sign(tctx, {
          challengeId: body.esign.challengeId as never,
          idToken: body.esign.idToken as never,
        });
        const entity = m1Ref('icsr_sdea_terms', partnerId);
        if (
          signature.signedHash !==
          signedTargetHash(entity, this.termsSnapshot(partnerId, body.terms))
        ) {
          throw new BiovigilError('HASH_MISMATCH', 'm1.errors.terms_changed', { partnerId });
        }
        const prior = await this.repo.listSdeaTerms(partnerId);
        // Les conditions antérieures encore ouvertes cessent à l'entrée en vigueur des nouvelles.
        for (const old of prior) {
          if (!old.effectiveTo || old.effectiveTo > body.terms.effectiveFrom) {
            await this.repo.saveSdeaTerms(tctx, { ...old, effectiveTo: body.terms.effectiveFrom });
          }
        }
        const rec = this.toRecord(partnerId, body.terms, newId(this.p.clock));
        await this.repo.saveSdeaTerms(tctx, rec);
        await audit(this.p, tctx, {
          action: 'sign',
          entity: m1Ref('icsr_sdea_terms', rec.id),
          after: JSON.parse(JSON.stringify(rec)) as JsonValue,
          metadata: { partnerId, signatureId: signature.id, hcSubmitter: 'biomed' },
        });
        return { ...rec, signatureId: signature.id };
      },
    );
  }

  private async activeTerms(partnerId: UUID, at: string): Promise<SdeaTermsRecord | undefined> {
    return (await this.repo.listSdeaTerms(partnerId))
      .filter((t) => t.effectiveFrom <= at && (!t.effectiveTo || t.effectiveTo > at))
      .at(-1);
  }

  // ───────────────────────────── Échanges ─────────────────────────────

  /** `POST /cases/{id}/exchanges` (REQ-M1-017). */
  async createExchange(ctx: RequestContext, caseId: UUID, input: unknown) {
    const body = parseInput<ExchangeBody>(partnerExchangeCreateBodySchema, input);
    return write(
      this.p,
      ctx,
      'm1.partner_exchange.create',
      { entity: m1Ref('icsr_case', caseId) },
      async (tctx) => {
        const st = await this.cases.state(caseId, body.versionNo);
        const now = nowIso(this.p.clock);
        const partnerId = body.partnerId as UUID;
        const terms = await this.activeTerms(partnerId, now);
        let authorizationId: UUID | undefined;
        if (body.direction === 'outbound') {
          authorizationId = await this.guard(ctx, partnerId);
        }
        const serious = st.case.isSerious;
        const days = !terms
          ? undefined
          : body.direction === 'inbound'
            ? serious
              ? terms.inboundSeriousDays
              : terms.inboundNonSeriousDays
            : serious
              ? terms.outboundSeriousDays
              : terms.outboundNonSeriousDays;
        // Jours civils (valeur prudente : le jour ouvrable n'est pas approuvé).
        const base =
          body.direction === 'inbound'
            ? (body.partnerAwareAt ?? st.case.initialReceiptAt)
            : (st.version.day0At ?? st.case.day0At);
        const dueAt = days === undefined ? undefined : endOfDayPlus(torontoIsoDate(base), days);
        const exchangedAt = body.exchangedAt;
        const late =
          dueAt && exchangedAt
            ? Math.max(0, Math.ceil((Date.parse(exchangedAt) - Date.parse(dueAt)) / 86_400_000))
            : undefined;
        const rec: PartnerExchangeRecord = {
          id: newId(this.p.clock),
          partnerId,
          caseId,
          caseVersionId: st.version.id,
          versionNo: st.version.versionNo,
          direction: body.direction,
          ...(body.partnerCaseNo ? { partnerCaseNo: body.partnerCaseNo } : {}),
          ...(body.partnerAwareAt ? { partnerAwareAt: body.partnerAwareAt } : {}),
          ...(dueAt ? { dueAt } : {}),
          ...(exchangedAt ? { exchangedAt } : {}),
          method: body.method,
          ...(late !== undefined ? { lateDays: late } : {}),
          ...(authorizationId ? { transferAuthorizationId: authorizationId } : {}),
        };
        await this.deps.store.saveExchange(tctx, rec);
        await audit(this.p, tctx, {
          action: 'create',
          entity: m1Ref('icsr_partner_exchange', rec.id),
          after: this.exchangeView(rec) as unknown as JsonValue,
          reason: `partner_exchange_${body.direction}`,
          metadata: {
            caseId,
            direction: body.direction,
            termsId: terms?.id ?? null,
            transferAuthorizationId: authorizationId ?? null,
          },
        });
        return this.exchangeView(rec);
      },
    );
  }

  /** Contrôle `TransferGuard` d'un envoi vers l'organisation du partenaire. */
  private async guard(ctx: RequestContext, partnerId: UUID): Promise<UUID | undefined> {
    if (!this.deps.transferGuard) {
      throw new BiovigilError('TRANSFER_NOT_AUTHORIZED', 'm1.errors.transfer_guard_unavailable');
    }
    const organizationId = await this.deps.directory.organizationOf(partnerId);
    if (!organizationId) {
      throw new BiovigilError('TRANSFER_NOT_AUTHORIZED', 'm1.errors.partner_organization_unknown', {
        partnerId,
      });
    }
    const r = await this.deps.transferGuard.assertAllowed(ctx, {
      organizationId,
      containsPii: true,
      purpose: PARTNER_EXCHANGE_PURPOSE,
    });
    return r.authorizationId;
  }

  private exchangeView(r: PartnerExchangeRecord) {
    return {
      id: r.id,
      partnerId: r.partnerId,
      caseId: r.caseId,
      ...(r.versionNo ? { versionNo: r.versionNo } : {}),
      direction: r.direction,
      ...(r.partnerCaseNo ? { partnerCaseNo: r.partnerCaseNo } : {}),
      ...(r.partnerAwareAt ? { partnerAwareAt: r.partnerAwareAt } : {}),
      ...(r.dueAt ? { dueAt: r.dueAt } : {}),
      ...(r.exchangedAt ? { exchangedAt: r.exchangedAt } : {}),
      method: r.method,
      ...(r.messageId ? { messageId: r.messageId } : {}),
      ...(r.acknowledgedAt ? { acknowledgedAt: r.acknowledgedAt } : {}),
      ...(r.lateDays !== undefined ? { lateDays: r.lateDays } : {}),
    };
  }

  /** `GET /partners/{id}/exchanges` (hors catalogue). */
  async listExchanges(ctx: RequestContext, partnerId: UUID) {
    await this.p.authz.assert(ctx, 'm1.partner_exchange.read');
    return {
      items: (await this.deps.store.listExchanges({ partnerId })).map((e) => this.exchangeView(e)),
    };
  }

  // ───────────────────────────── Réconciliation ─────────────────────────────

  /** `POST /partners/{id}/reconciliations` : compare les échanges de la période à la liste du partenaire. */
  async reconcile(ctx: RequestContext, partnerId: UUID, input: unknown) {
    const body = parseInput<z.infer<typeof reconciliationCreateBodySchema>>(
      reconciliationCreateBodySchema,
      input,
    );
    if (!this.deps.files) fail('INVALID_STATE', 'reconciliation_source_unavailable');
    await this.p.authz.assert(ctx, 'm1.reconciliation.run');
    const bytes = await this.deps.files.read(ctx, body.partnerListFileId as UUID);
    const partnerRows = parsePartnerList(new TextDecoder().decode(bytes));
    return write(this.p, ctx, 'm1.reconciliation.run', undefined, async (tctx) => {
      const exchanges = (await this.deps.store.listExchanges({ partnerId })).filter((e) => {
        const d = torontoIsoDate(
          e.exchangedAt ?? e.partnerAwareAt ?? e.dueAt ?? nowIso(this.p.clock),
        );
        return d >= body.periodStart && d <= body.periodEnd;
      });
      const caseNumbers = new Map<UUID, string>();
      for (const e of exchanges) {
        if (!caseNumbers.has(e.caseId)) {
          caseNumbers.set(e.caseId, (await this.cases.requireCase(e.caseId)).caseNumber);
        }
      }
      const discrepancies: ReconciliationDiscrepancy[] = [];
      const byPartnerNo = new Map(
        exchanges.filter((e) => e.partnerCaseNo).map((e) => [e.partnerCaseNo as string, e]),
      );
      for (const row of partnerRows) {
        const mine = byPartnerNo.get(row.partnerCaseNo);
        if (!mine) {
          discrepancies.push({ partnerCaseNo: row.partnerCaseNo, issue: 'missing_at_biomed' });
        } else if (row.caseNumber && row.caseNumber !== caseNumbers.get(mine.caseId)) {
          discrepancies.push({
            partnerCaseNo: row.partnerCaseNo,
            caseNumber: caseNumbers.get(mine.caseId) as string,
            issue: 'data_mismatch',
          });
        }
      }
      const listed = new Set(partnerRows.map((r) => r.partnerCaseNo));
      for (const e of exchanges) {
        const cn = caseNumbers.get(e.caseId) as string;
        if (e.partnerCaseNo && !listed.has(e.partnerCaseNo)) {
          discrepancies.push({
            partnerCaseNo: e.partnerCaseNo,
            caseNumber: cn,
            issue: 'missing_at_partner',
          });
        }
        if (e.lateDays && e.lateDays > 0) {
          discrepancies.push({
            ...(e.partnerCaseNo ? { partnerCaseNo: e.partnerCaseNo } : {}),
            caseNumber: cn,
            issue: 'late',
          });
        }
      }
      const rec: ReconciliationRecord = {
        id: newId(this.p.clock),
        partnerId,
        periodStart: body.periodStart,
        periodEnd: body.periodEnd,
        biomedCount: exchanges.length,
        partnerCount: partnerRows.length,
        discrepancies,
        status: discrepancies.length === 0 ? 'resolved' : 'open',
      };
      if (this.deps.reports) {
        const text = reconciliationReport(rec);
        rec.documentVersionId = (
          await this.deps.reports.deposit(ctx, {
            bytes: new TextEncoder().encode(text),
            filename: `reconciliation-${partnerId}-${body.periodStart}.txt`,
            title: `Réconciliation ${body.periodStart} — ${body.periodEnd}`,
          })
        ).documentVersionId;
      }
      await this.deps.store.saveReconciliation(tctx, rec);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m1Ref('icsr_partner_reconciliation', rec.id),
        after: JSON.parse(JSON.stringify({ ...rec })) as JsonValue,
        reason: 'partner_reconciliation',
        metadata: { partnerId, discrepancies: discrepancies.length },
      });
      return this.reconciliationView(rec);
    });
  }

  private reconciliationView(r: ReconciliationRecord) {
    return {
      id: r.id,
      partnerId: r.partnerId,
      periodStart: r.periodStart,
      periodEnd: r.periodEnd,
      biomedCount: r.biomedCount,
      partnerCount: r.partnerCount,
      discrepancies: r.discrepancies,
      status: r.status,
      ...(r.documentVersionId ? { documentVersionId: r.documentVersionId } : {}),
    };
  }

  /** `GET /partners/{id}/reconciliations` (hors catalogue). */
  async listReconciliations(ctx: RequestContext, partnerId: UUID) {
    await this.p.authz.assert(ctx, 'm1.reconciliation.run');
    return {
      items: (await this.deps.store.listReconciliations(partnerId)).map((r) => ({
        ...this.reconciliationView(r),
        signed: Boolean(r.signatureId),
      })),
    };
  }

  private reconciliationSnapshot(r: ReconciliationRecord): JsonValue {
    return JSON.parse(
      JSON.stringify({
        partnerId: r.partnerId,
        period: [r.periodStart, r.periodEnd],
        counts: [r.biomedCount, r.partnerCount],
        discrepancies: r.discrepancies,
        documentVersionId: r.documentVersionId ?? null,
      }),
    ) as JsonValue;
  }

  /** Défi de signature du rapport de réconciliation (hors catalogue). */
  async reconciliationChallenge(ctx: RequestContext, id: UUID): Promise<SignatureChallenge> {
    await this.p.authz.assert(ctx, 'm1.sdea_terms.manage');
    const r = await this.deps.store.getReconciliation(id);
    if (!r) fail('NOT_FOUND', 'reconciliation_not_found', { id });
    return this.p.esign.createChallenge(ctx, {
      target: {
        kind: 'entity_snapshot',
        entity: m1Ref('icsr_partner_reconciliation', id),
        snapshot: this.reconciliationSnapshot(r),
      },
      meaning: 'approved',
    });
  }

  /** Signature du rapport de réconciliation par `pv_head` (hors catalogue). */
  async signReconciliation(
    ctx: RequestContext,
    id: UUID,
    esign: { challengeId: UUID; idToken: string },
  ) {
    return write(this.p, ctx, 'm1.sdea_terms.manage', undefined, async (tctx) => {
      const r = await this.deps.store.getReconciliation(id);
      if (!r) fail('NOT_FOUND', 'reconciliation_not_found', { id });
      if (r.signatureId) fail('INVALID_STATE', 'reconciliation_already_signed');
      const entity = m1Ref('icsr_partner_reconciliation', id);
      const signature = await this.p.esign.sign(tctx, {
        challengeId: esign.challengeId as never,
        idToken: esign.idToken as never,
      });
      if (signature.signedHash !== signedTargetHash(entity, this.reconciliationSnapshot(r))) {
        throw new BiovigilError('HASH_MISMATCH', 'm1.errors.reconciliation_changed', { id });
      }
      const next = {
        ...r,
        signatureId: signature.id,
        signedAt: nowIso(this.p.clock),
        status: r.discrepancies.length ? ('open' as const) : ('resolved' as const),
      };
      await this.deps.store.saveReconciliation(tctx, next);
      await audit(this.p, tctx, {
        action: 'sign',
        entity,
        metadata: { signatureId: signature.id, discrepancies: r.discrepancies.length },
      });
      return { ...this.reconciliationView(next), signed: true };
    });
  }
}

/** Liste du partenaire : CSV avec `partner_case_no` et, facultativement, `case_number`. */
export function parsePartnerList(text: string): { partnerCaseNo: string; caseNumber?: string }[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const header = (lines[0] ?? '').split(/[;,\t]/).map((h) => h.trim().toLowerCase());
  const a = header.indexOf('partner_case_no');
  const b = header.indexOf('case_number');
  if (a < 0) return [];
  return lines.slice(1).flatMap((l) => {
    const cells = l.split(/[;,\t]/).map((c) => c.trim());
    const no = cells[a];
    if (!no) return [];
    const cn = b >= 0 ? cells[b] : undefined;
    return [{ partnerCaseNo: no, ...(cn ? { caseNumber: cn } : {}) }];
  });
}

/** Rapport de réconciliation (identifiants de cas seulement, aucune PII). */
export function reconciliationReport(r: ReconciliationRecord): string {
  return [
    `Réconciliation ${r.periodStart} — ${r.periodEnd}`,
    `Cas Biomed : ${r.biomedCount} ; cas du partenaire : ${r.partnerCount}`,
    ...r.discrepancies.map((d) =>
      `- ${d.issue} ${d.partnerCaseNo ?? ''} ${d.caseNumber ?? ''}`.trimEnd(),
    ),
  ].join('\n');
}

/** Utilitaire de transaction pour les appelants externes. */
export type PartnerTx = TxRequestContext;
