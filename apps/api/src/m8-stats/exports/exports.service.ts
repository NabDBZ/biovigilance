/**
 * Exports de M8 (lot M8-08, §10) : CSV, XLSX et PDF/A d'une sélection d'indicateurs.
 *
 * - **Même moteur** que les écrans : les valeurs viennent de `QueryService.computeMetric` ;
 * - **Petits nombres** (REQ-M8-002) : toujours appliqués à une audience externe (permission
 *   `m8.export.external`) ; configurable pour l'interne (`m8.export.internal`) ;
 * - **Sans PII** (REQ-M8-001) : aucun détail, seulement des valeurs d'indicateurs ;
 * - **Audité** (REQ-M8-010) : création et téléchargement (`audit.record`), événement
 *   `stats.export.generated` ; le fichier est conservé (stockage M0) avec son empreinte.
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import {
  m8ExportRequestSchema,
  m8IdParamsSchema,
  statsExportGenerated,
  type M8ExportFormat,
  type M8ExportRequest,
} from '@biovigil/contracts/m8';
import { createM8Document } from '../common/docs.js';
import {
  audit,
  fail,
  isExecutiveOnly,
  m8Ref,
  newId,
  parseInput,
  publish,
  sha256Hex,
  toJsonRecord,
  type M8Platform,
} from '../common/platform.js';
import { definitionHash, resolveDefinition } from '../metrics/definitions.js';
import type { QueryService } from '../query/query.service.js';
import type { ExportRow, M8Store } from '../store/store.js';
import { tableLines, toCsv, toXlsx, type ExportCell, type ExportTable } from './formats.js';

const MIME: Record<M8ExportFormat, string> = {
  csv: 'text/csv; charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdfa: 'application/pdf',
};

const HEADERS = {
  fr: [
    'Indicateur',
    'Version',
    'Empreinte',
    'Série',
    'Intervalle',
    'Du',
    'Au',
    'Valeur',
    'Numérateur',
    'Dénominateur',
    'Masquée',
    'asOf',
  ],
  en: [
    'Metric',
    'Version',
    'Hash',
    'Series',
    'Bucket',
    'From',
    'To',
    'Value',
    'Numerator',
    'Denominator',
    'Suppressed',
    'asOf',
  ],
} as const;

/** Service d'exports. */
export class ExportsService {
  constructor(
    private readonly p: M8Platform,
    private readonly store: M8Store,
    private readonly query: QueryService,
  ) {}

  private permissionFor(audience: 'internal' | 'external') {
    return audience === 'external' ? 'm8.export.external' : 'm8.export.internal';
  }

  /** Table de l'export : une ligne par (indicateur, série, intervalle), valeurs divulguées. */
  async buildTable(
    ctx: RequestContext,
    req: M8ExportRequest,
  ): Promise<{ table: ExportTable; smallCellApplied: boolean; asOf: string }> {
    const f = req.filters;
    const asOf = this.query.resolveAsOf(f);
    const facts = await this.store.facts(new Date(asOf));
    const settings = await this.query.smallCellSettings();
    const rows = await this.store.definitions.list();
    const out: ExportCell[][] = [];
    let applied = false;
    for (const code of req.metrics) {
      const base = this.query.baseDefinition(code);
      const { def, status } = resolveDefinition(base, rows);
      const m = await this.query.computeMetric(
        def,
        status,
        facts,
        f,
        asOf,
        this.query.disclosureOf(ctx, { audience: req.audience }),
        settings,
      );
      applied = applied || m.smallCell.applied;
      for (const s of m.series) {
        for (const pt of s.points) {
          out.push([
            code,
            def.version,
            definitionHash(def).slice(0, 12),
            s.key,
            pt.bucket,
            pt.from,
            pt.to,
            pt.suppressed ? (pt.display ?? '< N') : pt.value,
            pt.numerator ?? null,
            pt.denominator ?? null,
            pt.suppressed,
            asOf,
          ]);
        }
      }
    }
    return {
      table: { headers: [...HEADERS[req.locale]], rows: out },
      smallCellApplied: applied,
      asOf,
    };
  }

