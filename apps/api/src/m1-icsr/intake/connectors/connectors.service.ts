/**
 * Connecteurs de réception (lot M1-16) : chaque source crée un **intake** (jamais un cas direct) ;
 * la validité des quatre critères reste un contrôle humain (REQ-M1-006).
 *
 * - **M4** : `supply.complaint.adverse_event_detected` → intake `quality_complaint`
 *   (`externalRef` = plainte, idempotent ; jour de réception = réception de la plainte, REQ-M4-019).
 *   `supply.rsd_incident.detected` : accusé de l'incident RSD, tracé (INT-05 : M4 n'accuse pas
 *   l'alerte, mais crée l'incident).
 * - **Partenaires** : import d'un fichier E2B (R2 ou R3 détecté, un intake par ICSR, reprise sur
 *   erreur : un message en échec n'arrête pas les autres, rejouer ne crée pas de doublon) ou d'un
 *   CIOMS I (pièce + champs saisis).
 * - **Canada Vigilance** (REQ-M1-012) : M1 ne télécharge rien (M5 dépose l'extrait,
 *   `regwatch.cv_extract.loaded`). Connecteur **désactivé** tant que `CV_DB_IMPORT_ENABLED` est
 *   faux ou qu'aucune source d'extrait n'est configurée (doublure) ; actif, il indexe les numéros AER
 *   (détection de doublons, REQ-M1-013) sans jamais créer ni soumettre de cas
 *   (`CV_DB_CASES_AUTO_SUBMIT = false`).
 *
 * @packageDocumentation
 */
import type { RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  intakeImportCiomsBodySchema,
  intakeImportE2bBodySchema,
  intakeImportReportSchema,
  type IntakeChannel,
} from '@biovigil/contracts/m1';
import { parseR2, parseR3, type Batch, type ValidationIssue } from '@biovigil/e2b';
import type { M1Flags } from '../../common/flags.js';
import { audit, fail, m1Ref, parseInput, write, type M1Platform } from '../../common/platform.js';
import type { IcsrRepository } from '../../store/repository.js';
import type { IntakeService } from '../../validity/intake.service.js';
import type { z } from 'zod';

/** Lecture d'un fichier déjà téléversé (stockage de M0, WORM). */
export interface ImportFileSource {
  read(ctx: RequestContext, fileId: UUID): Promise<Uint8Array>;
}

/** Index des numéros AER connus de l'extrait Canada Vigilance (doublons, REQ-M1-013). */
export interface CvExtractIndex {
  /** Ajoute les numéros AER de l'extrait (cumulatif : un numéro déjà déclaré le reste). */
  merge(tctx: TxRequestContext, runId: UUID, aerNumbers: readonly string[]): Promise<void>;
  has(aerNumber: string): Promise<boolean>;
  count(): Promise<number>;
}

/** Index en mémoire (tests, banc d'essai). */
export class InMemoryCvExtractIndex implements CvExtractIndex {
  private aer = new Set<string>();
  runId?: UUID;
  async merge(_tctx: TxRequestContext, runId: UUID, aerNumbers: readonly string[]) {
    this.aer = new Set([...this.aer, ...aerNumbers]);
    this.runId = runId;
  }
  async has(aerNumber: string) {
    return this.aer.has(aerNumber);
  }
  async count() {
    return this.aer.size;
  }
}

/** Dépendances des connecteurs. */
export interface IntakeConnectorDeps {
  /** Source des fichiers téléversés ; absente : imports de fichiers refusés. */
  files?: ImportFileSource;
  /** Extrait Canada Vigilance : source des fichiers et index ; absents : connecteur désactivé. */
  cvIndex?: CvExtractIndex;
  flags: M1Flags;
}

/** Rapport d'import (contrat `intakeImportReportSchema`). */
export type ImportReport = z.infer<typeof intakeImportReportSchema>;

const FORMAT_BY_ROOT = (xml: string): 'R2' | 'R3' =>
  xml.includes('MCCI_IN200100UV01') ? 'R3' : 'R2';

