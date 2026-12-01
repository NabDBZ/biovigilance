'use client';

/**
 * Mode dégradé (lot M1-37, REQ-M1-022) : procédure, ouverture d'un épisode, saisie a posteriori d'un
 * signalement papier (la date réelle de réception est conservée), consignation de l'envoi d'un
 * CIOMS I hors système et clôture avec rapport. La date réelle ne devient jamais la date de saisie.
 */
import { Button } from '@biovigil/ui';
import { useId, useState, type FormEvent } from 'react';
import { m1Api } from '../_lib/api-client';
import { DateTime, ErrorText, Field, PvPage, Status, inputClass, useApi, useM1T } from './common';

function Declare({ onDone }: { onDone: () => void }) {
  const t = useM1T('m1.fallback');
  const id = useId();
  const [reason, setReason] = useState('');
  const [drill, setDrill] = useState(false);
  const [error, setError] = useState<unknown>();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(undefined);
    try {
      await m1Api.fallbackDeclare({ reason, drill });
      onDone();
    } catch (err) {
      setError(err);
    }
  };
  return (
    <form
      onSubmit={(e) => void submit(e)}
      className="flex max-w-2xl flex-col rounded-lg border border-border bg-surface p-5 shadow-card sm:p-6"
    >
      <h2 className="font-display text-xl font-semibold text-primary-strong">{t('declare')}</h2>
      <Field id={`${id}-r`} label={t('reason')}>
        <input
          id={`${id}-r`}
          className={inputClass}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          required
        />
      </Field>
      <label className="mb-3 flex items-center gap-2">
        <input type="checkbox" checked={drill} onChange={(e) => setDrill(e.target.checked)} />
        {t('drill')}
      </label>
      <Button type="submit">{t('open')}</Button>
      {error ? <ErrorText error={error} /> : null}
    </form>
  );
}

function PaperForm({ episodeId, onDone }: { episodeId: string; onDone: () => void }) {
  const t = useM1T('m1.fallback');
  const id = useId();
  const [receivedAt, setReceivedAt] = useState('');
  const [channel, setChannel] = useState<'fax' | 'mail' | 'phone' | 'email'>('fax');
  const [summary, setSummary] = useState('');
  const [error, setError] = useState<unknown>();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(undefined);
    try {
      await m1Api.fallbackPaper(episodeId, {
        receivedAt: new Date(receivedAt).toISOString(),
        channel,
        summary,
      });
      setSummary('');
      onDone();
    } catch (err) {
      setError(err);
    }
  };
  return (
    <form onSubmit={(e) => void submit(e)} className="mt-6 max-w-xl">
      <h2 className="font-display text-xl font-semibold text-primary-strong">{t('paper')}</h2>
      <Field id={`${id}-d`} label={t('receivedAt')} hint={t('receivedAtHint')}>
        <input
          id={`${id}-d`}
          aria-describedby={`${id}-d-hint`}
          type="datetime-local"
          className={inputClass}
          value={receivedAt}
          onChange={(e) => setReceivedAt(e.target.value)}
          required
        />
      </Field>
      <Field id={`${id}-c`} label={t('channel')}>
        <select
          id={`${id}-c`}
          className={inputClass}
          value={channel}
          onChange={(e) => setChannel(e.target.value as typeof channel)}
        >
          {['fax', 'mail', 'phone', 'email'].map((c) => (
            <option key={c} value={c}>
              {t(`channels.${c}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field id={`${id}-s`} label={t('summary')}>
        <textarea
          id={`${id}-s`}
          className={inputClass}
          rows={3}
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          required
        />
      </Field>
      <Button type="submit">{t('record')}</Button>
      {error ? <ErrorText error={error} /> : null}
    </form>
  );
}

/** Écran du mode dégradé. */
export function FallbackScreen() {
  const t = useM1T('m1.fallback');
  const state = useApi(() => m1Api.fallbackState(), []);
  const [report, setReport] = useState<
    { paperIntakes: number; ciomsSent: number; pendingValidation: number } | undefined
  >();
  const [error, setError] = useState<unknown>();
  const s = state.data;
  const close = async () => {
    if (!s?.open) return;
    setError(undefined);
    try {
      setReport(await m1Api.fallbackClose(s.open.id));
      state.reload();
    } catch (err) {
      setError(err);
    }
  };
  return (
    <PvPage title={t('title')}>
      <section aria-labelledby="fallback-proc" className="mb-4 max-w-prose">
        <h2 id="fallback-proc" className="font-display text-xl font-semibold text-primary-strong">
          {t('procedure')}
        </h2>
        <ol className="list-decimal pl-5">
          {['1', '2', '3', '4', '5'].map((n) => (
            <li key={n}>{t(`steps.${n}`)}</li>
          ))}
        </ol>
      </section>
      <Status loading={state.loading && !s} error={state.error} />
      {s ? (
        s.open ? (
          <>
            <p data-testid="episode-open">
              {t('openSince')} <DateTime iso={s.open.startedAt} />
              {s.open.drill ? ` — ${t('drillLabel')}` : ''}
            </p>
            <ul data-testid="entries" className="my-3">
              {s.entries.map((e) => (
                <li key={e.id}>
                  {t(`kinds.${e.kind}`)} — {t('real')}{' '}
                  <DateTime iso={'receivedAt' in e ? e.receivedAt : e.sentAt} /> · {t('entered')}{' '}
                  <DateTime iso={e.enteredAt} />
                </li>
              ))}
            </ul>
            <PaperForm episodeId={s.open.id} onDone={state.reload} />
            <p className="mt-6">
              <Button variant="secondary" onClick={() => void close()}>
                {t('close')}
              </Button>
            </p>
          </>
        ) : (
          <Declare onDone={state.reload} />
        )
      ) : null}
      {report ? (
        <p role="status" data-testid="episode-report" className="mt-4">
          {t('report', {
            paper: report.paperIntakes,
            cioms: report.ciomsSent,
            pending: report.pendingValidation,
          })}
        </p>
      ) : null}
      {error ? <ErrorText error={error} /> : null}
    </PvPage>
  );
}
