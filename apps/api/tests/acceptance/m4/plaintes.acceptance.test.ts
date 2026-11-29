// Tests d'acceptation M4 (spec §13) — plaintes qualité (lot M4-05). Titres identiques à
// `plaintes.feature`. Données 100 % synthétiques.
import { icsrCaseQualityIssueFlagged, type BiovigilError, type UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import {
  SYNTH_LICENSOR,
  SYNTH_PRESENTATION,
  createM4TestBed,
  type M4TestBed,
} from '../../../src/m4-recalls/test-support/setup.js';

const ATTACHMENT = '019acb00-0000-7000-9000-0000004a0001';
const SYNTH_NAME = 'Plaignant Fictif-Synth';
const SYNTH_PHONE = '555-0100';

async function complaint(t: M4TestBed, receivedAt: string, extra: Record<string, unknown> = {}) {
  return t.complaints.create(t.as('qa'), {
    receivedAt,
    channel: 'phone',
    reporterType: 'pharmacist',
    reporterName: SYNTH_NAME,
    reporterContact: SYNTH_PHONE,
    productPresentationId: SYNTH_PRESENTATION,
    category: 'quality_defect',
    description: 'Comprimés fissurés dans un flacon (données synthétiques).',
    hasAdverseEvent: false,
    ...extra,
  });
}

const triage = (t: M4TestBed, id: UUID, hasAdverseEvent: boolean) =>
  t.complaints.triage(t.as('qa'), id, {
    category: 'quality_defect',
    hasAdverseEvent,
    rsdRelevant: false,
    critical: false,
  });

async function reason(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (e) {
    return (e as BiovigilError).details?.reason ?? (e as Error).message;
  }
  throw new Error('aurait dû échouer');
}

describe('Fonctionnalité: Plaintes qualité', () => {
  it('@REQ-M4-019 Scénario: Une plainte avec un effet indésirable crée un cas M1 avec le même jour 0', async () => {
    const t = createM4TestBed('2027-02-01T15:00:00Z');
    // Étant donné une plainte reçue le "2027-02-01T09:00:00-05:00"
    const c = await complaint(t, '2027-02-01T14:00:00Z');
    // Quand elle est triée avec "hasAdverseEvent" à vrai
    await triage(t, c.id as UUID, true);
    // Alors l'événement "supply.complaint.adverse_event_detected" est publié avec receivedAt …
    const evts = t.core.events.published('supply.complaint.adverse_event_detected');
    expect(evts).toHaveLength(1);
    const payload = evts[0]!.payload as Record<string, unknown>;
    expect(Date.parse(payload.receivedAt as string)).toBe(Date.parse('2027-02-01T09:00:00-05:00'));
    // Et l'événement ne contient aucun champ PII
    const text = JSON.stringify(evts[0]);
    expect(text).not.toContain(SYNTH_NAME);
    expect(text).not.toContain(SYNTH_PHONE);
    expect(text).not.toContain('fissurés');
    expect(Object.keys(payload).sort()).toEqual(
      ['complaintId', 'number', 'productPresentationId', 'receivedAt'].sort(),
    );
    // Échéance SOP de transfert (1 jour) depuis le même jour 0.
    const dl = (await t.complaints.openDeadlines(c.id as UUID)).find(
      (d) => d.rule === 'M4_COMPLAINT_AE_HANDOFF_1D',
    );
    expect(dl?.day0).toBe('2027-02-01');
  });

  it('@REQ-M4-016 @REQ-M4-017 @REQ-M4-070 Scénario: Dossier de plainte, PII chiffrée et masquée, clôture signée par le responsable AQ', async () => {
    const t = createM4TestBed('2027-02-01T15:00:00Z');
    // Étant donné une plainte reçue avec le nom et le téléphone d'un plaignant fictif
    const c = await complaint(t, '2027-02-01T14:00:00Z');
    // Alors le dossier est numéroté … et les champs PII sont masqués sans permission
    expect(c.number).toBe('BIO-PQ-2027-000001');
    const asRa = await t.complaints.get(t.as('regulatory_affairs'), c.id as UUID);
    expect(asRa.piiMasked).toBe(true);
    expect(asRa.reporterName).toBeNull();
    expect(c.reporterName).toBe(SYNTH_NAME); // `qa` peut démasquer
    const stored = await t.store.get('m4Complaint', c.id as UUID);
    expect(stored!.reporterName).not.toContain('Fictif');
    expect(JSON.stringify(t.core.events.published())).not.toContain(SYNTH_NAME);
    // Et les échéances … sont programmées
    const rules = (await t.complaints.openDeadlines(c.id as UUID)).map((d) => d.rule).sort();
    expect(rules).toEqual(['M4_COMPLAINT_INVESTIGATION_30D', 'M4_COMPLAINT_TRIAGE_1BD']);
    // Quand l'enquête, la réponse du concédant et la CAPA sont consignées
    await triage(t, c.id as UUID, false);
    await t.complaints.licensorNotice(t.as('qa'), c.id as UUID, {
      licensorPartnerId: SYNTH_LICENSOR,
      notifiedAt: '2027-02-01T16:00:00Z',
      attachmentId: ATTACHMENT,
    });
    await t.complaints.licensorResponse(t.as('qa'), c.id as UUID, {
      receivedAt: '2027-02-01T17:00:00Z',
      licensorReference: 'SYNTH-LIC-001',
      attachmentId: ATTACHMENT,
    });
    await t.complaints.defineCapa(t.as('qa'), c.id as UUID, {
      rootCause: 'Réglage de la presse (synthétique).',
      capaRef: 'CAPA-SYNTH-1',
    });
    // Et le responsable AQ clôt la plainte avec une signature "approved"
    const qa = t.as('qa');
    const challenge = await t.complaints.closeChallenge(qa, c.id as UUID);
    const closed = await t.complaints.close(qa, c.id as UUID, { esign: t.proof(qa, challenge) });
    // Alors la plainte est "closed" et l'événement "supply.complaint.closed" est publié
    expect(closed.status).toBe('closed');
    expect(t.core.events.published('supply.complaint.closed')).toHaveLength(1);
    expect((await t.complaints.openDeadlines(c.id as UUID)).length).toBe(0);
  });

  it('@REQ-M4-017 Scénario: Clôture refusée avant la CAPA', async () => {
    const t = createM4TestBed('2027-02-01T15:00:00Z');
    const c = await complaint(t, '2027-02-01T14:00:00Z');
    await triage(t, c.id as UUID, false);
    const qa = t.as('qa');
    const challenge = await t.complaints.closeChallenge(qa, c.id as UUID);
    const r = await reason(t.complaints.close(qa, c.id as UUID, { esign: t.proof(qa, challenge) }));
    expect(r).toBe('M4_INVALID_TRANSITION');
  });

  it('@REQ-M4-019 Scénario: Problème de qualité signalé par M1 (INT-05)', async () => {
    const t = createM4TestBed('2027-02-01T15:00:00Z');
    const caseId = '019acb00-0000-7000-9000-0000004b0001' as UUID;
    // Étant donné l'événement "icsr.case.quality_issue_flagged" d'un cas M1 fictif
    const m1 = t.core.events.forModule('m1');
    const ctx = t.as('pv_specialist');
    await t.core.transactions.run(ctx, (tctx) =>
      m1.publish(tctx, icsrCaseQualityIssueFlagged, {
        caseId,
        productPresentationId: SYNTH_PRESENTATION,
        batchLot: 'SYNTH-L1',
        situation: 'counterfeit',
      }),
    );
    await t.core.events.drain();
    // Alors une plainte "received" liée au cas est créée
    const rows = await t.store.find('m4Complaint', { m1CaseId: caseId });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe('received');
    expect(rows[0]!.category).toBe('counterfeit_suspected');
    // Et le même événement relivré ne crée pas de doublon
    const id = t.core.events.published('icsr.case.quality_issue_flagged')[0]!.id;
    await t.core.events.redeliver(id);
    expect(await t.store.find('m4Complaint', { m1CaseId: caseId })).toHaveLength(1);
  });
});