/** Connecteurs de réception. */
export class IntakeConnectors {
  constructor(
    private readonly p: M1Platform,
    private readonly intakes: IntakeService,
    private readonly repo: IcsrRepository,
    private readonly deps: IntakeConnectorDeps,
  ) {}

  /** Crée l'intake d'une source externe, une seule fois par `(type, référence)`. */
  private async once(
    tctx: TxRequestContext,
    ref: { type: string; value: string },
    input: Parameters<IntakeService['create']>[1],
    meta: Record<string, string | number | boolean>,
  ): Promise<{ id: UUID; intakeNumber: string; created: boolean }> {
    const known = await this.repo.findIntakeByExternalRef(ref.type, ref.value);
    if (known) return { id: known.id, intakeNumber: known.intakeNumber, created: false };
    const created = await this.intakes.create(tctx, {
      ...input,
      externalRef: ref.value,
      externalRefType: ref.type,
    });
    await audit(this.p, tctx, {
      action: 'import',
      entity: m1Ref('icsr_intake', created.id),
      reason: `intake_channel:${input.channel}`,
      metadata: { channel: input.channel, ...meta },
    });
    return { ...created, created: true };
  }

  // ───────────────────────────── M4 ─────────────────────────────

  /** `supply.complaint.adverse_event_detected` (REQ-M4-019) : intake `quality_complaint`. */
  async onQualityComplaint(
    ctx: RequestContext,
    payload: { complaintId: UUID; number: string; receivedAt: string },
  ) {
    return write(this.p, ctx, null, undefined, (tctx) =>
      this.once(
        tctx,
        { type: 'm4_complaint', value: payload.complaintId },
        {
          channel: 'quality_complaint',
          sourceNature: 'unsolicited',
          receivedAt: new Date(payload.receivedAt).toISOString(),
          summaryFree: `[quality_complaint] ${payload.number}`,
        },
        { source: 'm4', complaint: payload.number },
      ),
    );
  }

  /** `supply.rsd_incident.detected` : M4 a ouvert l'incident (accusé tracé, INT-05). */
  async onRsdIncidentDetected(
    ctx: RequestContext,
    payload: { incidentId: UUID; knowledgeAt: string },
  ) {
    return write(this.p, ctx, null, undefined, async (tctx) => {
      await audit(this.p, tctx, {
        action: 'update',
        entity: m1Ref('icsr_intake', payload.incidentId),
        reason: 'm4_rsd_incident_detected',
        metadata: { incidentId: payload.incidentId, knowledgeAt: payload.knowledgeAt },
      });
    });
  }

  // ───────────────────────────── Partenaires ─────────────────────────────

  private async file(ctx: RequestContext, fileId: UUID): Promise<Uint8Array> {
    if (!this.deps.files) fail('INVALID_STATE', 'import_source_unavailable');
    return this.deps.files.read(ctx, fileId);
  }

  /** `POST /intakes/import/e2b` : un intake par ICSR, reprise sur erreur. */
  async importE2b(ctx: RequestContext, input: unknown): Promise<ImportReport> {
    const body = parseInput<{ fileId: UUID; partnerId: UUID }>(intakeImportE2bBodySchema, input);
    await this.p.authz.assert(ctx, 'm1.intake.import');
    const xml = new TextDecoder().decode(await this.file(ctx, body.fileId));
    const format = FORMAT_BY_ROOT(xml);
    let batch: Batch | undefined;
    let issues: ValidationIssue[] = [];
    try {
      const r = format === 'R3' ? parseR3(xml) : parseR2(xml);
      batch = r.batch;
      issues = r.issues;
    } catch {
      issues = [{ ruleId: 'XML_PARSE', severity: 'error', path: '/', message: 'parse' }];
    }
    const intakes: { id: UUID; intakeNumber: string }[] = [];
    const out = issues.map((i) => ({
      ruleId: i.ruleId,
      severity: i.severity,
      path: i.path.slice(0, 300),
    }));
    for (const m of batch?.messages ?? []) {
      const ref = m.icsr.c.safetyReportId;
      try {
        const r = await write(this.p, ctx, null, undefined, (tctx) =>
          this.once(
            tctx,
            { type: 'partner_case', value: ref },
            {
              channel: 'partner',
              sourceNature: 'unsolicited',
              receivedAt: this.p.clock.now().toISOString(),
              summaryFree: [
                '[e2b_import]',
                ...m.icsr.e.map((e) => `reaction: ${e.primarySourceReaction}`),
                ...m.icsr.g.map((g) => `product: ${g.nameAsReported}`),
              ].join('\n'),
            },
            { source: 'partner_e2b', partnerId: body.partnerId, format },
          ),
        );
        intakes.push({ id: r.id, intakeNumber: r.intakeNumber });
      } catch {
        out.push({
          ruleId: 'IMPORT_MESSAGE_FAILED',
          severity: 'error',
          path: `/${ref}`.slice(0, 300),
        });
      }
    }
    return intakeImportReportSchema.parse({
      intakes,
      format,
      messageCount: batch?.messages.length ?? 0,
      issues: out,
    });
  }

