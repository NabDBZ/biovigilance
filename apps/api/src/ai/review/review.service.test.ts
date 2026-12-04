// IA-01 L7 : relecture, QA et barrière avant la revue — statut par section en ajout seulement,
// permissions, séparation des tâches, liste de contrôle au registre (contrôles automatiques),
// ouverture des citations, régénération qui ramène au brouillon, bibliographie réappliquée,
// mention au manifeste, audit. Pipeline L4 réel avec FakeProvider, injection L5 réelle.
// Données 100 % synthétiques (produit fictif « Velquorastat »).
import { isBiovigilError, type JsonValue } from '@biovigil/contracts';
import * as ai from '@biovigil/contracts/ai';
import { listCitations } from '@biovigil/documents/editor/ai-draft';
import { describe, expect, it } from 'vitest';
import { sectionBody, type TiptapNode } from './section-content.js';
import {
  QA_PERSON,
  REVIEWER,
  REVIEWER_WITH_QA,
  acceptAllSuggestions,
  draft,
  person,
  rejectAllSuggestions,
  reviewBench,
} from './test-support/memory.js';

const code = (e: unknown) => (isBiovigilError(e) ? `${e.code}:${e.i18nKey}` : String(e));
const S = 'asr.6.5';

type Bench = ReturnType<typeof reviewBench>;

/** Accepte les suggestions et ouvre toutes les citations d'une section (relecteur). */
async function readSection(b: Bench, sectionId: string, ctx = REVIEWER) {
  b.documents.doc = acceptAllSuggestions(b.documents.doc, sectionId);
  const body = sectionBody(b.documents.doc as TiptapNode, sectionId) ?? [];
  for (const c of listCitations({ type: 'doc', content: body as never })) {
    await b.review.logCitationOpened(ctx, b.report.report.id, {
      passageId: c.attrs.passageId,
      sourceDocumentId: c.attrs.sourceDocumentId,
      sourceType: c.attrs.sourceType,
      sha256: c.attrs.sha256,
      sectionId,
    });
  }
}

const ALL_ITEMS = ai.AI_QA_DEFAULT_CHECKLIST.map((i) => i.code);

async function toQaDone(b: Bench, sectionId: string) {
  await readSection(b, sectionId);
  await b.review.setStatus(REVIEWER, b.report.report.id, sectionId, { status: 'reviewed' });
  return b.review.setStatus(QA_PERSON, b.report.report.id, sectionId, {
    status: 'qa_done',
    confirmedItems: ALL_ITEMS,
  });
}

