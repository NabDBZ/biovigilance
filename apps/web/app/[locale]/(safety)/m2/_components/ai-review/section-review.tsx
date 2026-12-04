'use client';

/**
 * Relecture d'une section rédigée par l'assistant (IA-01 §7, lot L7) : statut et étapes,
 * suggestions et citations restantes, panneau Sources (lot L6), liste de contrôle QA, actions
 * (En relecture, Relue, QA faite, rouvrir) et régénération avec une consigne.
 */
import {
  AI_REVIEW_SECTION_STATUSES,
  type AiReviewSectionStatus,
  type AiReviewSectionView,
  type AiReviewView,
} from '@biovigil/contracts/ai';
import type { CitationAttrs, EditorContentJson } from '@biovigil/documents/editor';
import {
  Button,
  Callout,
  FormField,
  StatusBadge,
  StepIndicator,
  controlClasses,
  type DossierStatus,
} from '@biovigil/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Link } from '../../../../../../i18n/navigation';
import {
  blockedBySegregation,
  checklistReady,
  hasDefaultLabel,
  sectionActions,
  sectionNumber,
  sectionStep,
  type AiReviewAction,
} from '../../_lib/ai-review';
import { m2AiApi } from '../../_lib/api-client';
import { AiSourcesPanel } from '../ai-sources';
import { ErrorAlert, useFormatDateTime } from '../common';

/** Ton du badge d'un statut de relecture (le libellé porte le sens). */
export const STATUS_BADGE: Record<AiReviewSectionStatus, DossierStatus> = {
  ai_draft: 'draft',
  in_review: 'in_review',
  reviewed: 'in_progress',
  qa_done: 'approved',
};

const TARGET: Record<AiReviewAction, 'in_review' | 'reviewed' | 'qa_done'> = {
  startReview: 'in_review',
  markReviewed: 'reviewed',
  markQa: 'qa_done',
  reopen: 'in_review',
};

/** Propriétés de la relecture d'une section. */
export interface SectionReviewProps {
  reportId: string;
  documentId: string | null;
  section: AiReviewSectionView;
  /** Blocs de la section (panneau Sources) ; `null` tant que le document n'est pas chargé. */
  sectionDocument: EditorContentJson | null;
  permissions: ReadonlySet<string>;
  meId: string | undefined;
  /** Régénération permise (flag actif, permission, aucune exécution en cours). */
  canRegenerate: boolean;
  onChanged: (view: AiReviewView | null) => void;
  onOpenCitation: (citation: CitationAttrs) => void;
}

