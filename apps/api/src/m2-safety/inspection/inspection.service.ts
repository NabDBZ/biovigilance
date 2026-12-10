/**
 * Paquet d'inspection de M2 (lot M2-21 ; M2 §9 écran 15, §10 `TPL-M2-INSPECTION-INDEX`, §12 ;
 * REQ-M2-012, 013) : pour une période (et une substance), liste horodatée des rapports, signaux,
 * exécutions de veille, mesures étrangères, avis, PGR, CRPS et réunions avec leurs versions
 * signées ; index généré (`TPL-M2-INSPECTION-INDEX`) et, si le service d'export de M0 est monté,
 * ZIP PDF/A des versions signées et de l'index (`ExportService.buildPackage`).
 *
 * Le paquet est consigné à la piste d'audit (`export`, contenu de l'index dans les métadonnées :
 * sans PII) : `GET /inspection-packages/:id` le relit depuis l'audit (durable, chaîné).
 *
 * @packageDocumentation
 */
import type { ExportService, JsonValue, RequestContext, UUID } from '@biovigil/contracts';
import {
  m2InspectionPackageBodySchema,
  safetyInspectionPackageGenerated,
} from '@biovigil/contracts/m2';
import {
  audit,
  fail,
  m2Ref,
  newId,
  nowIso,
  parseInput,
  publish,
  write,
  type M2Platform,
} from '../common/platform.js';
import { fillTemplate, loadTemplate } from '../reports/merge-fields.js';
import type { M2Store } from '../store/store.js';

const pkgRef = (id: string) => m2Ref('m2_inspection_package', id);

/** Pièce de l'index. */
export interface InspectionItem {
  kind: string;
  number: string;
  status: string;
  at: string;
  documentVersionId: string | null;
}

/** Paquet d'inspection. */
export class InspectionPackageService {
  constructor(
    private readonly p: M2Platform,
    private readonly store: M2Store,
    private readonly exports?: ExportService,
  ) {}

  private async currentVersion(ctx: RequestContext, documentId: string | null) {
    if (!documentId) return null;
    try {
      const v = (await this.p.documents.get(ctx, documentId as UUID)).currentVersion;
      return v.status === 'signed' || v.status === 'approved' || v.status === 'submitted'
        ? v.id
        : null;
    } catch {
      return null;
    }
  }

  /** Pièces de la période (ordre chronologique). */
  async collect(
    ctx: RequestContext,
    q: { from: string; to: string; substanceId?: string | undefined },
  ): Promise<InspectionItem[]> {
    const inP = (iso: string | null | undefined) =>
      !!iso && iso.slice(0, 10) >= q.from && iso.slice(0, 10) <= q.to;
    const sub = (s: string | null | undefined) => !q.substanceId || s === q.substanceId;
    const items: InspectionItem[] = [];
    for (const r of await this.store.find('report')) {
      if (!sub(r.substanceId) || !inP(r.createdAt)) continue;
      items.push({
        kind: 'periodic_report',
        number: r.number,
        status: r.status,
        at: r.createdAt,
        documentVersionId: r.finalVersionId,
      });
    }
    for (const s of await this.store.find('signal')) {
      if (!sub(s.substanceId) || !inP(s.detectedAt)) continue;
      items.push({
        kind: 'signal',
        number: s.number,
        status: s.status,
        at: s.detectedAt,
        documentVersionId: await this.currentVersion(ctx, s.assessmentDocumentId),
      });
    }
    for (const a of await this.store.find('foreignAction')) {
      if (!sub(a.substanceId) || !inP(a.awarenessAt)) continue;
      items.push({
        kind: 'foreign_action',
        number: a.number,
        status: a.status,
        at: a.awarenessAt,
        documentVersionId: await this.currentVersion(ctx, a.noticeDocumentId),
      });
    }
    for (const n of await this.store.find('notice')) {
      if (!sub(n.substanceId) || !inP(n.conclusionAt)) continue;
      items.push({
        kind: 'significant_change_notice',
        number: n.number,
        status: n.status,
        at: n.conclusionAt,
        documentVersionId: await this.currentVersion(ctx, n.documentId),
      });
    }
    for (const r of await this.store.find('rmp')) {
      if (!sub(r.substanceId) || !inP(r.createdAt)) continue;
      items.push({
        kind: 'rmp',
        number: r.number,
        status: r.status,
        at: r.createdAt,
        documentVersionId: await this.currentVersion(ctx, r.bodyDocumentId ?? r.csaDocumentId),
      });
    }
    for (const c of await this.store.find('riskComm')) {
      if (!sub(c.substanceId) || !inP(c.agreedWithHcAt)) continue;
      items.push({
        kind: 'risk_communication',
        number: c.number,
        status: c.status,
        at: c.agreedWithHcAt,
        documentVersionId: c.finalFrVersionId,
      });
    }
    if (!q.substanceId) {
      const codes = new Map((await this.store.find('foreignAuthority')).map((a) => [a.id, a.code]));
      for (const w of await this.store.find('foreignWatchRun')) {
        if (!inP(w.runAt)) continue;
        items.push({
          kind: 'foreign_watch_run',
          number: `${codes.get(w.authorityId) ?? '?'} ${w.runAt.slice(0, 16)}`,
          status: w.status,
          at: w.runAt,
          documentVersionId: null,
        });
      }
      for (const m of await this.store.find('meeting')) {
        if (!inP(m.heldAt)) continue;
        items.push({
          kind: 'safety_meeting',
          number: m.heldAt.slice(0, 10),
          status: m.minutesDocumentId ? 'minutes' : 'held',
          at: m.heldAt,
          documentVersionId: await this.currentVersion(ctx, m.minutesDocumentId),
        });
      }
    }
    return items.sort((a, b) =>
      a.at < b.at ? -1 : a.at > b.at ? 1 : a.number < b.number ? -1 : 1,
    );
  }

