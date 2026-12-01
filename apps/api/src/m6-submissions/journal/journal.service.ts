/**
 * Journal des transmissions (lot M6-21 ; §9, §10) : liste filtrable (`GET /transmissions`) et
 * export audité en CSV ou PDF (`GET /transmissions/export`). Aucune PII : références, états et
 * horodatages seulement. Le PDF passe par l'interface {@link JournalRenderer} : la doublure
 * texte n'est pas du PDF/A ; en production le rendu PDF/A vient du moteur de M0 (Gotenberg), ce
 * que `conformance` consigne dans l'audit.
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import type { RequestContext } from '@biovigil/contracts';
import {
  m6ExportTransmissionsQuerySchema,
  m6ListTransmissionsQuerySchema,
} from '@biovigil/contracts/m6';
import { audit, m6Ref, newId, parseM6Input, write, type M6Platform } from '../common/platform.js';
import type { SubmissionRow, TransmissionRow } from '../store/model.js';
import type { M6Store } from '../store/store.js';
import { transmissionView } from '../submissions/views.js';

/** Moteur de rendu du journal en PDF. */
export interface JournalRenderer {
  readonly conformance: string;
  render(title: string, lines: readonly string[]): Promise<Uint8Array>;
}

const latin = (s: string) => [...s].map((c) => (c.charCodeAt(0) < 256 ? c : '?')).join('');
const pdfString = (s: string) =>
  `(${latin(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')})`;

/** PDF texte minimal (60 lignes par page) : doublure de test et de démonstration, non PDF/A. */
export class TextJournalRenderer implements JournalRenderer {
  readonly conformance = 'text-pdf (doublure, non PDF/A)';
  async render(title: string, lines: readonly string[]): Promise<Uint8Array> {
    const all = [title, '', ...lines];
    const pages: string[][] = [];
    for (let i = 0; i < all.length; i += 60) pages.push(all.slice(i, i + 60));
    const objs: string[] = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      'PAGES',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    ];
    const kids: number[] = [];
    for (const page of pages) {
      const content = `BT /F1 8 Tf 30 810 Td 11 TL ${page.map((l) => `${pdfString(l)} Tj T*`).join(' ')} ET`;
      objs.push(
        `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
      );
      objs.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${objs.length} 0 R >>`,
      );
      kids.push(objs.length);
    }
    objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
    let out = '%PDF-1.7\n';
    const offsets: number[] = [];
    objs.forEach((o, i) => {
      offsets.push(Buffer.byteLength(out, 'latin1'));
      out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    });
    const xref = Buffer.byteLength(out, 'latin1');
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
    out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return new Uint8Array(Buffer.from(out, 'latin1'));
  }
}

/** Colonnes du journal exporté. */
export const JOURNAL_COLUMNS = [
  'id',
  'submissionId',
  'authority',
  'channel',
  'environment',
  'mode',
  'status',
  'attempt',
  'queuedAt',
  'sentAt',
  'hcOfficialReceiptAt',
  'deemedReceiptDate',
  'fallbackOfId',
] as const;

/** Cellule CSV : guillemets, et neutralisation d'une formule de tableur (`= + - @`). */
export function csvCell(v: string): string {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function rowOf(t: TransmissionRow, s: SubmissionRow | undefined): string[] {
  const v = transmissionView(t);
  return [
    v.id,
    v.submissionId,
    s?.authority ?? '',
    v.channel,
    v.environment,
    v.mode,
    v.status,
    String(v.attempt),
    v.queuedAt,
    v.sentAt ?? '',
    v.hcOfficialReceiptAt ?? '',
    v.deemedReceiptDate ?? '',
    v.fallbackOfId ?? '',
  ];
}

/** Journal des transmissions. */
export class JournalService {
  constructor(
    private readonly p: M6Platform,
    private readonly store: M6Store,
    private readonly renderer: JournalRenderer = new TextJournalRenderer(),
  ) {}

  private async select(q: {
    authority?: string[] | undefined;
    channel?: string[] | undefined;
    status?: string[] | undefined;
    dossierId?: string | undefined;
    submissionId?: string | undefined;
    from?: string | undefined;
    to?: string | undefined;
  }): Promise<{ t: TransmissionRow; s: SubmissionRow | undefined }[]> {
    const out: { t: TransmissionRow; s: SubmissionRow | undefined }[] = [];
    for (const t of await this.store.listTransmissions({})) {
      if (q.channel && !q.channel.includes(t.channel)) continue;
      if (q.status && !q.status.includes(t.status)) continue;
      if (q.dossierId && t.dossierId !== q.dossierId) continue;
      if (q.submissionId && t.submissionId !== q.submissionId) continue;
      if (q.from && t.queuedAt < new Date(q.from)) continue;
      if (q.to && t.queuedAt > new Date(q.to)) continue;
      const s = await this.store.getSubmission(t.submissionId);
      if (q.authority && (!s || !q.authority.includes(s.authority))) continue;
      out.push({ t, s });
    }
    return out.sort((a, b) => b.t.queuedAt.getTime() - a.t.queuedAt.getTime());
  }

  /** `GET /transmissions`. */
  async list(ctx: RequestContext, rawQuery: unknown) {
    const q = parseM6Input(m6ListTransmissionsQuerySchema, rawQuery);
    await this.p.authz.assert(ctx, 'm6.transmission.read');
    const rows = await this.select(q);
    const offset = q.cursor ? Number(q.cursor) || 0 : 0;
    const limit = q.limit ?? 50;
    const slice = rows.slice(offset, offset + limit);
    return {
      items: slice.map((r) => transmissionView(r.t)),
      total: rows.length,
      ...(offset + limit < rows.length ? { nextCursor: String(offset + limit) } : {}),
    };
  }

  /** `GET /transmissions/export` : CSV ou PDF, export audité (`export`). */
  async export(
    ctx: RequestContext,
    rawQuery: unknown,
  ): Promise<{ bytes: Uint8Array; mime: string; fileName: string; sha256: string; count: number }> {
    const q = parseM6Input(m6ExportTransmissionsQuerySchema, rawQuery);
    await this.p.authz.assert(ctx, 'm6.journal.export');
    const rows = await this.select(q);
    const header = [...JOURNAL_COLUMNS];
    const table = rows.map((r) => rowOf(r.t, r.s));
    let bytes: Uint8Array;
    if (q.format === 'csv') {
      bytes = new TextEncoder().encode(
        [header, ...table].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n',
      );
    } else {
      bytes = await this.renderer.render(
        `Journal des transmissions M6 ${q.from} - ${q.to}`,
        table.map((r) => r.join(' | ')),
      );
    }
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    await write(this.p, ctx, null, undefined, (tctx) =>
      audit(this.p, tctx, {
        action: 'export',
        entity: m6Ref('transmission_journal', newId(this.p.clock)),
        metadata: {
          format: q.format,
          count: rows.length,
          sha256,
          from: q.from,
          to: q.to,
          ...(q.format === 'pdf' ? { conformance: this.renderer.conformance } : {}),
        },
      }),
    );
    return {
      bytes,
      mime: q.format === 'csv' ? 'text/csv; charset=utf-8' : 'application/pdf',
      fileName: `journal-transmissions.${q.format}`,
      sha256,
      count: rows.length,
    };
  }
}
