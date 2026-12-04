// Tests d'acceptation de la rédaction assistée du RSA (IA-01 §13, lot L8). Titres identiques à
// `redaction-assistee.feature`. Pipeline L4 réel avec FakeProvider (aucun appel réel), injection L5
// réelle, relecture L7 réelle ; plateforme en mémoire. Données 100 % synthétiques.
import { isBiovigilError } from '@biovigil/contracts';
import * as ai from '@biovigil/contracts/ai';
import { listCitations } from '@biovigil/documents/editor/ai-draft';
import { describe, expect, it, vi } from 'vitest';
import { IDS } from '../../../src/ai/drafting/test-support/memory.js';
import { sectionBody, type TiptapNode } from '../../../src/ai/review/section-content.js';
import {
  QA_PERSON,
  REVIEWER,
  acceptAllSuggestions,
  draft,
  person,
  reviewBench,
} from '../../../src/ai/review/test-support/memory.js';

type Bench = ReturnType<typeof reviewBench>;
const SECTIONS: ai.AsrHcAiSectionId[] = ['asr.1', 'asr.6.5'];
const ALL_ITEMS = ai.AI_QA_DEFAULT_CHECKLIST.map((i) => i.code);
const code = (e: unknown) => (isBiovigilError(e) ? `${e.code}:${e.i18nKey}` : String(e));

/** Relecteur : accepte les suggestions de la section et ouvre chacune de ses citations. */
async function read(b: Bench, sectionId: string) {
  b.documents.doc = acceptAllSuggestions(b.documents.doc, sectionId);
  const body = sectionBody(b.documents.doc as TiptapNode, sectionId) ?? [];
  for (const c of listCitations({ type: 'doc', content: body as never })) {
    await b.review.logCitationOpened(REVIEWER, b.report.report.id, {
      passageId: c.attrs.passageId,
      sourceDocumentId: c.attrs.sourceDocumentId,
      sourceType: c.attrs.sourceType,
      sha256: c.attrs.sha256,
      sectionId,
    });
  }
}

