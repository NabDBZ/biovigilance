// Flux du RSA (M2-08) : revue et signatures PSQ, séparation des tâches, révision commentée,
// version verrouillée, échéance de 70 j satisfaite, annulation motivée, HTTP. Données synthétiques.
import { isBiovigilError, type UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { draftingReport, finalizeReport, signReport } from '../../test-support/flow.js';
import { startM2TestApp } from '../../test-support/http.js';
import { createM2TestBed } from '../../test-support/setup.js';

const code = (e: unknown) => (isBiovigilError(e) ? `${e.code}:${e.i18nKey}` : String(e));

describe('M2-08 flux du RSA', () => {
  it('compile, rédige, conclut, signe (authored, reviewed, approved) : version finale verrouillée', async () => {
    const t = createM2TestBed();
    const id = await draftingReport(t);
    const final = await finalizeReport(t, id);
    expect(final.status).toBe('final');
    const r = await t.store.get('report', id);
    const doc = await t.biz.documents.get(t.as('pv_head'), r!.documentId as UUID);
    expect(doc.currentVersion.status).toBe('signed');
    expect(r!.finalVersionId).toBe(doc.currentVersion.id);
    const detail = await t.reports.get(t.as('qa'), id);
    expect(detail.deadlines.find((d) => d.rule === 'M2_HC_ASR_FINALIZE_70D')?.status).toBe('met');
    expect(t.core.events.published('safety.report.finalized')).toHaveLength(1);
  });

  it('refuse la revue sans conclusion sur le changement important', async () => {
    const t = createM2TestBed();
    const id = await draftingReport(t);
    const err = await t.reports
      .signChallenge(t.as('pv_specialist'), id, 'authored')
      .catch((e: unknown) => e);
    expect(code(err)).toBe('VALIDATION:m2.errors.sig_change_conclusion_required');
  });

  it('REQ-M2-020 : signataire non PSQ refusé ; séparation des tâches bloquante', async () => {
    const t = createM2TestBed();
    const id = await draftingReport(t);
    const both = t.as('pv_specialist', 'pv_head');
    await t.reports.concludeSignificantChange(both, id, {
      conclusion: 'none',
      rationale: 'SYNTH : aucun enjeu émergent.',
    });
    // Le même utilisateur rédige…
    await signReport(t, both, id, 'authored');
    // … un non-PSQ ne peut pas réviser …
    const notQhp = await signReport(t, t.as('pv_specialist'), id, 'reviewed').catch(
      (e: unknown) => e,
    );
    expect(isBiovigilError(notQhp) && notQhp.code).toBe('FORBIDDEN');
    await signReport(t, t.as('medical_reviewer'), id, 'reviewed');
    // … et l'auteur ne peut pas approuver.
    const sod = await signReport(t, both, id, 'approved').catch((e: unknown) => e);
    expect(isBiovigilError(sod) && sod.code).toBe('FORBIDDEN');
    expect((await t.store.get('report', id))?.status).toBe('in_review');
  });

  it('révision demandée : commentaire obligatoire, retour en rédaction', async () => {
    const t = createM2TestBed();
    const id = await draftingReport(t);
    await t.reports.concludeSignificantChange(t.as('pv_specialist'), id, {
      conclusion: 'none',
      rationale: 'SYNTH',
    });
    await signReport(t, t.as('pv_specialist'), id, 'authored');
    const noComment = await t.reports
      .transition(t.as('medical_reviewer'), id, { to: 'drafting' })
      .catch((e: unknown) => e);
    expect(isBiovigilError(noComment) && noComment.code).toBe('REASON_REQUIRED');
    const back = await t.reports.transition(t.as('medical_reviewer'), id, {
      to: 'drafting',
      reason: 'SYNTH : préciser la section 16.',
    });
    expect(back.status).toBe('drafting');
  });

  it('annulation motivée par le pv_head ; transition non permise refusée', async () => {
    const t = createM2TestBed('2027-01-15T15:00:00Z');
    const id = await draftingReport(t);
    const bad = await t.reports
      .transition(t.as('pv_head'), id, { to: 'cancelled', reason: 'SYNTH' })
      .catch((e: unknown) => e);
    expect(code(bad)).toBe('INVALID_STATE:m2.errors.transition_not_allowed');
    const [other] = (await t.store.find('report', { status: 'scheduled' })) ?? [];
    if (other) {
      const c = await t.reports.transition(t.as('pv_head'), other.id as UUID, {
        to: 'cancelled',
        reason: 'SYNTH : DIN annulé, dernier lot expiré.',
      });
      expect(c.status).toBe('cancelled');
    }
  });

  it('HTTP : liste, détail avec échéances, soumission sans demande refusée (409)', async () => {
    const t = createM2TestBed();
    const id = await draftingReport(t);
    await finalizeReport(t, id);
    const app = await startM2TestApp(t);
    try {
      const list = await app.call('GET', '/api/v1/m2/reports?status=final', { roles: ['qa'] });
      expect((list.body['items'] as unknown[]).length).toBe(1);
      const detail = await app.call('GET', `/api/v1/m2/reports/${id}`, {
        roles: ['read_only_auditor'],
      });
      expect(detail.status).toBe(200);
      const submit = await app.call(
        'POST',
        `/api/v1/m2/reports/${id}/submit`,
        { roles: ['regulatory_affairs'] },
        { channel: 'CESG_USP' },
      );
      expect(submit.status).toBe(409);
      expect(
        submit.body['messageKey'] ?? submit.body['i18nKey'] ?? JSON.stringify(submit.body),
      ).toContain('asrRequiresRequest');
    } finally {
      await app.close();
    }
  });
});
