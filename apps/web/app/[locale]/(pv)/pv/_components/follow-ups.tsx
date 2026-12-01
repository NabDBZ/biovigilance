'use client';

/**
 * Suivis d'un cas (lot M1-25, REQ-M1-014) : tentatives (J+3, J+14, J+28), lettre FR/EN générée par
 * gabarit et codes de questions, envoi, réponse (version `followup` ou `amendment`), absence de
 * réponse et arrêt justifié (motif obligatoire). Aucun texte libre sur le patient.
 */
import {
  Badge,
  Button,
  EmptyState,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { useId, useState, type FormEvent } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { m1Api, type FollowUpView } from '../_lib/api-client';
import { DateTime, ErrorText, Field, PvPage, Status, inputClass, useApi, useM1T } from './common';

/** Codes de questions du catalogue (mêmes codes que l'API). */
export const FOLLOW_UP_QUESTION_CODES = [
  'outcome',
  'dechallenge',
  'rechallenge',
  'dose_dates',
  'lot_number',
  'concomitant',
  'medical_history',
  'tests',
  'hospital_records',
  'pregnancy_outcome',
  'causality',
] as const;

function Plan({ caseId, onDone }: { caseId: string; onDone: () => void }) {
  const t = useM1T('m1.followUps');
  const id = useId();
  const [channel, setChannel] = useState('email');
  const [templateKey, setTemplateKey] = useState('standard');
  const [language, setLanguage] = useState<'fr' | 'en'>('fr');
  const [codes, setCodes] = useState<string[]>(['outcome']);
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await m1Api.createFollowUp(caseId, {
        channel: channel as never,
        templateKey,
        language,
        questionCodes: codes,
      });
      onDone();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={(e) => void submit(e)} className="mt-6 max-w-xl">
      <h2 className="font-display text-xl font-semibold text-primary-strong">{t('plan')}</h2>
      <Field id={`${id}-c`} label={t('channel')}>
        <select
          id={`${id}-c`}
          className={inputClass}
          value={channel}
          onChange={(e) => setChannel(e.target.value)}
        >
          {['email', 'phone', 'mail', 'partner'].map((c) => (
            <option key={c} value={c}>
              {t(`channels.${c}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field id={`${id}-t`} label={t('template')}>
        <select
          id={`${id}-t`}
          className={inputClass}
          value={templateKey}
          onChange={(e) => setTemplateKey(e.target.value)}
        >
          {['standard', 'pregnancy', 'death'].map((c) => (
            <option key={c} value={c}>
              {t(`templates.${c}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field id={`${id}-l`} label={t('language')}>
        <select
          id={`${id}-l`}
          className={inputClass}
          value={language}
          onChange={(e) => setLanguage(e.target.value as 'fr' | 'en')}
        >
          <option value="fr">{t('languageFr')}</option>
          <option value="en">{t('languageEn')}</option>
        </select>
      </Field>
      <fieldset className="mb-3">
        <legend className="font-medium">{t('questions')}</legend>
        {FOLLOW_UP_QUESTION_CODES.map((c) => (
          <label key={c} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={codes.includes(c)}
              onChange={(e) =>
                setCodes(e.target.checked ? [...codes, c] : codes.filter((x) => x !== c))
              }
            />
            {t(`questionLabels.${c}`)}
          </label>
        ))}
      </fieldset>
      <Button type="submit" disabled={busy || codes.length === 0}>
        {t('create')}
      </Button>
      {error ? <ErrorText error={error} /> : null}
    </form>
  );
}

function Actions({ f, onDone }: { f: FollowUpView; onDone: () => void }) {
  const t = useM1T('m1.followUps');
  const id = useId();
  const [stop, setStop] = useState(false);
  const [reason, setReason] = useState('');
  const [answer, setAnswer] = useState(false);
  const [significant, setSignificant] = useState(true);
  const [summary, setSummary] = useState('');
  const [error, setError] = useState<unknown>();
  const run = async (fn: () => Promise<unknown>) => {
    setError(undefined);
    try {
      await fn();
      onDone();
    } catch (err) {
      setError(err);
    }
  };
  const now = () => new Date().toISOString();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {f.status === 'planned' ? (
          <Button
            variant="secondary"
            onClick={() =>
              void run(() => m1Api.updateFollowUp(f.id, { status: 'sent', at: now() }))
            }
          >
            {t('markSent')}
          </Button>
        ) : null}
        {f.status === 'sent' ? (
          <>
            <Button variant="secondary" onClick={() => setAnswer(!answer)} aria-expanded={answer}>
              {t('answered')}
            </Button>
            <Button
              variant="secondary"
              onClick={() =>
                void run(() => m1Api.updateFollowUp(f.id, { status: 'no_answer', at: now() }))
              }
            >
              {t('noAnswer')}
            </Button>
          </>
        ) : null}
        {['planned', 'sent', 'no_answer'].includes(f.status) ? (
          <Button variant="secondary" onClick={() => setStop(!stop)} aria-expanded={stop}>
            {t('stop')}
          </Button>
        ) : null}
      </div>
      {stop ? (
        <div>
          <Field id={`${id}-r`} label={t('stopReason')}>
            <input
              id={`${id}-r`}
              className={inputClass}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          <Button
            disabled={!reason.trim()}
            onClick={() =>
              void run(() =>
                m1Api.updateFollowUp(f.id, { status: 'closed', at: now(), stopReason: reason }),
              )
            }
          >
            {t('confirmStop')}
          </Button>
        </div>
      ) : null}
      {answer ? (
        <div>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={significant}
              onChange={(e) => setSignificant(e.target.checked)}
            />
            {t('significant')}
          </label>
          <Field id={`${id}-s`} label={t('changeSummary')}>
            <input
              id={`${id}-s`}
              className={inputClass}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
            />
          </Field>
          <Button
            disabled={!summary.trim()}
            onClick={() =>
              void run(() =>
                m1Api.followUpReceived(f.id, {
                  significantNewInfo: significant,
                  receivedAt: now(),
                  changeSummary: summary,
                }),
              )
            }
          >
            {t('recordAnswer')}
          </Button>
        </div>
      ) : null}
      {error ? <ErrorText error={error} /> : null}
    </div>
  );
}

/** Écran des suivis d'un cas. */
export function FollowUpsScreen({ caseId }: { caseId: string }) {
  const t = useM1T('m1.followUps');
  const list = useApi(() => m1Api.followUps(caseId), [caseId]);
  return (
    <PvPage title={t('title')} description={t('intro')}>
      <p>
        <Link href={`/pv/cases/${caseId}`} className="font-semibold text-primary-strong underline">
          {t('back')}
        </Link>
      </p>
      <Status loading={list.loading && !list.data} error={list.error} />
      {list.data ? (
        <>
          <p className="my-3" data-testid="followup-priority">
            {list.data.priority === null
              ? t('noPriority')
              : t('priority', { n: list.data.priority })}
          </p>
          {list.data.items.length === 0 ? (
            <EmptyState headingLevel={2} size="compact" title={t('empty')} />
          ) : (
            <Table>
              <TableCaption>{t('caption')}</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('attempt')}</TableHead>
                  <TableHead>{t('channel')}</TableHead>
                  <TableHead>{t('due')}</TableHead>
                  <TableHead>{t('state')}</TableHead>
                  <TableHead>{t('actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.data.items.map((f) => (
                  <TableRow key={f.id} data-testid="followup-row">
                    <TableCell>{f.attemptNo}</TableCell>
                    <TableCell>{t(`channels.${f.channel}`)}</TableCell>
                    <TableCell>{f.dueAt ? <DateTime iso={f.dueAt} /> : t('none')}</TableCell>
                    <TableCell>
                      <Badge tone={f.status === 'closed' ? 'danger' : 'info'}>
                        {t(`statuses.${f.status}`)}
                      </Badge>
                      {f.stopReason ? <p className="text-sm">{f.stopReason}</p> : null}
                    </TableCell>
                    <TableCell>
                      <Actions f={f} onDone={list.reload} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <Plan caseId={caseId} onDone={list.reload} />
        </>
      ) : null}
    </PvPage>
  );
}