describe('Fonctionnalité: Assistant de rédaction IA du RSA', () => {
  it("@REQ-IA-001 @REQ-IA-002 Scénario: L'assistant est désactivé par défaut et réservé aux personnes autorisées", async () => {
    // Étant donné un RSA "hc_asr" compilé et l'indicateur à sa valeur prudente
    const off = reviewBench({ enabled: false });
    const flag = ai.AI_FEATURE_FLAGS.find((d) => d.key === ai.AI_ASR_DRAFTING_FLAG);
    expect(flag?.prudentDefault).toBe(false);
    // Quand le spécialiste PV demande un brouillon
    const err = await off.drafting
      .request(REVIEWER, off.report.report.id, { sections: SECTIONS })
      .catch((e: unknown) => e);
    // Alors la demande est refusée et aucune exécution n'est créée
    expect(isBiovigilError(err)).toBe(true);
    expect(off.drafts.runs).toHaveLength(0);
    // Et une personne sans "m2.ai_draft.request" est refusée même avec l'indicateur actif
    const on = reviewBench();
    const denied = await on.drafting
      .request(person(9, [ai.AI_DRAFT_READ_PERMISSION]), on.report.report.id, {
        sections: SECTIONS,
      })
      .catch((e: unknown) => e);
    expect(isBiovigilError(denied) && denied.code).toBe('FORBIDDEN');
    expect(on.drafts.runs).toHaveLength(0);
  });

  it('@REQ-IA-003 @REQ-IA-004 @REQ-IA-005 @REQ-IA-015 Scénario: Seules les sources cochées, publiques et sans PII partent vers le modèle', async () => {
    // Étant donné l'indicateur actif et le fournisseur "fake"
    const b = reviewBench();
    const spy = vi.spyOn(b.provider, 'generate');
    // Quand le spécialiste PV décoche l'article pédiatrique et demande le brouillon
    await b.drafting.request(REVIEWER, b.report.report.id, {
      sections: SECTIONS,
      excludeSourceDocumentIds: [IDS.articlePeds],
    });
    await b.drafting.process({ ...REVIEWER, actor: { ...REVIEWER.actor, kind: 'service' } });
    expect(spy).toHaveBeenCalled();
    const sent = JSON.stringify(spy.mock.calls.map(([req]) => req.messages));
    // Alors aucun paquet envoyé ne contient l'article décoché ni le résumé de cas avec un âge
    expect(sent).not.toContain(IDS.articlePeds);
    expect(sent).not.toContain('synthetic pediatric subjects');
    expect(sent).not.toContain('45-year-old');
    // Et chaque élément envoyé est d'un type de la liste blanche
    for (const [req] of spy.mock.calls) {
      const m = /"type":"([a-z_]+)"/g;
      const types = [...(req.messages[0]?.content ?? '').matchAll(m)].map((x) => x[1]);
      for (const t of types) expect(ai.AI_INPUT_TYPES as readonly string[]).toContain(t);
    }
    // Et l'audit garde les identifiants et empreintes des passages, jamais leur texte
    const audits = JSON.stringify(b.audits);
    expect(audits).not.toContain('VELQUORASTAT is indicated');
    expect(audits).not.toContain('Pediatrics: the safety');
    expect(audits).toMatch(/[0-9a-f]{64}/);
  });

  it('@REQ-IA-006 @REQ-IA-007 @REQ-IA-008 Scénario: Le brouillon arrive en suggestions citées mot pour mot', async () => {
    const b = reviewBench();
    // Quand le brouillon est prêt
    await draft(b, SECTIONS);
    const doc = b.documents.doc as TiptapNode;
    // Alors chaque phrase de l'assistant est une suggestion « Assistant IA »
    const view = await b.review.view(REVIEWER, b.report.report.id);
    for (const s of view.sections) {
      expect(s.status).toBe('ai_draft');
      expect(s.unresolvedSuggestions).toBeGreaterThan(0);
    }
    // Et chaque citation reprend mot pour mot un passage enregistré, avec son empreinte
    const norm = (x: string) => x.replace(/\s+/g, ' ').trim();
    const citations = listCitations(doc as never);
    expect(citations.length).toBeGreaterThan(0);
    for (const c of citations) {
      const p = b.sources.all.find((x) => x.id === c.attrs.passageId);
      if (!p) continue; // agrégat de l'instantané (« nom: valeur »)
      expect(norm(p.text)).toContain(norm(c.attrs.quote));
      expect(c.attrs.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    // Aucun chiffre hors données : rien n'est rejeté pour un nombre, une date ou une dose.
    const numberRejects = b.drafts.rows.flatMap((r) =>
      r.rejected.filter((x) => x.reasons.some((m) => m.reason.startsWith('unsupported_'))),
    );
    expect(numberRejects).toEqual([]);
    // Et la section ne peut pas être marquée « Relue » tant qu'une suggestion reste à traiter
    const err = await b.review
      .setStatus(REVIEWER, b.report.report.id, 'asr.6.5', { status: 'reviewed' })
      .catch((e: unknown) => e);
    expect(code(err)).toBe('VALIDATION:m2.errors.ai_review_unresolved_suggestions');
  });

  it('@REQ-IA-009 @REQ-IA-010 @REQ-IA-011 @REQ-IA-012 Scénario: Relue puis QA faite par deux personnes différentes, barrière levée, mention IA', async () => {
    const b = reviewBench();
    const id = b.report.report.id;
    // Étant donné un brouillon prêt et la barrière fermée
    await draft(b, SECTIONS);
    expect((await b.review.gate(REVIEWER, id)).ready).toBe(false);
    // Quand le relecteur accepte les suggestions, ouvre chaque citation et marque « Relue »
    for (const s of SECTIONS) {
      await b.review.setStatus(REVIEWER, id, s, { status: 'in_review' });
      await read(b, s);
      await b.review.setStatus(REVIEWER, id, s, { status: 'reviewed' });
    }
    // Et le relecteur tente la QA de sa propre section → refus
    const self = await b.review
      .setStatus(REVIEWER, id, 'asr.1', { status: 'qa_done', confirmedItems: ALL_ITEMS })
      .catch((e: unknown) => e);
    expect(isBiovigilError(self) && self.code).toBe('FORBIDDEN');
    await expect(b.review.assertReadyForReview(REVIEWER, id)).rejects.toBeDefined();
    // Quand une autre personne confirme la liste de contrôle et marque « QA faite »
    for (const s of SECTIONS) {
      await b.review.setStatus(QA_PERSON, id, s, { status: 'qa_done', confirmedItems: ALL_ITEMS });
    }
    // Alors la barrière est levée et la mise en revue est permise
    expect(await b.review.gate(REVIEWER, id)).toEqual({ ready: true, blockers: [] });
    await expect(b.review.assertReadyForReview(REVIEWER, id)).resolves.toBeUndefined();
    const v = await b.review.view(REVIEWER, id);
    for (const s of v.sections) {
      expect(s.status).toBe('qa_done');
      expect(s.qaBy).not.toBe(s.reviewedBy);
    }
    // Et la mention « Rédaction assistée par IA » cite le modèle et la version des consignes
    expect(await b.review.signatureDisclosure(id)).toMatch(
      /^Rédaction assistée par IA : oui, modèle .+, consignes asr-hc-v\d/,
    );
  });

  it('@REQ-IA-018 @REQ-IA-015 Scénario: Régénérer une section ramène au brouillon sans conserver la consigne', async () => {
    const b = reviewBench();
    const id = b.report.report.id;
    await draft(b, SECTIONS);
    // Étant donné une section « QA faite »
    await read(b, 'asr.6.5');
    await b.review.setStatus(REVIEWER, id, 'asr.6.5', { status: 'reviewed' });
    await b.review.setStatus(QA_PERSON, id, 'asr.6.5', {
      status: 'qa_done',
      confirmedItems: ALL_ITEMS,
    });
    // Quand le relecteur la régénère avec la consigne "Plus court."
    const out = await b.drafting.regenerate(REVIEWER, id, 'asr.6.5', {
      instruction: 'Plus court.',
    });
    // Alors la section revient à « Brouillon IA » et la consigne n'est conservée que par son empreinte
    const s = (await b.review.view(REVIEWER, id)).sections.find((x) => x.sectionId === 'asr.6.5');
    expect(s?.status).toBe('ai_draft');
    expect(out.regenerationHintSha256).toMatch(/^[0-9a-f]{64}$/);
    const stored = JSON.stringify({ runs: b.drafts.runs, rows: b.drafts.rows, audits: b.audits });
    expect(stored).not.toContain('Plus court.');
  });
});
