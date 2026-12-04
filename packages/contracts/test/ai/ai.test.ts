/**
 * Contrats de la rédaction assistée par IA du RSA (IA-01, lot L1) : sections, permissions, tâche,
 * configuration prudente, paquet d'entrée (liste blanche) et sortie structurée.
 */
import { describe, expect, it } from 'vitest';
import { ROLE_CODES, permissionDefSchema, taskTypeDefSchema } from '../../src/index.js';
import * as ai from '../../src/ai/index.js';
import { M2_MANIFEST, M2_REPORT_FORMATS, m2ReportFormatSchema } from '../../src/m2/index.js';

const SHA = 'a'.repeat(64);
const ID = '0193a3c4-0000-7000-8000-000000000001';

const passage = (label: string, text: string) => ({
  label,
  inputType: 'monograph_passage' as const,
  passageId: ID,
  sourceDocumentId: ID,
  sectionPath: ['PART I', 'WARNINGS AND PRECAUTIONS'],
  pageStart: 9,
  pageEnd: 9,
  text,
  sha256: SHA,
});

describe('IA-01 L1 : format et sections du RSA Santé Canada', () => {
  it('le format `hc_asr` existe dans M2ReportFormat', () => {
    expect(M2_REPORT_FORMATS).toContain('hc_asr');
    expect(m2ReportFormatSchema.parse('hc_asr')).toBe('hc_asr');
  });

  it('sections 1 à 9, 6.1 à 6.7, 7.1, revue et annexes 1 à 7, identifiants uniques', () => {
    const ids = ai.ASR_HC_SECTION_IDS;
    expect(new Set(ids).size).toBe(ids.length);
    for (let n = 1; n <= 9; n++) expect(ids).toContain(`asr.${n}`);
    for (let n = 1; n <= 7; n++) expect(ids).toContain(`asr.6.${n}`);
    for (let n = 1; n <= 7; n++) expect(ids).toContain(`asr.appendix.${n}`);
    expect(ids).toContain('asr.7.1');
    expect(ids).toContain('asr.review');
  });

  it('REQ-IA-006 l’IA ne cible que les sections marquées « IA » (ni 4, ni 5, ni 7.1, ni revue, ni annexes)', () => {
    const fromDefs = ai.ASR_HC_SECTIONS.filter((x) =>
      (x.authors as readonly string[]).includes('ai'),
    ).map((x) => x.id);
    expect([...ai.ASR_HC_AI_SECTION_IDS]).toEqual(fromDefs);
    for (const id of ['asr.4', 'asr.5', 'asr.7.1', 'asr.review', 'asr.appendix.7']) {
      expect(ai.asrHcAiSectionIdSchema.safeParse(id).success, id).toBe(false);
    }
    const review = ai.ASR_HC_SECTIONS.find((x) => x.id === 'asr.review')!;
    expect(review.authors).toEqual(['esign']);
  });
});

describe('IA-01 L1 : permissions, tâche et manifeste M2', () => {
  it('REQ-IA-002 permissions `m2.ai_draft.*` valides, rôles connus, déclarées au manifeste de M2', () => {
    expect(ai.AI_DRAFT_PERMISSIONS.map((p) => p.code)).toEqual([
      'm2.ai_draft.request',
      'm2.ai_draft.review',
      'm2.ai_draft.qa',
      'm2.ai_draft.read',
      'm2.ai_draft.ingest',
    ]);
    for (const p of ai.AI_DRAFT_PERMISSIONS) {
      expect(
        permissionDefSchema.safeParse({
          code: p.code,
          labelKey: p.labelKey,
          defaultRoles: p.defaultRoles,
        }).success,
      ).toBe(true);
      for (const r of p.defaultRoles) expect(ROLE_CODES).toContain(r);
      // Ni admin_system, ni lecteurs : aucune écriture réglementée.
      expect(p.defaultRoles).not.toContain('admin_system');
      expect(p.defaultRoles).not.toContain('read_only_auditor');
      expect(M2_MANIFEST.permissions.map((m) => m.code)).toContain(p.code);
    }
    expect(
      ai.AI_DRAFT_PERMISSIONS.find((p) => p.code === 'm2.ai_draft.qa')!.defaultRoles,
    ).toContain('qa');
  });

  it('type de tâche `m2.ai_draft_review` pour le spécialiste PV, déclaré au manifeste', () => {
    const [t] = ai.AI_DRAFT_TASK_TYPES;
    expect(taskTypeDefSchema.parse(t)).toEqual(t);
    expect(t!.code).toBe(ai.AI_DRAFT_REVIEW_TASK_TYPE);
    expect(t!.defaultRole).toBe('pv_specialist');
    expect(M2_MANIFEST.taskTypes?.map((x) => x.code)).toContain('m2.ai_draft_review');
  });
});

