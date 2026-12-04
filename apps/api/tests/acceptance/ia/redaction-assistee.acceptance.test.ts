// Tests d'acceptation de la rédaction assistée du RSA (IA-01 §13, lot L8). Titres identiques à
// `redaction-assistee.feature`. Pipeline L4 réel avec FakeProvider (aucun appel réel), injection L5
// réelle, relecture L7 réelle ; plateforme en mémoire. Données 100 % synthétiques.
import { aiErrorReason, SelfHostedProvider, packageToMessages, type FetchLike } from '@biovigil/ai';
import { isBiovigilError, type UUID } from '@biovigil/contracts';
import * as ai from '@biovigil/contracts/ai';
import { AI_ASSISTANT_AUTHOR_ID, listCitations } from '@biovigil/documents/editor/ai-draft';
import { renderDocx } from '@biovigil/documents/render/docx';
import { withSignaturePage } from '@biovigil/documents/render/pdf';
import { messages } from '@biovigil/i18n';
import JSZip from 'jszip';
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
import { draftingReport, signReport } from '../../../src/m2-safety/test-support/flow.js';
import { createM2TestBed } from '../../../src/m2-safety/test-support/setup.js';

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

  it("@REQ-IA-012 @REQ-IA-016 Scénario: La mention IA reste dans BioVigil et n'est pas dans le rapport remis à Santé Canada", async () => {
    // Étant donné un RSA rédigé avec l'assistant, dont les sections sont « QA faite »
    const b = reviewBench();
    const aiId = b.report.report.id;
    await draft(b, SECTIONS);
    for (const s of SECTIONS) {
      await read(b, s);
      await b.review.setStatus(REVIEWER, aiId, s, { status: 'reviewed' });
      await b.review.setStatus(QA_PERSON, aiId, s, {
        status: 'qa_done',
        confirmedItems: ALL_ITEMS,
      });
    }
    const disclosure = await b.review.signatureDisclosure(aiId);
    expect(disclosure).toMatch(/^Rédaction assistée par IA : oui, modèle .+, consignes asr-hc-v\d/);
    const t = createM2TestBed(undefined, {
      aiReview: {
        assertReadyForReview: (ctx) => b.review.assertReadyForReview(ctx, aiId),
        signatureDisclosure: () => b.review.signatureDisclosure(aiId),
      },
    });
    const id = await draftingReport(t);
    await t.reports.concludeSignificantChange(t.as('pv_specialist'), id, {
      conclusion: 'none',
      rationale: 'SYNTH : aucun enjeu émergent.',
    });
    // Quand les signatures « rédigé », « revu » et « approuvé » sont apposées par des personnes
    await signReport(t, t.as('pv_specialist'), id, 'authored');
    await signReport(t, t.as('medical_reviewer'), id, 'reviewed');
    expect((await signReport(t, t.as('pv_head'), id, 'approved')).status).toBe('final');
    // Alors chaque enregistrement de signature porte la mention, réservée à l'enregistrement
    const r = await t.store.get('report', id);
    const sigs = await t.biz.esign.listForTarget({ documentVersionId: r!.finalVersionId as UUID });
    expect(sigs.map((x) => x.meaning).sort()).toEqual(['approved', 'authored', 'reviewed']);
    for (const sig of sigs) {
      expect(sig).toMatchObject({ reason: disclosure, reasonRecordOnly: true });
    }
    // Et la piste d'audit la conserve avec chaque signature
    const ids = new Set<string>(sigs.map((x) => x.id));
    const audited = t.core.audit
      .all()
      .filter((e) => e.action === 'sign' && e.entityType === 'signature' && ids.has(e.entityId));
    expect(audited).toHaveLength(3);
    for (const e of audited) {
      expect(e.after).toMatchObject({ reason: disclosure, reasonRecordOnly: true });
    }
    // Quand le rapport final est rendu (contenu accepté + page de signatures, comme le PDF/A)
    const accepted = acceptAllSuggestions(b.documents.doc) as TiptapNode;
    const keys = new Set<string>();
    const walk = (n: TiptapNode): void => {
      const key = n.attrs?.['key'];
      if (n.type === 'mergeField' && typeof key === 'string') keys.add(key);
      (n.content ?? []).forEach(walk);
    };
    walk(accepted);
    const out = await renderDocx({
      content: withSignaturePage(accepted as never, {
        number: 'BIO-ASR-2026-9001',
        version: '1.0',
        title: 'Velquorastat (SYNTH)',
        hashSha256: 'd'.repeat(64),
        signatures: sigs,
        locale: 'fr',
      }),
      mergeSnapshot: Object.fromEntries([...keys].map((k) => [k, { value: `SYNTH ${k}` }])),
      meta: {
        number: 'BIO-ASR-2026-9001',
        version: '1.0',
        status: 'signed',
        title: 'Velquorastat (SYNTH)',
        language: 'fr',
      },
      language: 'fr',
    });
    // Alors aucune partie du rapport (corps, page de signatures, en-têtes, pieds, propriétés) ne
    // contient la mention, l'auteur « Assistant IA » ni le libellé d'une raison de signature
    const zip = await JSZip.loadAsync(out.bytes);
    const parts = await Promise.all(
      Object.keys(zip.files).map((n) => zip.file(n)!.async('string')),
    );
    const all = parts.join(' ');
    expect(all).toContain(sigs[0]!.signerPrintedName);
    for (const needle of [
      disclosure!,
      'Rédaction assistée',
      messages.fr.m2.ai_draft.assistant_name,
      AI_ASSISTANT_AUTHOR_ID,
      messages.fr.core.documents.signaturePage.reasonLabel,
    ]) {
      expect(all).not.toContain(needle);
    }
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

  it("@REQ-IA-016 Scénario: Le rendu final ne garde que les citations d'articles, numérotées comme l'annexe 7", async () => {
    // Étant donné un brouillon dont les suggestions sont acceptées
    const b = reviewBench({ language: 'en' });
    await draft(b, SECTIONS);
    const doc = acceptAllSuggestions(b.documents.doc) as TiptapNode;
    const citations = listCitations(doc as never);
    const articles = citations.filter((c) =>
      ['pubmed_abstract', 'pmc_oa_article'].includes(c.attrs.sourceType),
    );
    const others = citations.filter((c) => !articles.includes(c));
    expect(others.length).toBeGreaterThan(0);
    // Quand le rapport est rendu en DOCX
    // Corps des sections rédigées seulement (les champs fusionnés du gabarit sont hors sujet).
    const hasMerge = (n: unknown): boolean =>
      JSON.stringify(n).includes('"mergeField"') || JSON.stringify(n).includes('"merge_field"');
    const body = SECTIONS.flatMap((id) => sectionBody(doc, id) ?? []).filter((n) => !hasMerge(n));
    const out = await renderDocx({
      content: { type: 'doc', content: body } as never,
      meta: {
        number: 'BIO-ASR-2026-9001',
        version: '1.0',
        status: 'approved',
        title: 'Velquorastat ASR (SYNTH)',
        language: 'en',
      },
    });
    const zip = await JSZip.loadAsync(out.bytes);
    const xml = (await zip.file('word/document.xml')?.async('string')) ?? '';
    const text = [...xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join('');
    // Alors les appels de monographie, d'avis et de données internes sont omis
    for (const c of others) expect(text).not.toContain(c.attrs.label);
    // Et chaque article cité sort en "(n)", sans attribut interne
    expect(articles.length).toBeGreaterThan(0);
    expect(text).toMatch(/\(1\)/);
    for (const c of citations) {
      expect(xml).not.toContain(c.attrs.passageId);
      expect(xml).not.toContain(c.attrs.sha256);
    }
  });

  it('@REQ-IA-017 Scénario: Le fournisseur auto-hébergé refuse toute configuration non sûre et toute sortie invalide', async () => {
    // Étant donné le fournisseur "self_hosted" avec un point de terminaison interne simulé
    const calls: string[] = [];
    let reply = '{"not":"the schema"}';
    const fetchStub: FetchLike = async (url) => {
      calls.push(String(url));
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: reply } }],
          usage: { prompt_tokens: 10, completion_tokens: 5 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    };
    const settings = (over: Partial<ai.AiSettings> = {}): ai.AiSettings => ({
      ...ai.AI_PRUDENT_SETTINGS,
      enabled: true,
      provider: 'self_hosted',
      modelId: 'synth-model',
      maxTokensPerReport: 50_000,
      maxTokensPerMonth: 500_000,
      selfHostedBaseUrl: 'https://llm.biomed.internal/v1',
      selfHostedAllowedHosts: ['llm.biomed.internal'],
      selfHostedRequireToken: true,
      selfHostedTimeoutMs: 5_000,
      selfHostedMaxRetries: 0,
      selfHostedJsonRepairAttempts: 1,
      selfHostedMaxOutputTokens: 2_000,
      ...over,
    });
    const make = (over: Partial<ai.AiSettings>, token?: string) =>
      new SelfHostedProvider({
        settings: settings(over),
        ...(token ? { token } : {}),
        fetch: fetchStub,
        sleep: () => Promise.resolve(),
      } as ConstructorParameters<typeof SelfHostedProvider>[0]);
    const text = 'Pediatrics: the safety of velquorastat in children has not been established.';
    const request = {
      system: 'Draft section 6.5 (SYNTH).',
      messages: packageToMessages({
        reportId: '019b0000-0000-7000-8000-0000000000a1',
        section: 'asr.6.5',
        language: 'en',
        promptVersion: 'asr-hc-v1',
        instructions: 'SYNTH',
        items: [
          {
            label: 'P1',
            inputType: 'monograph_passage',
            passageId: '019b0000-0000-7000-8000-00000000a001',
            sourceDocumentId: '019b0000-0000-7000-8000-00000000b001',
            sectionPath: ['PART I', 'WARNINGS AND PRECAUTIONS', 'Special Populations'],
            text,
            sha256: 'a'.repeat(64),
          },
        ],
      } as never),
      schema: ai.aiSectionOutputSchema,
      maxOutputTokens: 1_000,
    };
    const reason = async (p: Promise<unknown>) => aiErrorReason(await p.catch((e: unknown) => e));
    // Quand l'hôte n'est pas dans la liste blanche, ou que le jeton exigé manque
    expect(
      await reason(
        make(
          { selfHostedBaseUrl: 'https://llm.elsewhere.example/v1' },
          'synthetic-token-0123456789',
        ).generate(request),
      ),
    ).toBe('not_configured');
    expect(await reason(make({}).generate(request))).toBe('not_configured');
    // Alors le fournisseur est « non configuré » et aucun appel n'est fait
    expect(calls).toHaveLength(0);
    // Quand le serveur renvoie une sortie qui ne respecte pas le schéma
    const err = await make({}, 'synthetic-token-0123456789')
      .generate(request)
      .catch((e: unknown) => e);
    // Alors l'appel échoue en "invalid_output" sans le texte produit
    expect(aiErrorReason(err)).toBe('invalid_output');
    expect(JSON.stringify(err)).not.toContain('the schema');
    expect(calls.length).toBeGreaterThan(0);
    reply = '';
  });
});
