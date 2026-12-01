/**
 * Transmission des cas de littérature à M1 et liens retour (lot M3-10 ; spec §3.1 étape 10,
 * §11, INT-06) :
 * - `POST /api/v1/m1/cases/from-literature` (DC-M3-01), **idempotent sur `m3OutcomeId`** : seul
 *   chemin de création d'un cas de littérature ; jour 0 et base transmis, marque non identifiée
 *   signalée ; coordonnées de l'auteur correspondant déchiffrées pour M1 seulement (PII) ;
 * - M1 indisponible : `handoffStatus = failed`, file de réessai (`retryFailed`, passe
 *   quotidienne et relance manuelle), échéance `M3_LIT_CASE_HANDOFF` maintenue (escalade
 *   immédiate au `pv_head`) ; reprise sans doublon grâce à l'idempotence de M1 ;
 * - réponse avec `caseId` ou événement `icsr.case.created` (`sourceRef` = issue M3) :
 *   `m1CaseId`, `literature.case.handed_off`, échéance satisfaite ; `icsr.case.nullified` :
 *   annotation auditée (aucune suppression).
 *
 * REQ-M3-009, REQ-M3-010, REQ-M3-011, REQ-M3-018.
 *
 * @packageDocumentation
 */
import type { RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import { literatureCaseHandedOff, type M3Day0Basis } from '@biovigil/contracts/m3';
import { M1UnavailableError, type M1LiteratureCaseBody } from '../adapters/m1/m1.port.js';
import { meetM3 } from '../common/deadlines.js';
import {
  audit,
  json,
  m3Fail,
  m3Ref,
  nowIso,
  publish,
  write,
  type M3Platform,
} from '../common/platform.js';
import { citationOf } from '../outcomes/outcome.service.js';
import type { ArticleRow, OutcomeRow } from '../store/model.js';
import type { M3Store } from '../store/store.js';

const outcomeRef = (id: UUID) => m3Ref('m3_article_outcome', id);

/** Base du jour 0 de M3 → énumération de M1 (`LITERATURE_DAY0_BASES`). */
export const M1_DAY0_BASIS: Record<M3Day0Basis, M1LiteratureCaseBody['day0Basis']> = {
  notice_retrieval: 'search_run_date',
  conference_abstract: 'search_run_date',
  full_text_receipt: 'full_text_obtained',
  contractor_receipt: 'article_receipt',
  followup_information: 'article_receipt',
  author_followup: 'other',
};

/** Mention transmise à M1 quand la marque n'est pas identifiée (REQ-M3-011). */
export const BRAND_UNIDENTIFIED_MENTION = '[marque non identifiée — produit présumé Biomed]';

/** Service de transmission. */
export class HandoffService {
  constructor(
    private readonly p: M3Platform,
    private readonly store: M3Store,
  ) {}

  private async require(id: UUID): Promise<OutcomeRow> {
    const o = await this.store.get('outcomes', id);
    if (!o || o.deletedAt) m3Fail('NOT_FOUND', 'outcome_not_found', { id });
    return o;
  }

  /** Corps DC-M3-01 d'une issue (aucune PII hors des champs marqués PII du contrat M1). */
  async bodyFor(
    ctx: RequestContext,
    o: OutcomeRow,
    article: ArticleRow,
  ): Promise<M1LiteratureCaseBody> {
    const copies = (await this.store.list('copies', { articleId: article.id })).filter(
      (c) => c.attachmentId && c.receivedAt,
    );
    const translation = copies.find((c) => c.translationAttachmentId)?.translationAttachmentId;
    const contact = article.correspondingAuthorContact
      ? await this.p.pii.decrypt(
          ctx,
          m3Ref('m3_article', article.id),
          Buffer.from(article.correspondingAuthorContact, 'base64'),
          'export',
        )
      : undefined;
    const first = article.authors[0];
    const doi = article.doi && /^10\.\d{4,9}\/\S+$/.test(article.doi) ? article.doi : undefined;
    const citation = `${citationOf(article)}${o.presumedOwnProduct ? ` ${BRAND_UNIDENTIFIED_MENTION}` : ''}`;
    return {
      m3OutcomeId: o.id,
      substanceId: o.substanceId,
      presentationIds: o.presentationIds,
      presumedOwnProduct: o.presumedOwnProduct,
      // Mention portée par le contrat de M1 (demande §7) ; la citation la garde aussi (lecture humaine).
      ...(o.presumedOwnProduct ? { brandUnidentified: true } : {}),
      day0: o.day0 as string,
      day0Basis: M1_DAY0_BASIS[o.day0Basis ?? 'notice_retrieval'],
      literatureReference: {
        citation,
        ...(article.pmid ? { pmid: article.pmid } : {}),
        ...(doi ? { doi } : {}),
        ...(article.embasePui ? { embasePui: article.embasePui } : {}),
        isConferenceAbstract: article.isConferenceAbstract,
      },
      primarySourceAuthor: {
        lastName: first?.last || 'Auteur non précisé',
        ...(first?.fore ? { firstName: first.fore } : {}),
        ...(contact ? { contact } : {}),
      },
      patientIndex: String(o.patientIndex ?? 1),
      patientDescriptor: o.patientDescriptor ?? `patient ${o.patientIndex ?? 1} de l'article`,
      reactionsVerbatim: [(o.summary ?? article.title).slice(0, 1000)],
      ...(translation ? { translationAttachmentId: translation } : {}),
      ...(copies[0]?.attachmentId ? { articleCopyAttachmentId: copies[0].attachmentId } : {}),
    };
  }

  /**
   * Transmet une issue `valid_case` confirmée (système après confirmation, ou relance par le
   * `pv_specialist`). Renvoie l'issue à jour ; en cas de panne de M1, l'issue passe `failed`.
   */
  async handoff(
    ctx: RequestContext,
    id: UUID,
    opts: { permission?: string | null } = {},
  ): Promise<OutcomeRow> {
    if (opts.permission !== null)
      await this.p.authz.assert(ctx, opts.permission ?? 'm3.handoff.retry');
    const o = await this.require(id);
    if (o.type !== 'valid_case' || !o.confirmedAt)
      m3Fail('INVALID_STATE', 'handoff_requires_confirmed_case', { id });
    if (o.handoffStatus === 'sent' || o.handoffStatus === 'linked_existing') return o;
    const article = await this.store.get('articles', o.articleId);
    if (!article) m3Fail('NOT_FOUND', 'article_not_found');
    const body = await this.bodyFor(ctx, o, article);
    try {
      const r = await this.p.m1.createCaseFromLiterature(ctx, body);
      return await this.p.transactions.run(ctx, async (tctx) => {
        const fresh = await this.require(id);
        const after: OutcomeRow = {
          ...fresh,
          handoffStatus: 'sent',
          m1IntakeId: r.intakeId as UUID,
          m1CaseId: (r.caseId as UUID | undefined) ?? fresh.m1CaseId,
          handoffAttempts: fresh.handoffAttempts + 1,
          handoffError: null,
          handedOffAt: nowIso(this.p),
          updatedAt: nowIso(this.p),
        };
        await this.store.update(tctx, 'outcomes', after);
        await audit(this.p, tctx, {
          action: 'submit',
          entity: outcomeRef(id),
          before: json({ handoffStatus: fresh.handoffStatus }),
          after: json({
            handoffStatus: 'sent',
            intakeId: r.intakeId,
            caseId: r.caseId ?? null,
            status: r.status,
          }),
          metadata: { target: 'm1.cases.from_literature', attempts: after.handoffAttempts },
        });
        await meetM3(this.p, tctx, outcomeRef(id), 'M3_LIT_CASE_HANDOFF', { ref: r.intakeId });
        if (after.m1CaseId)
          await publish(this.p, tctx, literatureCaseHandedOff, {
            outcomeId: id,
            m1CaseId: after.m1CaseId,
          });
        return after;
      });
    } catch (e) {
      const code =
        e instanceof M1UnavailableError
          ? e.code
          : e instanceof Error && 'code' in e
            ? `m1.${String((e as { code: unknown }).code).toLowerCase()}`
            : 'm1.unexpected';
      if (!(e instanceof M1UnavailableError) && !(e instanceof Error)) throw e;
      return this.p.transactions.run(ctx, async (tctx) => {
        const fresh = await this.require(id);
        const after: OutcomeRow = {
          ...fresh,
          handoffStatus: 'failed',
          handoffAttempts: fresh.handoffAttempts + 1,
          handoffError: code.slice(0, 100),
          updatedAt: nowIso(this.p),
        };
        await this.store.update(tctx, 'outcomes', after);
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: outcomeRef(id),
          before: json({ handoffStatus: fresh.handoffStatus }),
          after: json({ handoffStatus: 'failed', error: after.handoffError }),
        });
        return after;
      });
    }
  }

  /** Après confirmation : transmission par le système (erreurs consignées, jamais levées). */
  async afterConfirm(ctx: RequestContext, o: OutcomeRow): Promise<void> {
    await this.handoff(ctx, o.id, { permission: null });
  }

  /** File de réessai (passe quotidienne). */
  async retryFailed(ctx: RequestContext): Promise<number> {
    let n = 0;
    for (const o of await this.store.list('outcomes', { handoffStatus: 'failed' })) {
      if (o.deletedAt) continue;
      await this.handoff(ctx, o.id, { permission: null });
      n += 1;
    }
    return n;
  }

  /** `POST /outcomes/:id/handoff` : `{m1CaseId}` (relance si nécessaire). */
  async handoffRoute(ctx: RequestContext, id: UUID): Promise<{ m1CaseId: UUID }> {
    const o = await this.handoff(ctx, id);
    if (o.handoffStatus === 'failed')
      m3Fail('CONFLICT', 'm1_unavailable', { error: o.handoffError ?? 'm1.unexpected' });
    if (!o.m1CaseId)
      m3Fail('CONFLICT', 'm1_duplicate_review_pending', { intakeId: o.m1IntakeId ?? null });
    return { m1CaseId: o.m1CaseId };
  }

  /** `icsr.case.created` avec `sourceRef` = issue M3 : lien et `literature.case.handed_off`. */
  async onCaseCreated(
    tctx: TxRequestContext,
    payload: { caseId: string; sourceRef?: { module: string; type: string; id: string } },
  ): Promise<void> {
    const ref = payload.sourceRef;
    if (!ref || ref.module !== 'm3' || ref.type !== 'm3_article_outcome') return;
    const o = await this.store.get('outcomes', ref.id as UUID);
    if (!o || o.m1CaseId === payload.caseId) return;
    const after: OutcomeRow = {
      ...o,
      m1CaseId: payload.caseId as UUID,
      handoffStatus:
        o.handoffStatus === 'failed' || o.handoffStatus === 'pending' || o.handoffStatus === null
          ? 'sent'
          : o.handoffStatus,
      handedOffAt: o.handedOffAt ?? nowIso(this.p),
      m1IntakeId: o.m1IntakeId,
      updatedAt: nowIso(this.p),
    };
    if (after.handoffStatus === 'sent' && !after.m1IntakeId) after.handoffStatus = o.handoffStatus;
    await this.store.update(tctx, 'outcomes', after);
    await audit(this.p, tctx, {
      action: 'link',
      entity: outcomeRef(o.id),
      after: json({ m1CaseId: payload.caseId }),
    });
    await meetM3(this.p, tctx, outcomeRef(o.id), 'M3_LIT_CASE_HANDOFF', { ref: payload.caseId });
    await publish(this.p, tctx, literatureCaseHandedOff, {
      outcomeId: o.id,
      m1CaseId: payload.caseId as UUID,
    });
  }

  /** `icsr.case.nullified` : annotation auditée de l'issue liée (aucune suppression). */
  async onCaseNullified(
    tctx: TxRequestContext,
    payload: { caseId: string; reasonCode: string },
  ): Promise<void> {
    for (const o of await this.store.list('outcomes', { m1CaseId: payload.caseId as UUID })) {
      await audit(this.p, tctx, {
        action: 'update',
        entity: outcomeRef(o.id),
        after: { m1CaseNullified: true, reasonCode: payload.reasonCode },
        reason: 'cas M1 annulé (icsr.case.nullified)',
      });
    }
  }

  /** Accès d'écriture (abonnements). */
  write<T>(ctx: RequestContext, fn: (tctx: TxRequestContext) => Promise<T>) {
    return write(this.p, ctx, null, undefined, fn);
  }
}