  /** `POST /inspection-packages` (pv_head, qa) : index, ZIP PDF/A si l'export est monté. */
  async generate(ctx: RequestContext, body: unknown) {
    const input = parseInput(m2InspectionPackageBodySchema, body);
    if (input.to < input.from) fail('VALIDATION', 'period_inverted', {});
    await this.p.authz.assert(ctx, 'm2.inspection_package.generate');
    const items = await this.collect(ctx, input);
    const jobId = newId(this.p.clock);
    const generatedAt = nowIso(this.p.clock);
    const { content } = fillTemplate(loadTemplate('TPL-M2-INSPECTION-INDEX', ctx.locale ?? 'fr'), {
      'package.from': input.from,
      'package.to': input.to,
      'package.substance': input.substanceId ?? '—',
      'package.generated_at': `${generatedAt} (UTC)`,
      'package.items': items.length
        ? {
            table: [
              ['#', 'Type', 'Numéro / Number', 'Statut / Status', 'Horodatage (UTC)', 'Version'],
              ...items.map((i, n) => [
                String(n + 1),
                i.kind,
                i.number,
                i.status,
                i.at,
                i.documentVersionId ?? '',
              ]),
            ],
          }
        : null,
    });
    const indexDoc = await write(
      this.p,
      ctx,
      'm2.inspection_package.generate',
      { entity: pkgRef(jobId) },
      (tctx) =>
        this.p.documents.create(tctx, {
          type: 'report',
          title: `TPL-M2-INSPECTION-INDEX ${input.from} — ${input.to}`,
          module: 'm2',
          language: ctx.locale === 'en' ? 'en' : 'fr',
          classificationCode: 'PV-M2-INSPECTION',
          links: [{ entity: pkgRef(jobId), role: 'subject' }],
          source: { kind: 'generated', tiptapJson: content as unknown as JsonValue },
        }),
    );
    let pkg: { fileId: string; sha256: string } | undefined;
    const versions = items.map((i) => i.documentVersionId).filter((v): v is string => !!v);
    if (this.exports && versions.length) {
      const out = await this.exports.buildPackage(ctx, {
        name: `m2-inspection-${input.from}-${input.to}`,
        items: [
          { versionId: indexDoc.currentVersion.id, format: 'pdfa', pathInZip: '00-index.pdf' },
          ...versions.map((v, n) => ({
            versionId: v as UUID,
            format: 'pdfa' as const,
            pathInZip: `${String(n + 1).padStart(3, '0')}-${v}.pdf`,
          })),
        ],
      });
      pkg = { fileId: out.fileId, sha256: out.sha256 };
    }
    const view = {
      jobId,
      status: pkg ? ('completed' as const) : ('index_only' as const),
      from: input.from,
      to: input.to,
      substanceId: input.substanceId ?? null,
      generatedAt,
      indexDocumentId: indexDoc.id,
      packageFileId: pkg?.fileId ?? null,
      packageSha256: pkg?.sha256 ?? null,
      items,
    };
    await write(
      this.p,
      ctx,
      'm2.inspection_package.generate',
      { entity: pkgRef(jobId) },
      async (tctx) => {
        await audit(this.p, tctx, {
          action: 'export',
          entity: pkgRef(jobId),
          after: { status: view.status, items: items.length, indexDocumentId: indexDoc.id },
          metadata: { package: view as unknown as JsonValue },
          reason: 'inspection_package',
        });
        await publish(this.p, tctx, safetyInspectionPackageGenerated, {
          jobId,
          occurredAt: generatedAt,
          ...(ctx.actor.kind === 'user' ? { actorId: ctx.actor.id } : {}),
        } as never);
      },
    );
    return { jobId };
  }

  /** `GET /inspection-packages/:id` : relu depuis la piste d'audit. */
  async get(ctx: RequestContext, id: UUID) {
    await this.p.authz.assert(ctx, 'm2.inspection_package.generate');
    const page = await this.p.audit.query(ctx, { entity: pkgRef(id), actions: ['export'] }, {});
    const meta = page.items[0]?.metadata as { package?: unknown } | undefined;
    if (!meta?.package) fail('NOT_FOUND', 'inspection_package_not_found', { id });
    return meta.package;
  }
}
