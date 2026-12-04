'use client';

/**
 * Confirmation des sources avant la demande de brouillon (IA-01 §1 étape 2, lot L7) : liste
 * cochable des sources candidates ; les sources décochées ne sont jamais envoyées à l'assistant
 * (`excludeSourceDocumentIds` du lot L4).
 */
import type { AiDraftRunView } from '@biovigil/contracts/ai';
import { Button, Dialog } from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { m2AiApi } from '../../_lib/api-client';
import { ErrorAlert, Loading, useApi } from '../common';

/** Propriétés du dialogue. */
export interface SourcesDialogProps {
  reportId: string;
  open: boolean;
  onClose: () => void;
  /** Appelé quand l'exécution est mise en file. */
  onStarted: (run: AiDraftRunView) => void;
}

/** Dialogue « Vérifier les sources que l'assistant va lire ». */
export function SourcesDialog({ reportId, open, onClose, onStarted }: SourcesDialogProps) {
  const t = useTranslations('m2.ai_review.sources');
  const tReview = useTranslations('m2.ai_review');
  const sources = useApi(
    () => (open ? m2AiApi.sources(reportId) : Promise.resolve(null)),
    [reportId, open],
  );
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const items = sources.data?.items ?? [];

  const toggle = (id: string, checked: boolean) =>
    setExcluded((prev) => {
      const next = new Set(prev);
      if (checked) next.delete(id);
      else next.add(id);
      return next;
    });

  const confirm = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const ids = items.filter((i) => excluded.has(i.id)).map((i) => i.id);
      const run = await m2AiApi.requestDraft(
        reportId,
        ids.length > 0 ? { excludeSourceDocumentIds: ids } : {},
      );
      onStarted(run);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('title')}
      description={t('intro')}
      closeLabel={tReview('close')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('cancel')}
          </Button>
          <Button
            onClick={() => void confirm()}
            disabled={busy || sources.loading || !!sources.error}
            data-testid="ai-sources-confirm"
          >
            {t('confirm')}
          </Button>
        </>
      }
    >
      {sources.loading ? <Loading /> : null}
      {sources.error ? <ErrorAlert error={sources.error} /> : null}
      {!sources.loading && !sources.error ? (
        items.length === 0 ? (
          <p className="text-sm">{t('none')}</p>
        ) : (
          <fieldset className="flex flex-col gap-3" data-testid="ai-sources-list">
            <legend className="mb-2 font-semibold">{t('legend')}</legend>
            {items.map((item) => {
              const inputId = `ai-source-${item.id}`;
              return (
                <div key={item.id} className="flex items-start gap-3">
                  <input
                    id={inputId}
                    type="checkbox"
                    className="mt-1 size-5 shrink-0 accent-primary"
                    checked={!excluded.has(item.id)}
                    onChange={(e) => toggle(item.id, e.target.checked)}
                  />
                  <label htmlFor={inputId} className="flex flex-col">
                    <span className="font-medium">{item.title}</span>
                    <span className="text-sm text-muted-foreground">
                      {t(`types.${item.type}` as 'types.monograph')}
                    </span>
                    {item.publishedOn ? (
                      <span className="text-sm text-muted-foreground">
                        {t('publishedOn', { date: item.publishedOn })}
                      </span>
                    ) : null}
                  </label>
                </div>
              );
            })}
            <p className="text-sm" role="status" data-testid="ai-sources-count">
              {t('count', { selected: items.length - excluded.size, total: items.length })}
            </p>
          </fieldset>
        )
      ) : null}
      {error ? <ErrorAlert error={error} /> : null}
    </Dialog>
  );
}
