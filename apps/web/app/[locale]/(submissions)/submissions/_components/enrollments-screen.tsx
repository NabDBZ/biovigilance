'use client';

import {
  Button,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { M6_ENROLLMENT_STATUSES } from '@biovigil/contracts/m6';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { m6Api, type M6Enrollment } from '../../_lib/api-client';
import {
  BoardSection,
  DateTime,
  Due,
  ErrorAlert,
  Loading,
  M6Nav,
  Notice,
  PageHeader,
  StatusPill,
  fieldClass,
  labelClass,
  useApi,
} from '../../_components/common';

/** Écran « Démarches externes » : liste de contrôle des préalables, certificats et échéances. */
export function EnrollmentsScreen() {
  const t = useTranslations('m6.enrollments');
  const tc = useTranslations('m6.common');
  const uid = useId();
  const list = useApi(() => m6Api.enrollments(), []);
  const certs = useApi(() => m6Api.certificates(), []);
  const [selected, setSelected] = useState<M6Enrollment>();
  const [status, setStatus] = useState<string>('in_progress');
  const [reason, setReason] = useState('');
  const [evidence, setEvidence] = useState('');
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState<unknown>();
  if (list.loading || certs.loading) return <Loading />;
  if (list.error || !list.data) return <ErrorAlert error={list.error} />;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setError(undefined);
    setNotice(undefined);
    try {
      await m6Api.updateEnrollment(selected.kind, {
        ...(selected.environment ? { environment: selected.environment } : {}),
        status,
        reason: reason.trim(),
        ...(evidence.trim() ? { evidenceDocumentIds: [evidence.trim()] } : {}),
      });
      setNotice(tc('saved'));
      setSelected(undefined);
      setReason('');
      list.reload();
    } catch (err) {
      setError(err);
    }
  };
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('title')} intro={t('intro')} />
      <M6Nav current="enrollments" />
      <BoardSection section="enrollments" caption={t('title')} />
      <Table data-testid="enrollments">
        <TableCaption>{t('caption')}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{t('kind')}</TableHead>
            <TableHead scope="col">{t('environment')}</TableHead>
            <TableHead scope="col">{t('status')}</TableHead>
            <TableHead scope="col">{t('expires')}</TableHead>
            <TableHead scope="col">{t('evidence')}</TableHead>
            <TableHead scope="col">
              <span className="sr-only">{t('update')}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.data.map((e) => (
            <TableRow key={e.id}>
              <TableCell>{t(`kinds.${e.kind}`)}</TableCell>
              <TableCell>{e.environment ? t(`envs.${e.environment}`) : '—'}</TableCell>
              <TableCell>
                <StatusPill status={e.status} />
              </TableCell>
              <TableCell>{e.expiresAt ? <Due dueAt={e.expiresAt} /> : '—'}</TableCell>
              <TableCell>{e.evidenceDocumentIds.length}</TableCell>
              <TableCell>
                <Button type="button" variant="secondary" onClick={() => setSelected(e)}>
                  {t('update')}
                  <span className="sr-only"> — {t(`kinds.${e.kind}`)}</span>
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {selected ? (
        <form onSubmit={submit} className="flex max-w-md flex-col gap-3" aria-label={t('update')}>
          <h2 className="font-display text-xl font-semibold text-primary-strong">
            {t(`kinds.${selected.kind}`)}
          </h2>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${uid}-st`} className={labelClass}>
              {t('newStatus')}
            </label>
            <select
              id={`${uid}-st`}
              className={fieldClass}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              {M6_ENROLLMENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${uid}-ev`} className={labelClass}>
              {t('evidenceId')}
            </label>
            <input
              id={`${uid}-ev`}
              className={fieldClass}
              value={evidence}
              onChange={(e) => setEvidence(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${uid}-rs`} className={labelClass}>
              {tc('reason')}
            </label>
            <input
              id={`${uid}-rs`}
              className={fieldClass}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
            />
          </div>
          <div className="flex gap-2">
            <Button type="submit">{tc('save')}</Button>
            <Button type="button" variant="secondary" onClick={() => setSelected(undefined)}>
              {tc('cancel')}
            </Button>
          </div>
        </form>
      ) : null}
      {notice ? <Notice>{notice}</Notice> : null}
      {error ? <ErrorAlert error={error} /> : null}
      <section aria-labelledby={`${uid}-certs`} className="flex flex-col gap-2">
        <h2 id={`${uid}-certs`} className="font-display text-xl font-semibold text-primary-strong">
          {t('certificates')}
        </h2>
        <Table data-testid="certificates">
          <TableCaption>{t('certCaption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('purpose')}</TableHead>
              <TableHead scope="col">{t('environment')}</TableHead>
              <TableHead scope="col">{t('status')}</TableHead>
              <TableHead scope="col">{t('notAfter')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(certs.data ?? []).map((c) => (
              <TableRow key={c.id}>
                <TableCell>{c.purpose}</TableCell>
                <TableCell>{t(`envs.${c.environment}`)}</TableCell>
                <TableCell>
                  <StatusPill status={c.status} />
                </TableCell>
                <TableCell>
                  <DateTime iso={c.notAfter} /> <Due dueAt={c.notAfter} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
    </div>
  );
}