/** Fiche de relecture d'une section. */
export function SectionReview({
  reportId,
  documentId,
  section,
  sectionDocument,
  permissions,
  meId,
  canRegenerate,
  onChanged,
  onOpenCitation,
}: SectionReviewProps) {
  const t = useTranslations('m2.ai_review');
  const locale = useLocale() === 'en' ? 'en' : 'fr';
  const fmt = useFormatDateTime();
  const [confirmed, setConfirmed] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState<string>();
  const [regenOpen, setRegenOpen] = useState(false);
  const [instruction, setInstruction] = useState('');
  const number = sectionNumber(section.sectionId);
  const actions = sectionActions(section, permissions, meId);
  const qaAllowed = actions.includes('markQa');
  const headingId = `ai-section-${number.replace(/\W/g, '-')}`;

  const run = async (fn: () => Promise<AiReviewView | null>, done: string) => {
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const view = await fn();
      setNotice(done);
      setConfirmed(new Set());
      onChanged(view);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const act = (action: AiReviewAction) =>
    run(
      () =>
        m2AiApi.setStatus(reportId, section.sectionId, {
          status: TARGET[action],
          ...(action === 'markQa' ? { confirmedItems: [...confirmed] } : {}),
        }),
      t('actions.saved'),
    );

  const regenerate = (e: FormEvent) => {
    e.preventDefault();
    const text = instruction.trim();
    if (!text) return;
    void run(async () => {
      await m2AiApi.regenerate(reportId, section.sectionId, { instruction: text });
      setInstruction('');
      setRegenOpen(false);
      return null;
    }, t('regenerate.done'));
  };

  const steps = AI_REVIEW_SECTION_STATUSES.map((s) => ({
    id: s,
    label: t(`statuses.${s}`),
  }));

  return (
    <article
      aria-labelledby={headingId}
      className="flex flex-col gap-5 rounded-lg border border-border bg-surface p-5"
      data-testid="ai-section-review"
      data-section-id={section.sectionId}
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h3 id={headingId} className="font-display text-lg font-semibold">
          {t('section', { number })}
        </h3>
        {section.status ? (
          <span data-testid="ai-section-status" data-status={section.status}>
            <StatusBadge
              status={STATUS_BADGE[section.status]}
              label={t(`statuses.${section.status}`)}
            />
          </span>
        ) : null}
      </header>

      {section.status ? (
        <StepIndicator
          label={t('steps.label')}
          steps={steps}
          current={sectionStep(section.status)}
          srCompleted={t('steps.srCompleted')}
          srCurrent={t('steps.srCurrent')}
        />
      ) : (
        <Callout tone="warning" title={t('sections.manual')} />
      )}

      <ul className="flex flex-col gap-1 text-sm">
        <li data-testid="ai-section-suggestions">
          {section.unresolvedSuggestions > 0
            ? t('sections.suggestions', { count: section.unresolvedSuggestions })
            : t('sections.noSuggestions')}
        </li>
        <li data-testid="ai-section-citations">
          {t('sections.citations', {
            opened: section.citations.opened,
            total: section.citations.total,
          })}
        </li>
        {section.reviewedAt ? (
          <li>{t('sections.reviewedBy', { at: fmt(section.reviewedAt) })}</li>
        ) : null}
        {section.qaAt ? <li>{t('sections.qaBy', { at: fmt(section.qaAt) })}</li> : null}
      </ul>

      {section.changedSinceQa ? (
        <Callout tone="warning" title={t('sections.changedSinceQa')} />
      ) : null}

      {documentId ? (
        <Link href={`/documents/${documentId}/edit`} className="text-sm font-semibold underline">
          {t('actions.openEditor')}
        </Link>
      ) : null}

      {sectionDocument ? (
        <AiSourcesPanel
          document={sectionDocument}
          reportId={reportId}
          onOpenCitation={onOpenCitation}
          headingLevel={3}
        />
      ) : null}

      {section.checklist.length > 0 ? (
        <fieldset className="flex flex-col gap-3" data-testid="ai-qa-checklist">
          <legend className="font-semibold">{t('checklist.title')}</legend>
          <p className="text-sm text-muted-foreground">{t('checklist.intro')}</p>
          {section.checklist.map((item) => {
            const inputId = `${headingId}-qa-${item.code}`;
            const label = hasDefaultLabel(item.code)
              ? t(`checklist.items.${item.code}` as 'checklist.items.no_to_justify')
              : (item.label?.[locale] ?? item.code);
            return (
              <div key={item.code} className="flex items-start gap-3" data-qa-item={item.code}>
                <input
                  id={inputId}
                  type="checkbox"
                  className="mt-1 size-5 shrink-0 accent-primary"
                  disabled={!qaAllowed || item.state === 'failed'}
                  checked={confirmed.has(item.code) || section.status === 'qa_done'}
                  onChange={(e) =>
                    setConfirmed((prev) => {
                      const next = new Set(prev);
                      if (e.target.checked) next.add(item.code);
                      else next.delete(item.code);
                      return next;
                    })
                  }
                />
                <label htmlFor={inputId} className="flex flex-col">
                  <span>{label}</span>
                  <span
                    className={
                      item.state === 'failed'
                        ? 'text-sm font-semibold text-danger'
                        : 'text-sm text-muted-foreground'
                    }
                    data-qa-state={item.state}
                  >
                    {t(`checklist.states.${item.state}`)}
                  </span>
                  {item.details.length > 0 ? (
                    <span className="text-sm text-muted-foreground">
                      {t('checklist.details', { details: item.details.join(', ') })}
                    </span>
                  ) : null}
                </label>
              </div>
            );
          })}
        </fieldset>
      ) : null}

      {blockedBySegregation(section, permissions, meId) ? (
        <Callout tone="info" title={t('sections.sod')} />
      ) : null}

      {actions.length > 0 ? (
        <div className="flex flex-wrap gap-3">
          {actions.map((a) => (
            <Button
              key={a}
              variant={a === 'reopen' || a === 'startReview' ? 'secondary' : 'primary'}
              disabled={busy || (a === 'markQa' && !checklistReady(section.checklist, confirmed))}
              onClick={() => void act(a)}
              data-action={a}
            >
              {t(`actions.${a}`)}
            </Button>
          ))}
        </div>
      ) : null}

      {canRegenerate ? (
        regenOpen ? (
          <form className="flex flex-col gap-3" onSubmit={regenerate}>
            <FormField
              id={`${headingId}-instruction`}
              label={t('regenerate.label')}
              hint={t('regenerate.hint')}
            >
              <textarea
                id={`${headingId}-instruction`}
                aria-describedby={`${headingId}-instruction-hint`}
                className={controlClasses}
                maxLength={500}
                rows={3}
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
              />
            </FormField>
            <div className="flex flex-wrap gap-3">
              <Button type="submit" disabled={busy || !instruction.trim()}>
                {busy ? t('regenerate.busy') : t('regenerate.submit')}
              </Button>
              <Button variant="secondary" onClick={() => setRegenOpen(false)} disabled={busy}>
                {t('regenerate.cancel')}
              </Button>
            </div>
          </form>
        ) : (
          <div>
            <Button variant="secondary" onClick={() => setRegenOpen(true)}>
              {t('regenerate.button')}
            </Button>
          </div>
        )
      ) : null}

      <p role="status" className="text-sm" data-testid="ai-section-notice">
        {notice}
      </p>
      {error ? <ErrorAlert error={error} /> : null}
    </article>
  );
}