describe('IA-01 L1 : configuration prudente', () => {
  it('REQ-IA-001 flag désactivé par défaut, propriétaire `qa`, justifié', () => {
    const [f] = ai.AI_FEATURE_FLAGS;
    expect(f!.key).toBe('m2.ai.asr_drafting.enabled');
    expect(f!.prudentDefault).toBe(false);
    expect(f!.approverRole).toBe('qa');
    expect(f!.rationale.length).toBeGreaterThan(10);
    expect(ai.AI_PRUDENT_SETTINGS.enabled).toBe(false);
  });

  it('REQ-IA-001 paramètres prudents : aucun fournisseur, aucun modèle ni région, plafonds nuls, seuil 20 %', () => {
    expect(ai.AI_PRUDENT_SETTINGS).toEqual({
      enabled: false,
      provider: 'disabled',
      modelId: '',
      region: '',
      inferenceProfile: '',
      providerOrganizationId: '',
      maxTokensPerReport: 0,
      maxTokensPerMonth: 0,
      maxRejectedSentenceRatio: 0.2,
      selfHostedBaseUrl: '',
      selfHostedAllowedHosts: [],
      selfHostedPrivateHttpHosts: [],
      selfHostedRequireToken: true,
      selfHostedResponseFormat: 'auto',
      selfHostedTimeoutMs: 120_000,
      selfHostedMaxRetries: 1,
      selfHostedJsonRepairAttempts: 1,
      selfHostedMaxOutputTokens: 0,
    });
    for (const d of [...ai.AI_FEATURE_FLAGS, ...ai.AI_SETTINGS]) {
      expect(d.key.startsWith('m2.ai.')).toBe(true);
      expect(M2_MANIFEST.featureFlags?.map((f) => f.key)).toContain(d.key);
      expect(d.approverRole).toBe('qa');
      expect(d.openQuestion).toMatch(/^QO-IA-\d{2}$/);
    }
    // Aucune valeur d'identifiant AWS ni de prix codée en dur.
    expect(JSON.stringify(ai.AI_SETTINGS)).not.toMatch(/ergo|us-east|us\.|global\.|\$/i);
  });

  it('auto-hébergé : URL, hôtes en minuscules sans port, bornes des délais et reprises', () => {
    const base = ai.AI_PRUDENT_SETTINGS;
    const ok = (v: Record<string, unknown>) =>
      ai.aiSettingsSchema.safeParse({ ...base, ...v }).success;
    expect(ok({ selfHostedBaseUrl: 'https://llm.biomed.internal/v1' })).toBe(true);
    expect(ok({ selfHostedBaseUrl: 'pas une url' })).toBe(false);
    expect(ok({ selfHostedAllowedHosts: ['llm.biomed.internal', '10.0.0.4'] })).toBe(true);
    expect(ok({ selfHostedAllowedHosts: ['LLM.example.com'] })).toBe(false);
    expect(ok({ selfHostedAllowedHosts: ['llm.example.com:8000'] })).toBe(false);
    expect(ok({ selfHostedPrivateHttpHosts: ['https://x'] })).toBe(false);
    expect(ok({ selfHostedResponseFormat: 'xml' })).toBe(false);
    expect(ok({ selfHostedTimeoutMs: 0 })).toBe(false);
    expect(ok({ selfHostedMaxRetries: 6 })).toBe(false);
    expect(ok({ selfHostedJsonRepairAttempts: 4 })).toBe(false);
    // Aucun secret au registre : aucune clé de jeton.
    expect(
      Object.values(ai.AI_SETTING_KEYS).some((k) => /api_token|secret|password|bearer/.test(k)),
    ).toBe(false);
  });

  it('refuse une région mal formée ou un ratio hors bornes', () => {
    const base = ai.AI_PRUDENT_SETTINGS;
    expect(ai.aiSettingsSchema.safeParse({ ...base, region: 'ca-central-1' }).success).toBe(true);
    expect(ai.aiSettingsSchema.safeParse({ ...base, region: 'Canada' }).success).toBe(false);
    expect(ai.aiSettingsSchema.safeParse({ ...base, maxRejectedSentenceRatio: 1.5 }).success).toBe(
      false,
    );
  });
});

