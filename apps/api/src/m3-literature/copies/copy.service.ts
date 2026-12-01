/**
 * Textes intégraux et droits d'auteur (lot M3-11 ; spec §3.1 étape 8, §3.5) :
 * - copie enregistrée avec **voie d'obtention obligatoire** (accès libre avec licence notée,
 *   abonnement, achat, fourniture, licence collective, copie de l'auteur) ; coût et devise ;
 * - demande (`requestedAt`) : `M3_LIT_FULLTEXT_REQUEST` satisfaite ; réception (`receivedAt`) :
 *   base du jour 0 « texte intégral », échéance `M3_LIT_L2_REVIEW` ;
 * - affichage et téléchargement **filigranés** côté serveur, audités (`export`, `kind: view`) ;
 *   rôles du §4 (`m3.copy.view`) ; aucune pièce jointe dans une notification ;
 * - fourniture à Santé Canada (REQ-M3-013) : journalisée avec la demande et la licence ;
 * - registre des licences : conflit avec la conservation de 25 ans signalé.
 *
 * REQ-M3-006, REQ-M3-013, REQ-M3-016, REQ-M3-018, REQ-M3-023.
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import {
  m3ArticleCopyBodySchema,
  m3LicenceBodySchema,
  m3ShareWithHcBodySchema,
  torontoDateOf,
} from '@biovigil/contracts/m3';
import { meetM3, scheduleM3 } from '../common/deadlines.js';
import {
  audit,
  json,
  m3Fail,
  m3Ref,
  newId,
  nowIso,
  parseM3Input,
  sha256Hex,
  todayHe,
  write,
  type M3Platform,
} from '../common/platform.js';
import type { CopyRow, LicenceRow } from '../store/model.js';
import type { M3Store } from '../store/store.js';
import { watermarkText, type M3Watermarker } from './watermark.js';

/** Durée de conservation exigée (REQ-M3-016). */
export const M3_RETENTION_YEARS = 25;

const copyRef = (id: UUID) => m3Ref('m3_article_copy', id);
const articleRef = (id: UUID) => m3Ref('m3_article', id);

/** Vrai si la licence limite la conservation sous 25 ans (QO 6). */
export const retentionConflict = (l: Pick<LicenceRow, 'maxRetentionYears'>) =>
  l.maxRetentionYears !== null && l.maxRetentionYears < M3_RETENTION_YEARS;

/** Service des copies et licences. */
export class CopyService {
  constructor(
    private readonly p: M3Platform,
    private readonly store: M3Store,
    private readonly watermarker: M3Watermarker,
  ) {}

  async require(id: UUID): Promise<CopyRow> {
    const c = await this.store.get('copies', id);
    if (!c) m3Fail('NOT_FOUND', 'copy_not_found', { id });
    return c;
  }

  /** `POST /articles/:id/copies`. */
  async create(ctx: RequestContext, articleId: UUID, body: unknown): Promise<CopyRow> {
    const input = parseM3Input(m3ArticleCopyBodySchema, body);
    return write(this.p, ctx, 'm3.copy.upload', undefined, async (tctx) => {
      if (!(await this.store.get('articles', articleId)))
        m3Fail('NOT_FOUND', 'article_not_found', { articleId });
      if (input.licenceId && !(await this.store.get('licences', input.licenceId as UUID))) {
        m3Fail('VALIDATION', 'licence_not_found');
      }
      if (input.cost && !input.currency) m3Fail('VALIDATION', 'currency_required');
      if (input.receivedAt && !input.fileId) m3Fail('VALIDATION', 'file_required_on_receipt');
      const limit = this.p.clock.now().getTime() + 60_000;
      for (const at of [input.requestedAt, input.receivedAt]) {
        if (at && Date.parse(at) > limit) m3Fail('VALIDATION', 'date_in_future');
      }
      const row: CopyRow = {
        id: newId(this.p.clock),
        articleId,
        attachmentId: (input.fileId as UUID | undefined) ?? null,
        acquisitionChannel: input.acquisitionChannel,
        licenceId: (input.licenceId as UUID | undefined) ?? null,
        openAccessLicence: input.openAccessLicence ?? null,
        requestedAt: (input.requestedAt as CopyRow['requestedAt']) ?? null,
        receivedAt: (input.receivedAt as CopyRow['receivedAt']) ?? null,
        cost: input.cost ?? null,
        currency: input.currency ?? null,
        restrictions: null,
        sharedWithHcAt: null,
        sharedWithHcRequestRef: null,
        translationAttachmentId: (input.translationFileId as UUID | undefined) ?? null,
      };
      await this.store.insert(tctx, 'copies', row);
      await audit(this.p, tctx, { action: 'create', entity: copyRef(row.id), after: json(row) });
      if (row.requestedAt || row.receivedAt) {
        await meetM3(this.p, tctx, articleRef(articleId), 'M3_LIT_FULLTEXT_REQUEST', {
          ref: row.id,
          metAt: (row.requestedAt ?? row.receivedAt) as never,
        });
      }
      if (row.receivedAt) {
        await scheduleM3(
          this.p,
          tctx,
          'M3_LIT_L2_REVIEW',
          articleRef(articleId),
          torontoDateOf(row.receivedAt),
          {
            day0At: row.receivedAt,
            ownerRole: 'pv_specialist',
          },
        );
      }
      return row;
    });
  }

