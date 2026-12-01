/**
 * Exports (lot M1-30, REQ-M1-022, REQ-M1-029, REQ-M1-030) : CIOMS I d'un cas (PDF/A ou DOCX, FR ou
 * EN) et liste linéaire (CSV ou PDF/A). Le rendu est celui de M0 documents (port
 * {@link ExportRenderer}) ; chaque export est **audité** (qui, quoi, filtres, empreinte du fichier).
 * Aucune PII : le CIOMS garde les champs à PII masqués, la liste linéaire ne porte que des numéros de
 * cas et des codes MedDRA ; les extractions pour un rapport de synthèse (REQ-M1-030) sont des listes
 * linéaires filtrées par produit et par période.
 *
 * @packageDocumentation
 */
import type { EntityRef, RequestContext, UUID } from '@biovigil/contracts';
import {
  ciomsExportQuerySchema,
  exportResultSchema,
  lineListingQuerySchema,
} from '@biovigil/contracts/m1';
import { toCiomsForm } from '@biovigil/e2b';
import type { z } from 'zod';
import type { CaseService } from '../cases/case.service.js';
import {
  audit,
  fail,
  m1Ref,
  newId,
  parseInput,
  write,
  type M1Platform,
} from '../common/platform.js';
import { torontoIsoDate } from '../common/time.js';
import { caseToIcsr, type SenderInfo } from '../submission/e2b-mapper.js';
import type { IcsrRepository } from '../store/repository.js';
import {
  ciomsToTiptap,
  lineListingCsv,
  lineListingToTiptap,
  type LineListingRow,
  type TiptapNodeJson,
} from './documents.js';

/** Rendu des fichiers par M0 documents (document généré, PDF/A, DOCX, dépôt d'un fichier). */
export interface ExportRenderer {
  renderDocument(
    ctx: RequestContext,
    input: {
      title: string;
      language: 'fr' | 'en';
      tiptapJson: TiptapNodeJson;
      format: 'pdfa' | 'docx';
      links: { entity: EntityRef }[];
    },
  ): Promise<{ fileId: UUID; sha256: string; conformance?: string }>;
  putFile(
    ctx: RequestContext,
    input: { bytes: Uint8Array; filename: string; mime: string },
  ): Promise<{ fileId: UUID; sha256: string }>;
}

/** Résultat d'un export (contrat `exportResultSchema`). */
export type ExportResult = z.infer<typeof exportResultSchema>;

/** Service des exports. */
export class ExportService {
  constructor(
    private readonly p: M1Platform,
    private readonly repo: IcsrRepository,
    private readonly cases: CaseService,
    private readonly renderer: ExportRenderer,
    private readonly sender: SenderInfo = {
      organisation: 'Biomed',
      department: 'Pharmacovigilance',
      country: 'CA',
    },
  ) {}

  /** `GET /cases/{id}/exports/cioms`. */
  async cioms(ctx: RequestContext, caseId: UUID, query: unknown): Promise<ExportResult> {
    const q = parseInput<z.infer<typeof ciomsExportQuerySchema>>(
      ciomsExportQuerySchema,
      query ?? {},
    );
    await this.p.authz.assert(ctx, 'm1.export.generate', { entity: m1Ref('icsr_case', caseId) });
    const st = await this.cases.state(caseId);
    const icsr = caseToIcsr(st.case, st.version, st.sections, this.sender);
    const form = toCiomsForm(icsr, q.lang === 'en' ? 'en' : 'fr');
    const out = await this.renderer.renderDocument(ctx, {
      title: `CIOMS I ${st.case.caseNumber} v${st.version.versionNo}`,
      language: form.lang,
      tiptapJson: ciomsToTiptap(form),
      format: q.format,
      links: [{ entity: m1Ref('icsr_case', caseId) }],
    });
    return this.record(ctx, m1Ref('icsr_case', caseId), q.format, out, {
      kind: 'cioms',
      caseId,
      versionNo: st.version.versionNo,
      lang: q.lang,
      piiMasked: true,
    });
  }

  /** Lignes de la liste linéaire (dernière version de chaque cas ; filtres sans PII). */
  async lineListingRows(q: z.infer<typeof lineListingQuerySchema>): Promise<LineListingRow[]> {
    const rows: LineListingRow[] = [];
    for (const c of await this.repo.listCases({ limit: 5000 })) {
      const day0 = torontoIsoDate(c.day0At);
      if (day0 < q.from || day0 > q.to) continue;
      if (q.status && c.status !== q.status) continue;
      if (q.serious && c.isSerious !== (q.serious === 'true')) continue;
      const st = await this.cases.state(c.id);
      if (q.productId && !st.sections.products.some((x) => x.productId === q.productId)) continue;
      rows.push({
        caseNumber: c.caseNumber,
        day0,
        status: c.status,
        serious: c.isSerious,
        expected: !c.isUnexpectedAnySuspect,
        country: c.occurrenceCountry ?? '',
        ptCodes: [...new Set(st.sections.reactions.map((r) => r.ptCode))].sort((a, b) => a - b),
      });
    }
    return rows.sort((a, b) => a.caseNumber.localeCompare(b.caseNumber));
  }

  /** `GET /exports/line-listing`. */
  async lineListing(ctx: RequestContext, query: unknown): Promise<ExportResult> {
    const q = parseInput<z.infer<typeof lineListingQuerySchema>>(lineListingQuerySchema, query);
    await this.p.authz.assert(ctx, 'm1.export.generate');
    if (q.from > q.to) fail('VALIDATION', 'period_invalid');
    const rows = await this.lineListingRows(q);
    const lang = q.lang === 'en' ? 'en' : 'fr';
    const out =
      q.format === 'csv'
        ? await this.renderer.putFile(ctx, {
            bytes: new TextEncoder().encode(lineListingCsv(rows, lang)),
            filename: `liste-lineaire-${q.from}-${q.to}.csv`,
            mime: 'text/csv',
          })
        : await this.renderer.renderDocument(ctx, {
            title: `${lang === 'fr' ? 'Liste linéaire' : 'Line listing'} ${q.from} — ${q.to}`,
            language: lang,
            tiptapJson: lineListingToTiptap(rows, lang, { from: q.from, to: q.to }),
            format: 'pdfa',
            links: [],
          });
    return this.record(ctx, undefined, q.format, out, {
      kind: 'line_listing',
      from: q.from,
      to: q.to,
      productId: q.productId ?? null,
      status: q.status ?? null,
      serious: q.serious ?? null,
      rows: rows.length,
    });
  }

  /** Export audité. */
  private async record(
    ctx: RequestContext,
    entity: EntityRef | undefined,
    format: 'pdfa' | 'docx' | 'csv',
    file: { fileId: UUID; sha256: string },
    meta: Record<string, string | number | boolean | null>,
  ): Promise<ExportResult> {
    const exportId = newId(this.p.clock);
    await write(this.p, ctx, null, undefined, async (tctx) => {
      await audit(this.p, tctx, {
        action: 'export',
        entity: entity ?? m1Ref('icsr_export', exportId),
        reason: String(meta.kind),
        metadata: { exportId, format, fileId: file.fileId, sha256: file.sha256, ...meta },
      });
    });
    return exportResultSchema.parse({
      exportId,
      fileId: file.fileId,
      format,
      fileSha256: file.sha256,
    });
  }
}
