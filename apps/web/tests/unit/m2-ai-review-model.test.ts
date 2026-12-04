// IA-01 lot L7 : logique d'affichage de la relecture IA (bouton conditionnel, étapes, actions,
// séparation des tâches, liste de contrôle, avancement, citations d'une section). Synthétique.
import { describe, expect, it } from 'vitest';
import {
  blockedBySegregation,
  canPrepareDraft,
  canReadAiReview,
  checklistReady,
  draftedSections,
  hasDefaultLabel,
  isRunActive,
  runProgress,
  sectionActions,
  sectionDocument,
  sectionNumber,
  sectionStep,
} from '../../app/[locale]/(safety)/m2/_lib/ai-review';
import { AUTHOR_ID, QA_ID, reviewView, sectionView } from './m2-ai-review-fixtures';

const ALL = new Set([
  'm2.ai_draft.read',
  'm2.ai_draft.request',
  'm2.ai_draft.review',
  'm2.ai_draft.qa',
]);
const AUTHOR = new Set(['m2.ai_draft.read', 'm2.ai_draft.request', 'm2.ai_draft.review']);
const QA = new Set(['m2.ai_draft.read', 'm2.ai_draft.qa']);
const asr = { format: 'hc_asr', status: 'drafting' };

describe('bouton « Préparer un brouillon avec l’assistant »', () => {
  it('montré seulement avec flag, permission, RSA HC compilé ou en rédaction, sans exécution', () => {
    const base = { enabled: true, permissions: AUTHOR, report: asr, running: false };
    expect(canPrepareDraft(base)).toBe(true);
    expect(canPrepareDraft({ ...base, report: { format: 'hc_asr', status: 'compiled' } })).toBe(
      true,
    );
    expect(canPrepareDraft({ ...base, enabled: false })).toBe(false);
    expect(canPrepareDraft({ ...base, permissions: QA })).toBe(false);
    expect(canPrepareDraft({ ...base, report: { format: 'psur', status: 'drafting' } })).toBe(
      false,
    );
    expect(canPrepareDraft({ ...base, report: { format: 'hc_asr', status: 'in_review' } })).toBe(
      false,
    );
    expect(canPrepareDraft({ ...base, running: true })).toBe(false);
    expect(canReadAiReview(QA)).toBe(true);
    expect(canReadAiReview(new Set())).toBe(false);
  });
});

describe('statuts et actions d’une section', () => {
  it('étapes : Brouillon IA → En relecture → Relue → QA faite (terminée)', () => {
    expect(sectionStep('ai_draft')).toBe(0);
    expect(sectionStep('in_review')).toBe(1);
    expect(sectionStep('reviewed')).toBe(2);
    expect(sectionStep('qa_done')).toBe(4);
    expect(sectionNumber('asr.6.5')).toBe('6.5');
  });

  it('actions selon le statut et la permission ; QA refusée au relecteur (séparation des tâches)', () => {
    expect(sectionActions(sectionView(), AUTHOR, AUTHOR_ID)).toEqual([
      'startReview',
      'markReviewed',
    ]);
    expect(sectionActions(sectionView(), QA, QA_ID)).toEqual([]);
    const reviewed = sectionView({ status: 'reviewed', reviewedBy: AUTHOR_ID });
    expect(sectionActions(reviewed, QA, QA_ID)).toEqual(['markQa']);
    expect(sectionActions(reviewed, ALL, AUTHOR_ID)).toEqual(['reopen']);
    expect(blockedBySegregation(reviewed, ALL, AUTHOR_ID)).toBe(true);
    expect(blockedBySegregation(reviewed, ALL, QA_ID)).toBe(false);
    expect(sectionActions(sectionView({ status: 'qa_done' }), AUTHOR, AUTHOR_ID)).toEqual([
      'reopen',
    ]);
  });

  it('liste de contrôle : tout coché et aucun contrôle automatique en échec', () => {
    const s = sectionView();
    const all = new Set(s.checklist.map((i) => i.code));
    expect(checklistReady(s.checklist, all)).toBe(true);
    expect(checklistReady(s.checklist, new Set([...all].slice(1)))).toBe(false);
    const failed = s.checklist.map((i) =>
      i.code === 'no_to_justify' ? { ...i, state: 'failed' as const } : i,
    );
    expect(checklistReady(failed, all)).toBe(false);
    expect(checklistReady([], new Set())).toBe(false);
    expect(hasDefaultLabel('figures_match_snapshot')).toBe(true);
    expect(hasDefaultLabel('custom_site_item')).toBe(false);
  });
});

describe('avancement et sections', () => {
  it('états par section d’une exécution ; exécution active', () => {
    const rows = runProgress({
      sections: ['asr.1', 'asr.6.5'],
      results: [{ sectionId: 'asr.1', state: 'generated' }] as never,
    });
    expect(rows).toEqual([
      { sectionId: 'asr.1', state: 'generated' },
      { sectionId: 'asr.6.5', state: 'pending' },
    ]);
    expect(isRunActive({ state: 'running' })).toBe(true);
    expect(isRunActive({ state: 'completed' })).toBe(false);
    expect(isRunActive(null)).toBe(false);
  });

  it('sections affichées : traitées par l’assistant seulement', () => {
    const v = reviewView({
      sections: [
        sectionView(),
        sectionView({ sectionId: 'asr.1', status: null, lastGenerationState: null }),
        sectionView({ sectionId: 'asr.2', status: null, lastGenerationState: 'manual_required' }),
      ],
    });
    expect(draftedSections(v).map((s) => s.sectionId)).toEqual(['asr.6.5', 'asr.2']);
  });

  it('blocs d’une section (panneau Sources de la section)', () => {
    const cite = (passageId: string, label: string) => ({
      type: 'text',
      text: label,
      marks: [
        {
          type: 'citation',
          attrs: {
            passageId,
            sourceDocumentId: passageId.replace(/1$/, '2'),
            sourceType: 'monograph',
            quote: 'Velquorastat may cause hepatotoxicity',
            sha256: 'a'.repeat(64),
            label,
          },
        },
      ],
    });
    const p = '0190a7a0-0000-7000-8000-000000000101';
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 2, sectionId: 'asr.6.5' },
          content: [{ type: 'text', text: '6.5' }],
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'SYNTH ' }, cite(p, '[PM]'), cite(p, '[PM]')],
        },
        {
          type: 'heading',
          attrs: { level: 2, sectionId: 'asr.6.6' },
          content: [{ type: 'text', text: '6.6' }],
        },
        { type: 'paragraph', content: [cite('0190a7a0-0000-7000-8000-000000000201', '[PM]')] },
      ],
    };
    const section = sectionDocument(doc, 'asr.6.5');
    expect(section?.content).toHaveLength(1);
    expect(JSON.stringify(section)).toContain(p);
    expect(JSON.stringify(section)).not.toContain('000000000201');
    expect(sectionDocument(doc, 'asr.9')).toBeNull();
    expect(sectionDocument(undefined, 'asr.6.5')).toBeNull();
  });
});