  /** Copie reçue a posteriori (fichier, date de réception). */
  async receive(
    ctx: RequestContext,
    copyId: UUID,
    input: { fileId: UUID; receivedAt?: string },
  ): Promise<CopyRow> {
    return write(this.p, ctx, 'm3.copy.upload', undefined, async (tctx) => {
      const before = await this.require(copyId);
      const after: CopyRow = {
        ...before,
        attachmentId: input.fileId,
        receivedAt: (input.receivedAt as CopyRow['receivedAt']) ?? nowIso(this.p),
      };
      await this.store.update(tctx, 'copies', after);
      await audit(this.p, tctx, {
        action: 'update',
        entity: copyRef(copyId),
        before: json(before),
        after: json(after),
        reason: 'texte intégral reçu',
      });
      await meetM3(this.p, tctx, articleRef(before.articleId), 'M3_LIT_FULLTEXT_REQUEST', {
        ref: copyId,
      });
      await scheduleM3(
        this.p,
        tctx,
        'M3_LIT_L2_REVIEW',
        articleRef(before.articleId),
        torontoDateOf(after.receivedAt as string),
        {
          day0At: after.receivedAt as never,
          ownerRole: 'pv_specialist',
        },
      );
      return after;
    });
  }

  /**
   * `GET /copies/:id/view` : PDF filigrané sur chaque page (utilisateur, date HE), consultation
   * auditée. `download` distingue le téléchargement de l'affichage.
   */
  async view(ctx: RequestContext, copyId: UUID, opts: { download?: boolean } = {}) {
    await this.p.authz.assert(ctx, 'm3.copy.view');
    const copy = await this.require(copyId);
    if (!copy.attachmentId) m3Fail('NOT_FOUND', 'copy_without_file', { copyId });
    const file = await this.p.storage.get(ctx, copy.attachmentId);
    const reader = file.stream.getReader();
    const chunks: Uint8Array[] = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) chunks.push(value as Uint8Array);
    }
    const user = (await this.p.userName?.(ctx.actor.id)) ?? ctx.actor.id;
    const text = watermarkText(user, todayHe(this.p));
    const stamped = await this.watermarker.stamp(Buffer.concat(chunks), text);
    await this.p.transactions.run(ctx, (tctx) =>
      audit(this.p, tctx, {
        action: 'export',
        entity: copyRef(copyId),
        metadata: {
          kind: opts.download ? 'download' : 'view',
          watermarked: true,
          pages: stamped.pages,
          sha256: sha256Hex(stamped.bytes),
        },
      }),
    );
    return { bytes: stamped.bytes, mime: 'application/pdf', pages: stamped.pages, watermark: text };
  }

  /** `POST /copies/:id/share-with-hc` (REQ-M3-013). */
  async shareWithHc(ctx: RequestContext, copyId: UUID, body: unknown): Promise<CopyRow> {
    const input = parseM3Input(m3ShareWithHcBodySchema, body);
    return write(this.p, ctx, 'm3.copy.share_hc', undefined, async (tctx) => {
      const before = await this.require(copyId);
      if (!before.attachmentId) m3Fail('INVALID_STATE', 'copy_without_file');
      const licence = before.licenceId
        ? await this.store.get('licences', before.licenceId)
        : undefined;
      const after: CopyRow = {
        ...before,
        sharedWithHcAt: nowIso(this.p),
        sharedWithHcRequestRef: input.hcRequestRef,
      };
      await this.store.update(tctx, 'copies', after);
      await audit(this.p, tctx, {
        action: 'export',
        entity: copyRef(copyId),
        before: json({ sharedWithHcAt: before.sharedWithHcAt }),
        after: json({ sharedWithHcAt: after.sharedWithHcAt, hcRequestRef: input.hcRequestRef }),
        reason: 'fourniture à la DPSC sur demande (REQ-M3-013)',
        metadata: {
          kind: 'share_with_hc',
          licenceId: licence?.id ?? null,
          licenceAllowsSharing: licence?.allowsRegulatorySharing ?? null,
          basis: licence?.allowsRegulatorySharing
            ? 'licence'
            : before.acquisitionChannel === 'open_access'
              ? 'open_access'
              : 'regulatory_obligation',
        },
      });
      return after;
    });
  }

  /** `GET /licences`. */
  async licences(ctx: RequestContext): Promise<LicenceRow[]> {
    await this.p.authz.assert(ctx, 'm3.licence.read');
    return (await this.store.list('licences')).sort((a, b) => a.provider.localeCompare(b.provider));
  }

  /** `POST /licences` (conflit de conservation signalé : métadonnées et référence gardées). */
  async createLicence(ctx: RequestContext, body: unknown): Promise<LicenceRow> {
    const input = parseM3Input(m3LicenceBodySchema, body);
    return write(this.p, ctx, 'm3.licence.manage', undefined, async (tctx) => {
      if (input.validTo && input.validTo < input.validFrom)
        m3Fail('VALIDATION', 'licence_validity');
      const row: LicenceRow = {
        id: newId(this.p.clock),
        provider: input.provider,
        scope: input.scope,
        allowsRegulatorySharing: input.allowsRegulatorySharing,
        maxRetentionYears: input.maxRetentionYears,
        validFrom: input.validFrom,
        validTo: input.validTo ?? null,
        contractDocumentId: input.contractDocumentId as UUID,
      };
      await this.store.insert(tctx, 'licences', row);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m3Ref('m3_copyright_licence', row.id),
        after: json(row),
        metadata: { retentionConflict: retentionConflict(row) },
      });
      return row;
    });
  }

  /** Copies d'un article. */
  async ofArticle(articleId: UUID): Promise<CopyRow[]> {
    return this.store.list('copies', { articleId });
  }
}