describe('IA-01 L1 : paquet d’entrée et sortie structurée', () => {
  it('REQ-IA-003 liste blanche de 5 types d’entrée ; tout autre type est refusé', () => {
    expect([...ai.AI_INPUT_TYPES]).toEqual([
      'pubmed_abstract',
      'pmc_oa_passage',
      'monograph_passage',
      'hc_public_notice',
      'snapshot_aggregate',
    ]);
    for (const t of ['icsr_case', 'line_listing', 'embase_abstract', 'licensed_pdf', 42]) {
      expect(ai.isAllowedAiInputType(t)).toBe(false);
    }
    const pkg = {
      reportId: ID,
      section: 'asr.6.5',
      language: 'en',
      promptVersion: 'asr-6.5-v1',
      instructions: 'Summarise.',
      items: [{ ...passage('P1', 'x'), inputType: 'icsr_case' }],
    };
    expect(ai.aiDraftInputPackageSchema.safeParse(pkg).success).toBe(false);
  });

  it('paquet valide ; étiquettes en double refusées ; texte citable d’un agrégat', () => {
    const agg = {
      label: 'P2',
      inputType: 'snapshot_aggregate' as const,
      name: 'interval_case_count',
      value: 12,
      snapshotSha256: SHA,
    };
    const pkg = {
      reportId: ID,
      section: 'asr.6.5',
      language: 'fr',
      promptVersion: 'asr-6.5-v1',
      instructions: 'Résumer.',
      items: [passage('P1', 'Hepatotoxicity has been reported.'), agg],
    };
    expect(ai.aiDraftInputPackageSchema.parse(pkg).items).toHaveLength(2);
    expect(
      ai.aiDraftInputPackageSchema.safeParse({ ...pkg, items: [agg, { ...agg }] }).success,
    ).toBe(false);
    expect(ai.aiInputItemText(agg)).toBe('interval_case_count: 12');
  });

  it('sortie du §5.3 : section, paragraphes, phrases, citations {passage, quote}, gaps', () => {
    const out = {
      section: 'asr.6.5',
      paragraphs: [
        {
          sentences: [
            {
              text: 'Hepatotoxicity has been reported.',
              citations: [{ passage: 'P3', quote: 'Hepatotoxicity has been reported' }],
            },
          ],
        },
      ],
      nothingToReport: false,
      gaps: [],
    };
    expect(ai.aiSectionOutputSchema.parse(out)).toEqual(out);
    expect(ai.aiSectionOutputSchema.safeParse({ ...out, section: 'asr.4' }).success).toBe(false);
    expect(ai.aiSectionOutputSchema.safeParse({ ...out, nothingToReport: true }).success).toBe(
      false,
    );
    expect(
      ai.aiSectionOutputSchema.safeParse({
        ...out,
        paragraphs: [{ sentences: [{ text: 'x', citations: [{ passage: 'A1', quote: 'x' }] }] }],
      }).success,
    ).toBe(false);
    expect(ai.aiSectionOutputSchema.safeParse({ ...out, extra: 1 }).success).toBe(false);
  });
});