describe('IA-01 L7 : relecture et QA', () => {
  it('sans exécution : aucune section, barrière levée, aucune mention', async () => {
    const b = reviewBench();
    const v = await b.review.view(REVIEWER, b.report.report.id);
    expect(v).toMatchObject({ aiAssisted: false, sections: [], disclosure: null, latestRun: null });
    expect(v.gate).toEqual({ ready: true, blockers: [] });
    expect(await b.review.signatureDisclosure(b.report.report.id)).toBeNull();
  });

  it('après le brouillon : sections « Brouillon IA », suggestions et citations comptées, barrière fermée', async () => {
    const b = reviewBench();
    await draft(b);
    const v = await b.review.view(REVIEWER, b.report.report.id);
    expect(v.aiAssisted).toBe(true);
    expect(v.latestRun).toMatchObject({ state: 'completed', done: ['asr.1', 'asr.6.5'] });
    const s = v.sections.find((x) => x.sectionId === S)!;
    expect(s.status).toBe('ai_draft');
    expect(s.unresolvedSuggestions).toBeGreaterThan(0);
    expect(s.citations.total).toBeGreaterThan(0);
    expect(s.citations.opened).toBe(0);
    expect(v.gate.ready).toBe(false);
    expect(v.gate.blockers.map((x) => x.code)).toEqual(
      expect.arrayContaining(['section_not_qa_done', 'unresolved_suggestions']),
    );
  });

  it('REQ-IA-008 REQ-IA-002 « Relue » refusée tant qu’une suggestion de la section n’est pas traitée ; permission review exigée', async () => {
    const b = reviewBench();
    await draft(b);
    const id = b.report.report.id;
    const err = await b.review.setStatus(REVIEWER, id, S, { status: 'reviewed' }).catch((e) => e);
    expect(code(err)).toBe('VALIDATION:m2.errors.ai_review_unresolved_suggestions');
    const noPerm = await b.review
      .setStatus(person(7, [ai.AI_DRAFT_READ_PERMISSION]), id, S, { status: 'in_review' })
      .catch((e) => e);
    expect(isBiovigilError(noPerm) && noPerm.code).toBe('FORBIDDEN');
    expect(b.store.rows).toHaveLength(0);
  });

  it('REQ-IA-010 la QA est faite par le rôle qa seul (m2.ai_draft.qa et lecture, sans m2.ai_draft.review) ; la route n’exige que la lecture', async () => {
    const b = reviewBench();
    await draft(b);
    const id = b.report.report.id;
    const qaOnly = person(9, [ai.AI_QA_PERMISSION, ai.AI_DRAFT_READ_PERMISSION], ['qa']);
    await readSection(b, S);
    await b.review.setStatus(REVIEWER, id, S, { status: 'reviewed' });
    // Le rôle qa ne peut pas faire la relecture (transition réservée à m2.ai_draft.review)…
    await expect(
      b.review.setStatus(qaOnly, id, 'asr.1', { status: 'in_review' }),
    ).rejects.toSatisfy((e: unknown) => code(e).startsWith('FORBIDDEN'));
    // … mais fait la QA.
    const done = await b.review.setStatus(qaOnly, id, S, {
      status: 'qa_done',
      confirmedItems: ALL_ITEMS,
    });
    expect(done.sections.find((x) => x.sectionId === S)?.qaBy).toBe(qaOnly.actor.id);
    const route = ai.AI_REVIEW_ROUTES.find((r) => r.operationId === 'aiSetReviewSectionStatus');
    expect(route?.access).toBe(ai.AI_REVIEW_READ_PERMISSION);
  });

  it('REQ-IA-009 REQ-IA-015 parcours : En relecture → Relue → QA faite ; un événement audité par changement (ajout seulement)', async () => {
    const b = reviewBench();
    await draft(b);
    const id = b.report.report.id;
    await b.review.setStatus(REVIEWER, id, S, { status: 'in_review' });
    await readSection(b, S);
    const reviewed = await b.review.setStatus(REVIEWER, id, S, { status: 'reviewed' });
    const sec = reviewed.sections.find((x) => x.sectionId === S)!;
    expect(sec.status).toBe('reviewed');
    expect(sec.reviewedBy).toBe(REVIEWER.actor.id);
    expect(sec.citations.opened).toBe(sec.citations.total);
    const done = await b.review.setStatus(QA_PERSON, id, S, {
      status: 'qa_done',
      confirmedItems: ALL_ITEMS,
    });
    const q = done.sections.find((x) => x.sectionId === S)!;
    expect(q.status).toBe('qa_done');
    expect(q.qaBy).toBe(QA_PERSON.actor.id);
    expect(q.history.map((h) => h.status)).toEqual(['in_review', 'reviewed', 'qa_done']);
    expect(b.store.rows.map((r) => r.status)).toEqual(['in_review', 'reviewed', 'qa_done']);
    expect(b.store.rows.every((r) => r.sectionSha256 && r.documentVersionId)).toBe(true);
    const audits = b.audits.filter(
      (a) => a.metadata?.['event'] === 'ai_review.section_status_changed',
    );
    expect(audits).toHaveLength(3);
    expect(audits[2]).toMatchObject({
      action: 'status_change',
      entity: { module: 'm2', type: ai.AI_REVIEW_EVENT_ENTITY_TYPE },
      before: { status: 'reviewed' },
      after: { status: 'qa_done', sectionId: S },
      actorId: QA_PERSON.actor.id,
    });
    expect(audits[2]?.metadata?.['reviewedBy']).toBe(REVIEWER.actor.id);
    // Ouvertures de citations journalisées et auditées.
    expect(b.store.openRows.length).toBeGreaterThan(0);
    expect(b.audits.some((a) => a.metadata?.['event'] === 'ai_review.citation_opened')).toBe(true);
  });

  it('REQ-IA-010 séparation des tâches : la personne qui a marqué « Relue » ne peut pas marquer « QA faite »', async () => {
    const b = reviewBench();
    await draft(b);
    const id = b.report.report.id;
    await readSection(b, S, REVIEWER_WITH_QA);
    await b.review.setStatus(REVIEWER_WITH_QA, id, S, { status: 'reviewed' });
    const err = await b.review
      .setStatus(REVIEWER_WITH_QA, id, S, { status: 'qa_done', confirmedItems: ALL_ITEMS })
      .catch((e) => e);
    expect(code(err)).toBe('FORBIDDEN:m2.errors.ai_segregation_of_duties');
    // Sans la permission de QA : refus d'accès.
    const noQa = await b.review
      .setStatus(REVIEWER, id, S, { status: 'qa_done', confirmedItems: ALL_ITEMS })
      .catch((e) => e);
    expect(isBiovigilError(noQa) && noQa.code).toBe('FORBIDDEN');
    // QA directement depuis « Brouillon IA » : transition refusée.
    const fresh = reviewBench();
    await draft(fresh);
    const skip = await fresh.review
      .setStatus(QA_PERSON, fresh.report.report.id, S, { status: 'qa_done', confirmedItems: [] })
      .catch((e) => e);
    expect(code(skip)).toBe('INVALID_STATE:m2.errors.ai_review_transition_not_allowed');
  });

  it('REQ-IA-009 liste de contrôle : items à confirmer, citations non ouvertes et « [À JUSTIFIER] » refusés', async () => {
    const b = reviewBench();
    await draft(b);
    const id = b.report.report.id;
    // Suggestions acceptées, mais aucune citation ouverte par le relecteur.
    b.documents.doc = acceptAllSuggestions(b.documents.doc);
    await b.review.setStatus(REVIEWER, id, S, { status: 'reviewed' });
    const view = await b.review.view(QA_PERSON, id);
    const items = view.sections.find((x) => x.sectionId === S)!.checklist;
    expect(items.map((i) => [i.code, i.state])).toEqual([
      ['figures_match_snapshot', 'passed'],
      ['citations_opened', 'failed'],
      ['no_to_justify', 'passed'],
      ['monograph_consistency', 'manual'],
      ['language_terminology', 'manual'],
    ]);
    const err = await b.review
      .setStatus(QA_PERSON, id, S, { status: 'qa_done', confirmedItems: ['no_to_justify'] })
      .catch((e) => e);
    expect(code(err)).toBe('VALIDATION:m2.errors.ai_review_checklist_incomplete');
    expect(isBiovigilError(err) && err.details).toMatchObject({
      failed: ['citations_opened'],
      unconfirmed: expect.arrayContaining(['monograph_consistency', 'language_terminology']),
    });
  });

  it('REQ-IA-006 REQ-IA-009 contrôles automatiques : chiffre absent de l’instantané et « [À JUSTIFIER] » détectés', async () => {
    const b = reviewBench();
    await draft(b);
    const id = b.report.report.id;
    await readSection(b, S);
    // Le relecteur ajoute (hors suggestion) une phrase avec un chiffre inventé et un marqueur.
    const doc = b.documents.doc as TiptapNode;
    const heading = (doc.content ?? []).findIndex((n) => n.attrs?.['sectionId'] === S);
    doc.content!.splice(heading + 1, 0, {
      type: 'paragraph',
      content: [{ type: 'text', text: 'Il y a eu 4321 cas pédiatriques. [À JUSTIFIER]' }],
    });
    const items = (await b.review.view(REVIEWER, id)).sections.find(
      (x) => x.sectionId === S,
    )!.checklist;
    expect(items.find((i) => i.code === 'figures_match_snapshot')).toMatchObject({
      state: 'failed',
      details: ['4321'],
    });
    expect(items.find((i) => i.code === 'no_to_justify')).toMatchObject({ state: 'failed' });
  });

  it('REQ-IA-009 REQ-IA-011 section modifiée après « Relue » : QA refusée ; après QA : barrière « modifiée depuis la QA »', async () => {
    const b = reviewBench();
    await draft(b);
    const id = b.report.report.id;
    await readSection(b, S);
    await b.review.setStatus(REVIEWER, id, S, { status: 'reviewed' });
    const doc = b.documents.doc as TiptapNode;
    const at = (doc.content ?? []).findIndex((n) => n.attrs?.['sectionId'] === S);
    const extra = { type: 'paragraph', content: [{ type: 'text', text: 'Ajout tardif.' }] };
    doc.content!.splice(at + 1, 0, extra);
    const err = await b.review
      .setStatus(QA_PERSON, id, S, { status: 'qa_done', confirmedItems: ALL_ITEMS })
      .catch((e) => e);
    expect(code(err)).toBe('VALIDATION:m2.errors.ai_review_changed_since_review');
    doc.content!.splice(at + 1, 1);
    await b.review.setStatus(QA_PERSON, id, S, { status: 'qa_done', confirmedItems: ALL_ITEMS });
    doc.content!.splice(at + 1, 0, extra);
    const g = await b.review.gate(REVIEWER, id);
    expect(g.blockers).toContainEqual({ code: 'section_changed_since_qa', sectionId: S });
  });

  it('REQ-IA-018 régénération : la section revient à « Brouillon IA » (nouvelle génération à relire)', async () => {
    const b = reviewBench();
    await draft(b);
    const id = b.report.report.id;
    await toQaDone(b, S);
    await b.drafting.regenerate(REVIEWER, id, S, { instruction: 'Plus court.' });
    const s = (await b.review.view(REVIEWER, id)).sections.find((x) => x.sectionId === S)!;
    expect(s.status).toBe('ai_draft');
    expect(s.history).toEqual([]);
  });

  it('REQ-IA-011 barrière : levée quand tout est QA faite, sans suggestion, bibliographie réappliquée', async () => {
    const b = reviewBench();
    await draft(b);
    const id = b.report.report.id;
    // Suggestions acceptées : numérotation et annexe 7 déjà cohérentes.
    await toQaDone(b, 'asr.1');
    await toQaDone(b, S);
    expect(await b.review.gate(REVIEWER, id)).toEqual({ ready: true, blockers: [] });
    await expect(b.review.assertReadyForReview(REVIEWER, id)).resolves.toBeUndefined();
  });

  it('barrière : suggestion d’article refusée → annexe 7 à réappliquer, sans invalider la QA', async () => {
    const b = reviewBench();
    await draft(b);
    const id = b.report.report.id;
    await toQaDone(b, 'asr.1');
    // Le relecteur refuse les suggestions de la section 6.5 : l'article cité disparaît du texte,
    // mais l'annexe 7 (écrite à l'injection) le liste encore.
    b.documents.doc = rejectAllSuggestions(b.documents.doc, S);
    await b.review.setStatus(REVIEWER, id, S, { status: 'reviewed' });
    await b.review.setStatus(QA_PERSON, id, S, { status: 'qa_done', confirmedItems: ALL_ITEMS });
    const before = await b.review.gate(REVIEWER, id);
    expect(before.blockers).toEqual([{ code: 'bibliography_stale' }]);
    const writes = b.documents.writes;
    const after = await b.review.reapplyBibliography(REVIEWER, id);
    expect(b.documents.writes).toBe(writes + 1);
    expect(after.gate).toEqual({ ready: true, blockers: [] });
    // Renumérotation sans effet sur les empreintes (appels neutralisés) : la QA reste valable.
    expect(after.sections.every((s) => !s.changedSinceQa)).toBe(true);
    expect(b.audits.some((a) => a.metadata?.['event'] === 'ai_review.bibliography_reapplied')).toBe(
      true,
    );
  });

  it('REQ-IA-011 barrière : annexe 7 non à jour → bibliography_stale ; exécution en cours → draft_in_progress', async () => {
    const b = reviewBench();
    await draft(b);
    const id = b.report.report.id;
    await toQaDone(b, 'asr.1');
    await toQaDone(b, S);
    await b.review.reapplyBibliography(REVIEWER, id);
    // Annexe 7 effacée à la main.
    const doc = b.documents.doc as TiptapNode;
    const app7 = (doc.content ?? []).findIndex((n) => n.attrs?.['sectionId'] === 'asr.appendix.7');
    doc.content!.splice(app7 + 1, 0, {
      type: 'paragraph',
      content: [{ type: 'text', text: 'Référence ajoutée à la main' }],
    });
    const g = await b.review.gate(REVIEWER, id);
    expect(g.blockers).toContainEqual({ code: 'bibliography_stale' });
    const err = await b.review.assertReadyForReview(REVIEWER, id).catch((e) => e);
    expect(code(err)).toBe('VALIDATION:m2.errors.ai_review_gate_blocked');
    expect(isBiovigilError(err) && err.details?.['blockers']).toEqual(['bibliography_stale']);
    await b.drafting.request(REVIEWER, id, { sections: ['asr.9'] });
    expect((await b.review.gate(REVIEWER, id)).blockers.map((x) => x.code)).toContain(
      'draft_in_progress',
    );
  });

  it('REQ-IA-012 mention au manifeste : modèle et consignes, dans la langue du rapport', async () => {
    const fr = reviewBench({ language: 'fr' });
    await draft(fr);
    const text = await fr.review.signatureDisclosure(fr.report.report.id);
    expect(text).toMatch(/^Rédaction assistée par IA : oui, modèle .+, consignes asr-hc-v\d/);
    const v = await fr.review.view(REVIEWER, fr.report.report.id);
    expect(v.disclosure).toMatchObject({ language: 'fr', text });
    expect(v.disclosure?.promptVersions.length).toBe(1);
    const en = reviewBench({ language: 'en' });
    await draft(en);
    expect(await en.review.signatureDisclosure(en.report.report.id)).toMatch(
      /^AI-assisted drafting: yes, model .+, instructions /,
    );
  });

  it('REQ-IA-005 sources à confirmer : liste des sources candidates ; refusée si le flag est désactivé', async () => {
    const b = reviewBench();
    const p = await b.review.previewSources(REVIEWER, b.report.report.id);
    expect(p.items.length).toBeGreaterThan(0);
    expect(p.items.map((i) => i.type)).toEqual(
      expect.arrayContaining(['monograph', 'pubmed_abstract', 'hc_public_notice']),
    );
    b.state.enabled = false;
    const err = await b.review.previewSources(REVIEWER, b.report.report.id).catch((e) => e);
    expect(code(err)).toBe('INVALID_STATE:m2.errors.ai_disabled');
    // La relecture d'un brouillon existant reste lisible (enabled: false).
    expect((await b.review.view(REVIEWER, b.report.report.id)).enabled).toBe(false);
  });

  it('REQ-IA-009 liste de contrôle lue au registre (item ajouté par la configuration) ; valeur prudente si invalide', async () => {
    const b = reviewBench();
    await draft(b);
    b.state.settings[ai.AI_QA_CHECKLIST_SETTING] = [
      { code: 'no_to_justify', auto: 'to_justify' },
      {
        code: 'conclusion_present',
        label: { fr: 'Conclusion présente', en: 'Conclusion present' },
      },
    ] as unknown as JsonValue;
    const s = (await b.review.view(REVIEWER, b.report.report.id)).sections[0]!;
    expect(s.checklist.map((i) => i.code)).toEqual(['no_to_justify', 'conclusion_present']);
    expect(s.checklist[1]?.label).toEqual({ fr: 'Conclusion présente', en: 'Conclusion present' });
    b.state.settings[ai.AI_QA_CHECKLIST_SETTING] = 'n’importe quoi';
    const d = (await b.review.view(REVIEWER, b.report.report.id)).sections[0]!;
    expect(d.checklist).toHaveLength(ai.AI_QA_DEFAULT_CHECKLIST.length);
  });

  it('ouverture de citation : corps strict (champ inconnu refusé), permission review', async () => {
    const b = reviewBench();
    const id = b.report.report.id;
    const bad = await b.review
      .logCitationOpened(REVIEWER, id, { passageId: null, sourceDocumentId: null })
      .catch((e) => e);
    expect(code(bad)).toBe('VALIDATION:m2.errors.ai_invalid_input');
    const denied = await b.review
      .logCitationOpened(person(8, [ai.AI_DRAFT_READ_PERMISSION]), id, {
        passageId: null,
        sourceDocumentId: null,
        sourceType: 'snapshot_aggregate',
        sha256: 'e'.repeat(64),
      })
      .catch((e) => e);
    expect(isBiovigilError(denied) && denied.code).toBe('FORBIDDEN');
  });
});
