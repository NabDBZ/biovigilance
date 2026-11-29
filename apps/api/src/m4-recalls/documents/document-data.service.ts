/**
 * Données fusionnées des gabarits de M4 (lot M4-11) : FRM-0356 prérempli depuis le rappel, l'ERS,
 * les lots et les quantités importées (REQ-M4-001, -006, -011) ; déclaration de perte ou de vol
 * depuis l'incident **seulement** (jamais depuis la plainte liée : aucune PII, REQ-M4-070).
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import type { M4Platform } from '../common/platform.js';
import { mustGet, type M4Store } from '../store/store.js';
import { renderM4Template, type M4Lang } from './templates.js';

/** Service des données documentaires. */
export class M4DocumentDataService {
  constructor(
    private readonly p: M4Platform,
    private readonly store: M4Store,
  ) {}

  /** FRM-0356 (gabarit Biomed, P-14) d'un rappel. */
  async frm0356(ctx: RequestContext, recallId: UUID, lang: M4Lang, reportType = 'initial') {
    await this.p.authz.assert(ctx, 'm4.recall.read');
    const r = await mustGet(this.store, 'm4Recall', recallId);
    const lots = await this.store.find('m4RecallLot', { recallId });
    const lotText: string[] = [];
    for (const l of lots) {
      const lot = await this.store.get('m4Lot', l.lotId);
      lotText.push(
        `${lot?.lotNumber ?? l.lotId} (fab. ${lot?.manufacturedAt ?? '—'}, exp. ${
          lot?.expiresAt ?? '—'
        }) : fabriqué/importé ${l.qtyManufacturedOrImported}, distribué au Canada ${
          l.qtyDistributedCa
        }, exporté ${l.qtyExported}, en stock ${l.qtyOnHandAtDecision} ; distribution ${
          l.distributionFrom
        } → ${l.distributionTo ?? '—'}`,
      );
    }
    return renderM4Template('m4.frm0356', lang, {
      reportType,
      brandName: null,
      din: null,
      recallClass: r.recallClass,
      depth: r.levels.join(', '),
      reason: r.reason,
      problemIdentifiedAt: r.problemIdentifiedAt,
      decisionAt: r.decisionAt,
      plannedStartAt: r.plannedStartAt,
      plannedEndAt: r.plannedEndAt,
      company: 'Biomed',
      lots: lotText.join(' ; '),
      causesShortage: r.causesShortage,
      licensor: null,
    });
  }

  /** Déclaration de perte ou de vol (aucune PII ; la plainte liée n'est jamais lue). */
  async lossTheftReport(ctx: RequestContext, incidentId: UUID, lang: M4Lang) {
    await this.p.authz.assert(ctx, 'm4.rsd_incident.read');
    const i = await mustGet(this.store, 'm4RsdIncident', incidentId);
    const lines = await this.store.find('m4RsdIncidentLine', { incidentId });
    return renderM4Template('m4.rsd_loss_theft_report', lang, {
      number: i.number,
      licence: i.facilityLicenceId,
      type: i.type,
      knowledgeAt: i.knowledgeAt,
      agentDiscoveredAt: i.agentDiscoveredAt,
      substances: lines
        .map((l) => `${l.substanceId} : ${l.qtyUnits} u. (${l.qtyBase} mg)`)
        .join(' ; '),
      circumstances: i.description,
      police: i.policeFileNumber ? `${i.policeService} n° ${i.policeFileNumber}` : null,
      agent: i.agentPartnerId,
      transport: i.inTransit ? `${i.carrierName ?? '—'} ${i.trackingNumber ?? ''}`.trim() : null,
    });
  }
}
