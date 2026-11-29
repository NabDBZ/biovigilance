// Tests d'acceptation M7 — personnel, fournisseurs, ententes et audits (lots M7-18, M7-19).
// Titres identiques à `personnel-suppliers-audits.feature`. Données 100 % synthétiques.
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { seed } from '../../../src/m7-quality/test-support/fixtures.js';
import { createM7TestBed } from '../../../src/m7-quality/test-support/setup.js';

const P1 = '01900000-0000-7000-8000-000000000101';
const P2 = '01900000-0000-7000-8000-000000000102';
const P3 = '01900000-0000-7000-8000-000000000103';
const ORG = '01900000-0000-7000-8000-000000000201';
const DOC = '01900000-0000-7000-8000-000000000301';

const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e: { details?: { reason?: string }; code?: string }) =>
      e.details?.reason ? `m7.errors.${e.details.reason}` : String(e.code),
  );

describe('Fonctionnalité: Personnel, fournisseurs et audits', () => {
  it('@REQ-M7-028 @REQ-M7-003 Scénario: Le dossier du personnel désigne la personne responsable de la PV, son suppléant et les QHCP', async () => {
    const t = createM7TestBed();
    const qa = t.as(['qa']);
    // Étant donné un dossier du personnel sans désignation
    // Alors les désignations "pv_responsible", "pv_alternate" et "qhcp" sont signalées manquantes
    expect((await t.svc.personnel.keyDesignations()).missing).toEqual([
      'pv_responsible',
      'pv_alternate',
      'qhcp',
    ]);
    // Quand la personne responsable, un suppléant distinct et un QHCP sont désignés
    const from = '2026-01-01';
    await t.svc.personnel.create(qa, {
      personId: P1,
      pvDesignation: 'pv_responsible',
      validFrom: from,
    });
    await t.svc.personnel.create(qa, {
      personId: P2,
      pvDesignation: 'pv_alternate',
      validFrom: from,
    });
    await t.svc.personnel.create(qa, { personId: P3, pvDesignation: 'qhcp', validFrom: from });
    // Alors aucune désignation ne manque
    const k = await t.svc.personnel.keyDesignations();
    expect(k).toMatchObject({ pvResponsible: P1, pvAlternate: P2, qhcp: [P3], missing: [] });
    // Et une seconde personne responsable en même temps est refusée
    expect(
      await reasonOf(
        t.svc.personnel.create(qa, {
          personId: P3,
          pvDesignation: 'pv_responsible',
          validFrom: '2026-06-01',
        }),
      ),
    ).toBe('m7.errors.invalid_transition');
    // Et la personne responsable ne peut pas être son propre suppléant
    const old = await t.svc.personnel.list(qa, { designation: 'pv_alternate' });
    await t.svc.personnel.patch(qa, old.items[0]!.id, { validTo: '2026-03-31' });
    expect(
      await reasonOf(
        t.svc.personnel.create(qa, {
          personId: P1,
          pvDesignation: 'pv_alternate',
          validFrom: '2026-04-01',
        }),
      ),
    ).toBe('m7.errors.invalid_transition');
    expect((await t.svc.personnel.keyDesignations()).missing).toEqual(['pv_alternate']);
  });

  it("@REQ-M7-004 @REQ-M7-029 @REQ-M7-040 Scénario: Un fournisseur n'est qualifié qu'avec une entente écrite et, hors Québec, une EFVP approuvée", async () => {
    const t = createM7TestBed();
    const qa = t.as(['qa']);
    // Étant donné le fournisseur de PV "Rusan Pharma" avec dataOutsideQuebec=true
    const s = await t.svc.suppliers.create(qa, {
      organizationId: ORG,
      serviceType: 'pv_vendor',
      dataOutsideQuebec: true,
    });
    // Quand l'AQ tente de le qualifier sans entente écrite
    // Alors l'action est refusée
    expect(
      await reasonOf(t.svc.suppliers.patch(qa, s.id, { qualificationStatus: 'qualified' })),
    ).toBe('m7.errors.invalid_input');
    // Quand l'entente est jointe mais qu'aucune EFVP approuvée n'appuie un flux actif
    // Alors l'action est refusée avec "m7.errors.art17_efvp_required"
    expect(
      await reasonOf(
        t.svc.suppliers.patch(qa, s.id, {
          agreementDocIds: [DOC],
          qualificationStatus: 'qualified',
        }),
      ),
    ).toBe('m7.errors.art17_efvp_required');
    // Quand un flux actif repose sur une EFVP approuvée
    const efvp = await seed(t, 'm7PrivacyImpactAssessment', {
      number: 'BIO-EFVP-2026-001',
      trigger: 'outside_quebec',
      subjectRef: 'SDEA Rusan (synthétique)',
      dataCategories: ['health'],
      destinations: ['Inde'],
      risks: [],
      measures: [],
      status: 'approved',
    });
    await seed(t, 'm7CrossBorderTransfer', {
      supplierId: s.id,
      destination: 'Inde',
      purpose: 'Échange de données de PV (SDEA)',
      efvpId: efvp.id,
      agreementDocVersionId: DOC,
      activeFrom: t.clock.now(),
      status: 'active',
    });
    const q = await t.svc.suppliers.patch(qa, s.id, {
      agreementDocIds: [DOC],
      qualificationStatus: 'qualified',
    });
    // Alors le fournisseur est qualifié, sa revue et celle de l'entente de PV sont planifiées
    expect(q.qualificationStatus).toBe('qualified');
    expect(q.nextReviewAt).not.toBeNull();
    const rules = (
      await t.biz.deadlines.listForEntity({ module: 'm7', type: 'supplier', id: s.id as UUID })
    ).map((d) => d.rule);
    expect(rules.sort()).toEqual(['M7_PV_AGREEMENT_REVIEW', 'M7_SUPPLIER_REVIEW']);
  });

  it('@REQ-M7-030 Scénario: Un audit interne de la PV est fait par une personne indépendante et chaque constat majeur a une CAPA', async () => {
    const t = createM7TestBed();
    const qa = t.as(['qa']);
    // Étant donné une personne qui détient le rôle pv_specialist
    t.directory.set('pv_specialist', [P1 as UUID]);
    // Quand elle est désignée auditrice d'un audit interne
    const body = {
      type: 'internal',
      scope: 'Système de PV : déclaration des ICSR',
      plannedAt: t.clock.now().toISOString(),
    };
    // Alors l'action est refusée avec "m7.errors.auditor_not_independent"
    expect(await reasonOf(t.svc.audits.create(qa, { ...body, auditorPersonId: P1 }))).toBe(
      'm7.errors.auditor_not_independent',
    );
    // Quand une auditrice indépendante consigne un constat majeur
    const a = await t.svc.audits.create(qa, { ...body, auditorPersonId: P2 });
    const f = await t.svc.audits.findings.create(qa, a.id, {
      severity: 'major',
      category: 'icsr_reporting',
      text: 'Deux ICSR graves déclarés au-delà de 15 jours (synthétique).',
    });
    // Alors une CAPA planifiée avec un échéancier est liée au constat
    expect(f.capaId).not.toBeNull();
    const capa = await t.svc.capas.get(qa, f.capaId!);
    expect(capa).toMatchObject({ sourceType: 'audit', sourceId: a.id, status: 'planned' });
    expect(t.core.events.published('quality.audit.finding_created')).toHaveLength(1);
    const minor = await t.svc.audits.findings.create(qa, a.id, {
      severity: 'minor',
      category: 'records',
      text: 'Index incomplet.',
    });
    expect(minor.capaId).toBeNull();
    // Et la revue de direction est consignée
    expect(
      await reasonOf(
        t.svc.audits.patch(qa, a.id, { managementReviewedAt: t.clock.now().toISOString() }),
      ),
    ).toBe('m7.errors.invalid_transition');
    const done = await t.svc.audits.patch(qa, a.id, {
      performedAt: t.clock.now().toISOString(),
      managementReviewedAt: t.clock.now().toISOString(),
    });
    expect(done.managementReviewedAt).not.toBeNull();
  });
});