  /** `POST /exports`. */
  async create(ctx: RequestContext, body: unknown) {
    const req = parseInput(m8ExportRequestSchema, body);
    await this.p.authz.assert(ctx, this.permissionFor(req.audience));
    // La direction n'exporte jamais sans masquage (QO-M8-01, valeur prudente).
    if (isExecutiveOnly(ctx) && req.audience !== 'external') {
      fail('FORBIDDEN', 'export_executive_internal');
    }
    const { table, smallCellApplied, asOf } = await this.buildTable(ctx, req);
    const now = this.p.clock.now();
    const id = newId(this.p.clock);
    const ext = req.format;
    const fileName = `m8-export-${asOf.slice(0, 10)}-${id.slice(-8)}.${ext}`;
    let bytes: Uint8Array;
    let fileId: UUID;
    let sha256: string;
    if (req.format === 'pdfa') {
      if (!this.p.exports) fail('INVALID_STATE', 'pdfa_unavailable');
      const doc = await createM8Document(this.p, ctx, {
        title: `Export M8 — ${asOf.slice(0, 10)}`,
        lines: tableLines(table),
        entityType: 'export',
        entityId: id,
        plan: [],
        language: req.locale,
      });
      const r = await this.p.exports.renderPdfA(ctx, doc.currentVersion.id, {
        language: req.locale,
      });
      fileId = r.fileId;
      sha256 = r.sha256;
      bytes = new Uint8Array();
    } else {
      bytes = req.format === 'csv' ? toCsv(table) : toXlsx(table);
      sha256 = sha256Hex(bytes);
      fileId = (
        await this.p.transactions.run(ctx, (tctx) =>
          this.p.storage.put(tctx, {
            bytes,
            mime: MIME[req.format],
            filename: fileName,
            worm: { retainUntil: new Date(now.getTime() + 7 * 365 * 86_400_000).toISOString() },
          }),
        )
      ).fileId;
    }
    const row: ExportRow = {
      id,
      query: { metrics: req.metrics, filters: req.filters, locale: req.locale, asOf },
      format: req.format,
      audience: req.audience,
      smallCellApplied,
      fileObjectId: fileId,
      fileName,
      sha256,
      createdBy: ctx.actor.id,
      createdAt: now,
    };
    await this.p.transactions.run(ctx, async (tctx) => {
      await this.store.exports.save(tctx, row);
      await audit(this.p, tctx, {
        action: 'export',
        entity: m8Ref('export', id),
        metadata: toJsonRecord({
          format: req.format,
          audience: req.audience,
          metrics: req.metrics,
          smallCellApplied,
          sha256,
        }),
      });
      await publish(this.p, tctx, statsExportGenerated, {
        exportId: id,
        format: req.format,
        audience: req.audience,
        smallCellApplied,
        fileSha256: sha256,
      });
    });
    return {
      exportId: id,
      fileUrl: `/api/v1/m8/exports/${id}/file`,
      fileName,
      sha256,
      smallCellApplied,
      format: req.format,
    };
  }

  /** `GET /exports/:id/file` : fichier conservé, revérifié par son empreinte, accès audité. */
  async download(ctx: RequestContext, params: unknown) {
    const { id } = parseInput(m8IdParamsSchema, params);
    const row = await this.store.exports.get(id);
    if (!row) fail('NOT_FOUND', 'export_not_found', { id });
    await this.p.authz.assert(ctx, this.permissionFor(row.audience));
    const f = await this.p.storage.get(ctx, row.fileObjectId as UUID);
    const chunks: Uint8Array[] = [];
    const reader = f.stream.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) chunks.push(value as Uint8Array);
    }
    const bytes = Buffer.concat(chunks);
    if (row.format !== 'pdfa' && sha256Hex(bytes) !== row.sha256) {
      fail('HASH_MISMATCH', 'export_altered', { id });
    }
    await this.p.transactions.run(ctx, (tctx) =>
      audit(this.p, tctx, {
        action: 'export',
        entity: m8Ref('export', id),
        metadata: toJsonRecord({ access: 'download', format: row.format, sha256: row.sha256 }),
      }),
    );
    return { bytes: new Uint8Array(bytes), mime: MIME[row.format], fileName: row.fileName };
  }
}
