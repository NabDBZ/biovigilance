/**
 * Application des observations des connecteurs des lots M5-11 à M5-25 (tables autres que la
 * BDPP, les rappels et la veille réglementaire générique, traitées par `IngestionService`) :
 * GSUR (ajouts et disparitions), avis de conformité, pénuries et cessations, brevets, protection
 * des données, propositions de référentiel (S14), extrait Canada Vigilance (S08, publié à M2) et
 * écarts de réconciliation S01 / S02.
 *
 * Gravité par défaut (§3.4) : `high` pour une nouvelle entrée GSUR ou un nouvel AC sur une de nos
 * molécules, pénurie ou cessation d'un concurrent, nouvelle date de fin de protection ;
 * `critical` pour une pénurie sur un DIN de concédant ; `low` sinon (correspondance seulement).
 *
 * @packageDocumentation
 */
import type { TxRequestContext, UUID } from '@biovigil/contracts';
import {
  regwatchCvExtractLoaded,
  regwatchShortageDetected,
  type M5Severity,
  type M5WatchRole,
} from '@biovigil/contracts/m5';
import { dayToDate, torontoDay } from '../common/dates.js';
import { audit, m5Ref, newId, publish, type M5Platform } from '../common/platform.js';
import type { ReferenceService } from '../reference/reference.service.js';
import type { M5Store, SourceRow, WatchlistEntryRow } from '../store/store.js';
import { raiseAlert } from '../watch/alerts.js';
import type { ObservedChangeInput } from './ingestion.service.js';

type N = Record<string, unknown>;

const day = (v: unknown) => (v ? dayToDate(String(v).slice(0, 10)) : null);
const str = (v: unknown) => (v === undefined || v === null || v === '' ? null : String(v));

/** Application des observations complémentaires. */
export class ObservationApplier {
  constructor(
    private readonly p: M5Platform,
    private readonly store: M5Store,
    private readonly reference?: ReferenceService,
  ) {}

  private async watch(kind: string): Promise<WatchlistEntryRow[]> {
    return this.store.watchlist.list({ kind, active: true });
  }

  /** Entrée de veille dont la valeur figure dans le texte (ingrédient, société). */
  private async matchText(kind: string, text: string, roles?: M5WatchRole[]) {
    const hay = text.toLowerCase();
    return (await this.watch(kind)).find(
      (w) =>
        hay.includes(w.value.toLowerCase()) && (!roles || roles.includes(w.role as M5WatchRole)),
    );
  }

  /** Vrai si la table est prise en charge ici. */
  handles(table: string): boolean {
    return [
      'genericsUnderReview',
      'nocRecords',
      'shortages',
      'patents',
      'dataProtection',
      'rawExtracts',
      'reconciliation',
    ].includes(table);
  }

  async apply(tctx: TxRequestContext, source: SourceRow, runId: string, c: ObservedChangeInput) {
    const n = c.observation.normalized;
    switch (c.observation.table) {
      case 'genericsUnderReview':
        return this.gsur(tctx, runId, c, n);
      case 'nocRecords':
        return this.noc(tctx, runId, c, n);
      case 'shortages':
        return this.shortage(tctx, runId, c, n);
      case 'patents':
        return this.patent(tctx, runId, c, n);
      case 'dataProtection':
        return this.dataProtection(tctx, runId, c, n);
      case 'rawExtracts':
        return this.rawExtract(tctx, runId, n);
      case 'reconciliation':
        return this.reconciliation(tctx, source, runId, n);
      default:
        return undefined;
    }
  }