  /** `POST /intakes/import/cioms` : pièce CIOMS I et champs saisis. */
  async importCioms(ctx: RequestContext, input: unknown) {
    const body = parseInput<z.infer<typeof intakeImportCiomsBodySchema>>(
      intakeImportCiomsBodySchema,
      input,
    );
    await this.p.authz.assert(ctx, 'm1.intake.import');
    return write(this.p, ctx, null, undefined, async (tctx) => {
      const ref = body.externalRef ?? `cioms:${body.fileId}`;
      const r = await this.once(
        tctx,
        { type: 'partner_case', value: ref },
        {
          channel: 'partner' satisfies IntakeChannel,
          sourceNature: 'unsolicited',
          receivedAt: body.receivedAt,
          ...(body.partnerReceivedAt ? { partnerReceivedAt: body.partnerReceivedAt } : {}),
          attachmentIds: [body.fileId],
          summaryFree: String(body.summaryFree ?? '[cioms_import]'),
        },
        { source: 'partner_cioms', ...(body.partnerId ? { partnerId: body.partnerId } : {}) },
      );
      return { id: r.id, intakeNumber: r.intakeNumber };
    });
  }

  // ───────────────────────────── Canada Vigilance ─────────────────────────────

  /**
   * `regwatch.cv_extract.loaded` : désactivé (doublure) sans index configuré ou si
   * `CV_DB_IMPORT_ENABLED` est faux ; ne crée jamais de cas. `lines` : numéros AER lus de l'objet
   * déposé par M5 (la lecture de l'objet est faite par l'appelant, travailleur).
   */
  async onCvExtract(
    ctx: RequestContext,
    payload: { runId: UUID; coverageTo: string },
    aerNumbers: readonly string[] | undefined,
  ): Promise<{ status: 'imported' | 'disabled'; count: number }> {
    const enabled = await this.deps.flags.bool('CV_DB_IMPORT_ENABLED');
    return write(this.p, ctx, null, undefined, async (tctx) => {
      if (!enabled || !this.deps.cvIndex || aerNumbers === undefined) {
        await audit(this.p, tctx, {
          action: 'import',
          entity: m1Ref('icsr_intake', payload.runId),
          reason: 'cv_extract_skipped',
          metadata: {
            runId: payload.runId,
            enabled,
            configured: Boolean(this.deps.cvIndex),
            readable: aerNumbers !== undefined,
          },
        });
        return { status: 'disabled' as const, count: 0 };
      }
      await this.deps.cvIndex.merge(tctx, payload.runId, aerNumbers);
      await audit(this.p, tctx, {
        action: 'import',
        entity: m1Ref('icsr_intake', payload.runId),
        reason: 'cv_extract_imported',
        metadata: {
          runId: payload.runId,
          coverageTo: payload.coverageTo,
          count: aerNumbers.length,
        },
      });
      return { status: 'imported' as const, count: aerNumbers.length };
    });
  }

  /** Numéro AER déjà connu de Canada Vigilance (REQ-M1-013) ? */
  async knownInCanadaVigilance(aerNumber: string): Promise<boolean> {
    return (await this.deps.cvIndex?.has(aerNumber)) ?? false;
  }
}
