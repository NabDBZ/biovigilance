// Tests d'acceptation M7 (spec §13) — Loi 25 (lots M7-24, M7-25).
// Titres identiques à `privacy.feature`. Données 100 % synthétiques.
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { signedVersion } from '../../../src/m7-quality/test-support/fixtures.js';
import { createM7TestBed, type M7TestBed } from '../../../src/m7-quality/test-support/setup.js';

const ORG = '01900000-0000-7000-8000-000000000201';
const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e: { details?: { reason?: string }; code?: string }) =>
      e.details?.reason ? `m7.errors.${e.details.reason}` : String(e.code),
  );

async function incident(t: M7TestBed, affected = 1) {
  const emp = t.as(['employee']);
  const { incidentId } = await t.svc.incidents.report(emp, {
    infoDescription: 'Initiales de patient (synthétique : X.Y.) et numéro de cas',
    circumstances: 'Courriel envoyé au mauvais destinataire externe',
    occurredFrom: '2026-12-07T13:00:00Z',
    occurredTo: '2026-12-07T13:05:00Z',
    awareAt: '2026-12-07T14:00:00Z',
    affectedCount: affected,
  });
  return incidentId;
}

describe('Fonctionnalité: Loi 25', () => {
  it('@REQ-M7-040 @REQ-M7-036 Scénario: Communication hors Québec sans EFVP', async () => {
    const t = createM7TestBed();
    const qa = t.as(['qa']);
    // Étant donné le fournisseur "Rusan Pharma" avec dataOutsideQuebec=true
    const s = await t.svc.suppliers.create(qa, {
      organizationId: ORG,
      serviceType: 'pv_vendor',
      dataOutsideQuebec: true,
    });
    // Et aucune EFVP approuvée ni entente écrite liée
    const efvp = await t.svc.efvp.create(qa, {
      trigger: 'outside_quebec',
      subjectRef: 'SDEA Rusan (synthétique)',
      dataCategories: ['health'],
      destinations: ['Inde'],
    });
    // Quand pv_head active l'échange de données SDEA
    const head = t.as(['pv_head']);
    // Alors l'activation est refusée avec "m7.errors.art17_efvp_required"
    expect(
      await reasonOf(
        t.svc.efvp.transfers.create(qa, {
          supplierId: s.id,
          destination: 'Inde',
          purpose: 'Échange de données de PV (SDEA)',
          efvpId: efvp.id,
          agreementDocVersionId: '01900000-0000-7000-8000-000000000301',
          activeFrom: '2026-12-07',
        }),
      ),
    ).toBe('m7.errors.art17_efvp_required');
    expect(
      await reasonOf(
        t.svc.suppliers.patch(head, s.id, {
          agreementDocIds: [ORG],
          qualificationStatus: 'qualified',
        }),
      ),
    ).toBe('m7.errors.art17_efvp_required');
  });

  it('@REQ-M7-036 @REQ-M7-040 @REQ-M7-035 @REQ-M7-041 Scénario: Une EFVP hors Québec approuvée par le responsable permet le flux', async () => {
    const t = createM7TestBed();
    const po = t.as(['privacy_officer']);
    // Étant donné une EFVP "outside_quebec" sans évaluation du régime juridique
    const e = await t.svc.efvp.create(po, {
      trigger: 'outside_quebec',
      subjectRef: 'SDEA Rusan (synthétique)',
      dataCategories: ['health'],
      destinations: ['Inde'],
      conclusion: 'adequate_with_measures',
    });
    // Quand le responsable tente de l'approuver
    // Alors l'action est refusée
    expect(
      await reasonOf(
        t.svc.efvp.approve(po, e.id, { esign: await t.esign(po, { snapshot: { efvp: e.id } }) }),
      ),
    ).toBe('m7.errors.invalid_input');
    // Quand le régime juridique est évalué et la conclusion adéquate
    await t.svc.efvp.patch(po, e.id, {
      legalRegimeAssessment: 'Régime indien évalué ; clauses contractuelles de protection exigées.',
    });
    // Alors le responsable l'approuve par signature, la revue est planifiée à 24 mois
    expect(
      await reasonOf(
        t.svc.efvp.approve(t.as(['admin_system']), e.id, {
          esign: await t.esign(po, { snapshot: { efvp: e.id } }),
        }),
      ),
    ).toBe('m7.errors.forbidden');
    const ok = await t.svc.efvp.approve(po, e.id, {
      esign: await t.esign(po, { snapshot: { efvp: e.id } }),
    });
    expect(ok).toMatchObject({ status: 'approved', nextReviewAt: '2028-12-07' });
    expect(ok.responsableConsultedAt).not.toBeNull();
    expect(t.core.events.published('privacy.efvp.approved')).toHaveLength(1);
    const [rev] = await t.biz.deadlines.listForEntity({
      module: 'm7',
      type: 'efvp',
      id: e.id as UUID,
    });
    expect(rev?.rule).toBe('M7_EFVP_REVIEW');
    // Et le flux vers l'Inde lié à une entente signée est actif
    const agreement = await signedVersion(t, 'SYNTH entente SDEA');
    const flow = await t.svc.efvp.transfers.create(po, {
      destination: 'Inde',
      purpose: 'Échange de données de PV (SDEA)',
      efvpId: e.id,
      agreementDocVersionId: agreement,
      activeFrom: '2026-12-07',
    });
    expect((await t.store.get<{ status: string }>('m7CrossBorderTransfer', flow.id))?.status).toBe(
      'active',
    );
  });

  it('@REQ-M7-037 @REQ-M7-039 @REQ-M7-038 @REQ-M7-034 Scénario: Incident de confidentialité à risque sérieux', async () => {
    const t = createM7TestBed();
    const po = t.as(['privacy_officer']);
    // Étant donné un incident signalé : un courriel contenant des initiales de patient envoyé au mauvais destinataire
    const id = await incident(t);
    const ref = { module: 'm7' as const, type: 'm7_privacy_incident', id: id as UUID };
    expect((await t.biz.deadlines.listForEntity(ref))[0]).toMatchObject({
      rule: 'M7_PRIVACY_INCIDENT_ASSESS',
      status: 'open',
    });
    await t.svc.incidents.act(po, id, 'assess', {
      measures: 'Rappel du courriel ; demande de destruction au destinataire.',
    });
    // Quand privacy_officer conclut à un risque de préjudice sérieux
    const qaOnly = t.as(['pv_head']);
    expect(
      await reasonOf(
        t.svc.incidents.act(qaOnly, id, 'assess', { riskAssessment: 'x', seriousHarmRisk: true }),
      ),
    ).toBe('m7.errors.forbidden');
    const a = await t.svc.incidents.act(po, id, 'assess', {
      riskAssessment:
        'Sensibilité élevée (santé) ; conséquences : atteinte à la vie privée ; probabilité : moyenne.',
      seriousHarmRisk: true,
      esign: await t.esign(po, { snapshot: { incident: id } }),
    });
    expect(a.status).toBe('assessed_serious');
    expect(t.core.events.published('privacy.incident.serious_harm_assessed')).toHaveLength(1);
    // Alors les gabarits d'avis à la CAI et aux personnes sont générés
    const drafts = await t.svc.incidents.noticeDrafts(po, id);
    expect(drafts.cai.elements).toHaveLength(11);
    expect(drafts.persons.elements).toHaveLength(6);
    expect(drafts.cai.toComplete).toContain('organization');
    expect(drafts.cai.elements.find((x) => x.key === 'circumstances')?.value).toContain(
      'mauvais destinataire',
    );
    const cai = await signedVersion(t, 'SYNTH avis CAI');
    const persons = await signedVersion(t, 'SYNTH avis personnes');
    expect(
      await reasonOf(
        t.svc.incidents.act(po, id, 'notify', {
          notices: [{ recipient: 'cai', documentVersionId: cai }],
        }),
      ),
    ).toBe('m7.errors.notices_required');
    const n = await t.svc.incidents.act(po, id, 'notify', {
      notices: [
        { recipient: 'cai', documentVersionId: cai, viaSubmission: true },
        { recipient: 'person', documentVersionId: persons },
      ],
    });
    expect(n.status).toBe('notified');
    // Et le registre contient les 8 éléments requis
    const reg = await t.svc.incidents.register(po, id);
    expect(reg.present).toHaveLength(8);
    expect(reg.missing).toEqual([]);
    // Et retentionUntil est au moins 5 ans après awareAt
    expect(n.retentionUntil >= '2031-12-07').toBe(true);
    const deadlines = await t.biz.deadlines.listForEntity(ref);
    expect(deadlines.map((d) => `${d.rule}:${d.status}`).sort()).toEqual([
      'M7_PRIVACY_INCIDENT_ASSESS:met',
      'M7_PRIVACY_NOTICE:met',
    ]);
  });

  it('@REQ-M7-039 @REQ-M7-037 Scénario: Le registre exporté est complet et les textes restent masqués dans les vues', async () => {
    const t = createM7TestBed();
    const po = t.as(['privacy_officer']);
    // Étant donné un incident à faible risque, évalué et clos
    const id = await incident(t, 3);
    await t.svc.incidents.act(po, id, 'assess', { measures: 'Courriel rappelé.' });
    await t.svc.incidents.act(po, id, 'assess', {
      riskAssessment: 'Faible : destinataire interne de confiance.',
      seriousHarmRisk: false,
      esign: await t.esign(po, { snapshot: { incident: id } }),
    });
    const closed = await t.svc.incidents.act(po, id, 'close', {});
    expect(closed.status).toBe('closed');
    // Quand le responsable exporte le registre
    const out = await t.svc.incidents.exportRegister(po);
    // Alors l'export CSV contient l'incident en clair et l'export est audité
    expect(out.content).toContain('Courriel envoyé au mauvais destinataire externe');
    expect(out.content.split('\n')[0]).toContain('retentionUntil');
    expect(t.core.audit.all().some((e) => e.action === 'export')).toBe(true);
    await expect(t.svc.incidents.exportRegister(t.as(['qa']))).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    // Et la vue de l'incident masque les textes libres
    const v = await t.svc.incidents.get(po, id);
    expect(v.infoDescription).toEqual({ masked: true });
    expect(JSON.stringify(v)).not.toContain('mauvais destinataire');
  });
});