  private async gsur(tctx: TxRequestContext, runId: string, c: ObservedChangeInput, n: N) {
    const rowHash = String(n.rowHash ?? c.observation.key);
    const asOf = day(n.listAsOf) ?? this.p.clock.now();
    const existing = (await this.store.genericsUnderReview.list({ rowHash }))[0];
    const label = `${String(n.ingredients)} — ${str(n.companyName) ?? 'n.d.'} — ${String(n.acceptedYearMonth)}`;
    if (c.change.kind === 'removed') {
      if (!existing || existing.removedFromListAsOf) return;
      // Date de détection de la disparition (la liste suivante, chargée dans cette exécution).
      await this.store.genericsUnderReview.save(tctx, {
        ...existing,
        removedFromListAsOf: this.p.clock.now(),
      });
      const hit = await this.matchText('ingredient', existing.ingredients);
      await raiseAlert(this.p, this.store, tctx, {
        type: 'gsur_removed',
        severity: hit?.role === 'our_molecule' ? 'high' : 'medium',
        dedupKey: `gsur_removed:${rowHash}`,
        title: `Retrait de la GSUR : ${label}`.slice(0, 200),
        summary:
          'Entrée absente de la dernière liste (AC délivré, retrait ou refus) : vérifier S03/S04.',
        entityType: 'M5GenericUnderReview',
        entityId: existing.id,
        runId,
        ...(hit ? { watchlistEntryId: hit.id } : {}),
      });
      return;
    }
    if (existing) {
      await this.store.genericsUnderReview.save(tctx, { ...existing, lastListAsOf: asOf });
      return;
    }
    const row = {
      id: newId(this.p.clock),
      ingredients: String(n.ingredients),
      companyName: str(n.companyName),
      therapeuticArea: String(n.therapeuticArea ?? ''),
      acceptedYearMonth: String(n.acceptedYearMonth),
      rowHash,
      firstListAsOf: asOf,
      lastListAsOf: asOf,
      removedFromListAsOf: null,
    };
    await this.store.genericsUnderReview.save(tctx, row);
    const hit = await this.matchText('ingredient', row.ingredients);
    if (!hit) return;
    await raiseAlert(this.p, this.store, tctx, {
      type: 'gsur_added',
      severity: hit.role === 'our_molecule' ? 'high' : 'low',
      dedupKey: `gsur_added:${rowHash}`,
      title: `Nouvelle entrée de la GSUR : ${label}`.slice(0, 200),
      summary: `Présentation générique en cours d'examen sur ${hit.label}.`,
      entityType: 'M5GenericUnderReview',
      entityId: row.id,
      runId,
      watchlistEntryId: hit.id,
    });
  }

  private async noc(tctx: TxRequestContext, runId: string, c: ObservedChangeInput, n: N) {
    if (c.change.kind === 'removed') return;
    const nocNumber = Number(n.nocNumber);
    const prev = await this.store.nocRecords.get(String(nocNumber));
    const ingredients = (n.ingredients as string[] | undefined) ?? [];
    await this.store.nocRecords.save(tctx, {
      nocNumber,
      nocDate: day(n.nocDate) ?? this.p.clock.now(),
      manufacturerName: String(n.manufacturerName),
      submissionType: str(n.submissionType),
      submissionClass: str(n.submissionClass),
      isSupplement: typeof n.isSupplement === 'boolean' ? n.isSupplement : null,
      reasonSubmission: str(n.reasonSubmission),
      productType: str(n.productType),
      crpProductName: str(n.crpProductName),
      crpCompanyName: str(n.crpCompanyName),
      dins: (n.dins as string[] | undefined) ?? [],
      ingredients,
      therapeuticClass: str(n.therapeuticClass),
      firstSeenAt: prev?.firstSeenAt ?? this.p.clock.now(),
      contentHash: c.observation.contentHash,
    });
    if (prev || c.change.kind !== 'new') return;
    const hit = await this.matchText('ingredient', ingredients.join(' '));
    if (!hit) return;
    await raiseAlert(this.p, this.store, tctx, {
      type: 'new_noc',
      severity: hit.role === 'our_molecule' ? 'high' : 'low',
      dedupKey: `new_noc:${nocNumber}`,
      title: `Nouvel avis de conformité ${nocNumber} (${String(n.manufacturerName)})`.slice(0, 200),
      summary: `AC du ${String(n.nocDate).slice(0, 10)} sur ${hit.label}.`,
      entityType: 'M5NocRecord',
      entityId: String(nocNumber),
      runId,
      watchlistEntryId: hit.id,
    });
  }

