// Tests d'acceptation M1 — récit du cas (lot M1-24). Titres identiques à `recit.feature`.
// Données 100 % synthétiques (canaris « SYNTHCANARY », jeu SYNTHETIC — NOT MedDRA).
import { describe, expect, it } from 'vitest';
import { NarrativeService, meddraNamer } from '../../../src/m1-icsr/narrative/narrative.service.js';
import { NARRATIVE_TEMPLATE_VERSION } from '../../../src/m1-icsr/narrative/template.js';
import { PII_CANARY, containsCanary } from '../../../src/m1-icsr/test-support/canary.js';
import { caseWithSections } from '../../../src/m1-icsr/test-support/cases.js';
import { createMeddraTestBed, meddraSections } from '../../../src/m1-icsr/test-support/meddra.js';

async function draftCase() {
  const t = createMeddraTestBed('2026-09-10T15:00:00Z');
  await t.loadSynthetic('29.1');
  const narrative = new NarrativeService(t.platform, t.cases, t.codec, meddraNamer(t.meddraStore));
  const st = await caseWithSections(t, meddraSections('29.1'), {
    receivedAt: '2026-09-10T13:00:00Z' as never,
  });
  return { t, narrative, caseId: st.case.id };
}

describe('Fonctionnalité: Récit du cas', () => {
  it('@REQ-M1-037 Scénario: Brouillon du récit en anglais (H.1) et en français (H.5.r) depuis le gabarit', async () => {
    // Étant donné une version brouillon d'un cas grave canadien codé dans la version fictive "29.1"
    const { t, narrative, caseId } = await draftCase();
    // Quand le spécialiste PV demande le brouillon du récit
    const ctx = t.as('pv_specialist');
    const d = await narrative.draft(ctx, caseId, 1);
    // Alors H.1 est rédigé en anglais et H.5.r en français selon le gabarit "m1-narrative@1.0.0"
    expect(d.templateVersion).toBe(NARRATIVE_TEMPLATE_VERSION);
    expect(d.narrativeEn).toContain('Event 1: SYNTH Feeling drowsy (MedDRA 29.1, LLT 19999102)');
    expect(d.narrativeFr).toContain(
      'Effet 1 : Synth sensation de somnolence (MedDRA 29.1, LLT 19999102)',
    );
    // Et le brouillon ne contient aucune donnée personnelle du déclarant ni du patient
    expect(d.piiFindings).toEqual({ en: [], fr: [] });
    expect(containsCanary(d)).toBe(false);
    expect(d.narrativeEn).not.toMatch(/SY-AB|1972/);
    // Et le récit relu est enregistré dans la version, avec audit
    await narrative.save(ctx, caseId, 1, {
      narrativeEn: d.narrativeEn,
      narrativeFr: d.narrativeFr,
      source: 'template_draft',
    });
    const st = await t.cases.state(caseId, 1);
    expect(st.sections.narrative?.narrativeFr).toBe(d.narrativeFr);
    expect(
      t.core.audit
        .all()
        .some(
          (e) =>
            e.action === 'update' &&
            e.reason === `narrative:template_draft:${NARRATIVE_TEMPLATE_VERSION}`,
        ),
    ).toBe(true);
  });

  it('@REQ-M1-037 @REQ-M1-032 Scénario: Récit contenant le nom du déclarant', async () => {
    // Étant donné une version brouillon dont le déclarant est connu
    const { t, narrative, caseId } = await draftCase();
    // Quand le spécialiste PV enregistre un récit qui cite le nom du déclarant
    const err = await narrative
      .save(t.as('pv_specialist'), caseId, 1, {
        narrativeEn: `The case was reported by Dr ${PII_CANARY} Prénom.`,
      })
      .catch((e: unknown) => e);
    // Alors le système refuse le récit en indiquant la nature et la position de la donnée
    expect(err).toMatchObject({
      i18nKey: 'm1.errors.narrative_pii_detected',
      details: {
        findings: [expect.stringMatching(/^H\.1:known_identifier@\d+-\d+$/), expect.any(String)],
      },
    });
    // Et la valeur refusée n'apparaît ni dans l'erreur ni dans l'audit
    expect(containsCanary(err)).toBe(false);
    expect(containsCanary(t.core.audit.all())).toBe(false);
  });
});