  private async shortage(tctx: TxRequestContext, runId: string, c: ObservedChangeInput, n: N) {
    if (c.change.kind === 'removed' || c.change.kind === 'unchanged') return;
    const reportId = String(n.reportId);
    const kind = n.kind === 'discontinuance' ? 'discontinuance' : 'shortage';
    await this.store.shortages.save(tctx, {
      reportId,
      kind,
      din: str(n.din),
      brandName: str(n.brandName),
      companyName: str(n.companyName),
      ingredients: str(n.ingredients),
      status: String(n.status),
      reason: str(n.reason),
      anticipatedStart: day(n.anticipatedStart),
      actualStart: day(n.actualStart),
      estimatedEnd: day(n.estimatedEnd),
      discontinuationDate: day(n.discontinuationDate),
      updatedAt: day(n.updatedAt) ?? this.p.clock.now(),
      contentHash: c.observation.contentHash,
    });
    const din = n.din ? (await this.watch('din')).find((w) => w.value === n.din) : undefined;
    const hit = din ?? (await this.matchText('ingredient', String(n.ingredients ?? '')));
    if (!hit) return;
    const severity: M5Severity =
      hit.role === 'licensor' && kind === 'shortage'
        ? 'critical'
        : hit.role === 'competitor' || hit.role === 'our_molecule'
          ? 'high'
          : 'low';
    await raiseAlert(this.p, this.store, tctx, {
      type: kind,
      severity,
      dedupKey: `${kind}:${reportId}:${String(n.status)}`,
      title:
        `${kind === 'shortage' ? 'Pénurie' : 'Cessation'} : ${str(n.brandName) ?? reportId}`.slice(
          0,
          200,
        ),
      summary: `Statut « ${String(n.status)} » (${hit.label}).`,
      entityType: 'M5ShortageReport',
      entityId: reportId,
      runId,
      watchlistEntryId: hit.id,
    });
    const status = String(n.status)
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '');
    await publish(this.p, tctx, regwatchShortageDetected, {
      reportId: reportId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64),
      kind,
      ...(n.din && /^\d{8}$/.test(String(n.din)) ? { din: String(n.din) } : {}),
      status: /^[a-z]/.test(status) ? status.slice(0, 64) : `s_${status}`.slice(0, 64),
      matchedRole: hit.role as M5WatchRole,
    });
  }

  private async patent(tctx: TxRequestContext, runId: string, c: ObservedChangeInput, n: N) {
    if (c.change.kind === 'removed' || c.change.kind === 'unchanged') return;
    const drugId = String(n.drugId);
    const formId = str(n.formId);
    const patentNumber = str(n.patentNumber);
    const existing = (await this.store.patents.list({ drugId, formId, patentNumber }))[0];
    const row = {
      id: existing?.id ?? newId(this.p.clock),
      drugId,
      formId,
      patentNumber,
      din: str(n.din),
      ingredient: str(n.ingredient),
      brandName: str(n.brandName),
      firstPerson: str(n.firstPerson),
      filingDate: day(n.filingDate),
      grantDate: day(n.grantDate),
      expiryDate: day(n.expiryDate),
      raw: (n.raw as object | undefined) ?? {},
      contentHash: c.observation.contentHash,
    };
    await this.store.patents.save(tctx, row);
    const hit = await this.matchText('ingredient', row.ingredient ?? '');
    if (!hit) return;
    await raiseAlert(this.p, this.store, tctx, {
      type: 'patent_change',
      severity: hit.role === 'our_molecule' ? 'high' : 'low',
      dedupKey: `patent_change:${drugId}:${patentNumber ?? '-'}:${c.observation.contentHash.slice(0, 12)}`,
      title: `Registre des brevets : ${patentNumber ?? 'n.d.'} (${row.ingredient ?? ''})`.slice(
        0,
        200,
      ),
      summary: `Inscription ${c.change.kind === 'new' ? 'nouvelle' : 'modifiée'} ; expiration ${String(n.expiryDate ?? 'n.d.')}.`,
      entityType: 'M5PatentListing',
      entityId: row.id,
      runId,
      watchlistEntryId: hit.id,
    });
  }

  private async dataProtection(
    tctx: TxRequestContext,
    runId: string,
    c: ObservedChangeInput,
    n: N,
  ) {
    if (c.change.kind === 'removed' || c.change.kind === 'unchanged') return;
    const submissionNumber = String(n.submissionNumber);
    const innovativeDrug = String(n.innovativeDrug);
    const existing = (
      await this.store.dataProtection.list({ submissionNumber, innovativeDrug })
    )[0];
    const row = {
      id: existing?.id ?? newId(this.p.clock),
      medicinalIngredient: String(n.medicinalIngredient),
      submissionNumber,
      innovativeDrug,
      manufacturer: String(n.manufacturer),
      nocDate: day(n.nocDate) ?? this.p.clock.now(),
      noFileDate: day(n.noFileDate) ?? this.p.clock.now(),
      pediatricExtension: Boolean(n.pediatricExtension),
      protectionEndDate: day(n.protectionEndDate) ?? this.p.clock.now(),
      section: String(n.section ?? 'human_active'),
      registerUpdatedAt: day(n.registerUpdatedAt) ?? this.p.clock.now(),
    };
    await this.store.dataProtection.save(tctx, row);
    const hit = await this.matchText('ingredient', row.medicinalIngredient);
    if (!hit) return;
    await raiseAlert(this.p, this.store, tctx, {
      type: 'data_protection_change',
      severity: hit.role === 'our_molecule' ? 'high' : 'low',
      dedupKey: `data_protection_change:${submissionNumber}:${String(n.protectionEndDate)}`,
      title: `Protection des données : ${innovativeDrug} (${row.medicinalIngredient})`.slice(
        0,
        200,
      ),
      summary: `Fin de la protection : ${String(n.protectionEndDate)}.`,
      entityType: 'M5DataProtectionEntry',
      entityId: row.id,
      runId,
      watchlistEntryId: hit.id,
    });
  }

  /** Extrait S08 : aucune donnée en tables M5 ; événement à M1 et M2 (INT-14). */
  private async rawExtract(tctx: TxRequestContext, runId: string, n: N) {
    if (n.kind !== 'cv_extract') return;
    await publish(this.p, tctx, regwatchCvExtractLoaded, {
      runId: runId as UUID,
      coverageTo: String(n.coverageTo).slice(0, 10),
      objectKey: String(n.objectKey)
        .replace(/[^A-Za-z0-9/._-]/g, '_')
        .slice(0, 512),
    });
  }

  /** Écart de réconciliation S01 / S02 (REQ-M5-027, §12-2) : consigné à l'audit. */
  private async reconciliation(tctx: TxRequestContext, source: SourceRow, runId: string, n: N) {
    await audit(this.p, tctx, {
      action: 'create',
      entity: m5Ref('ingestion_run', runId),
      after: {
        reconciliation: true,
        sourceCode: source.code,
        matchedPct: Number(n.matchedPct ?? 0),
        gaps: Number(n.gaps ?? 0),
        day: torontoDay(this.p.clock.now()),
      },
    });
  }

  /**
   * Proposition de référentiel extraite d'une page surveillée (S14) : nouvelle version
   * `proposed` du frais ou de la norme, jamais utilisée avant la double vérification (REQ-M5-028).
   */
  async proposeReference(tctx: TxRequestContext, proposal: N): Promise<void> {
    if (!this.reference) return;
    const kind = proposal.kind === 'standard' ? 'standards' : 'fees';
    await this.reference.proposeFromConnector(tctx, kind, {
      code: String(proposal.code),
      ...(proposal.amountCad !== undefined ? { amountCad: String(proposal.amountCad) } : {}),
      ...(proposal.totalDays !== undefined ? { totalDays: Number(proposal.totalDays) } : {}),
      effectiveFrom: String(proposal.effectiveFrom),
      sourceUrl: String(proposal.sourceUrl),
    });
  }
}
