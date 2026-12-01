'use client';

import type { M5ImpactLevel } from '@biovigil/contracts/m5';
import {
  Button,
  type BadgeTone,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { m5Api, type M5RegItem } from '../../_lib/api-client';
import {
  ErrorAlert,
  Loading,
  PageHeader,
  Pill,
  useApi,
  useFormatDate,
} from '../../_components/common';
import { M5Nav } from '../../_components/m5-nav';

/** Ton d'un niveau d'impact. */
export function impactTone(i: M5ImpactLevel): BadgeTone {
  return i === 'critical'
    ? 'danger'
    : i === 'high'
      ? 'warning'
      : i === 'medium'
        ? 'info'
        : 'neutral';
}

function ItemActions({ item, onDone }: { item: M5RegItem; onDone: (msg: string) => void }) {
  const t = useTranslations('m5.regulatory');
  const uid = useId();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<unknown>();
  const act = async (action: 'screen' | 'close') => {
    setError(undefined);
    try {
      await m5Api.regAction(item.id, action, reason ? { reason } : {});
      onDone(t('done'));
    } catch (e) {
      setError(e);
    }
  };
  if (!['detected', 'screened'].includes(item.status)) return null;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={`${uid}-r`} className="text-xs">
        {t('reasonFor', { title: item.title.slice(0, 60) })}
      </label>
      <input
        id={`${uid}-r`}
        className="min-h-11 rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-foreground hover:border-primary focus-visible:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <div className="flex gap-1">
        {item.status === 'detected' ? (
          <Button type="button" size="sm" onClick={() => act('screen')}>
            {t('screen')}
          </Button>
        ) : null}
        <Button type="button" size="sm" variant="secondary" onClick={() => act('close')}>
          {t('close')}
        </Button>
      </div>
      {error ? <ErrorAlert error={error} /> : null}
    </div>
  );
}

/** Écran E9 « Veille réglementaire » : liste triée par score, présélection, clôture. */
export function RegulatoryScreen() {
  const t = useTranslations('m5.regulatory');
  const ti = useTranslations('m5.impacts');
  const ts = useTranslations('m5.regStatuses');
  const tj = useTranslations('m5.jurisdictions');
  const fmt = useFormatDate();
  const items = useApi(() => m5Api.regItems(), []);
  const [status, setStatus] = useState<string>();
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('title')} intro={t('intro')} />
      <M5Nav current="regulatory" />
      {status ? <p role="status">{status}</p> : null}
      {items.loading ? <Loading /> : null}
      {items.error ? <ErrorAlert error={items.error} /> : null}
      {items.data ? (
        <Table data-testid="regulatory">
          <TableCaption>{t('caption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('titleCol')}</TableHead>
              <TableHead scope="col">{t('score')}</TableHead>
              <TableHead scope="col">{t('impact')}</TableHead>
              <TableHead scope="col">{t('jurisdiction')}</TableHead>
              <TableHead scope="col">{t('effective')}</TableHead>
              <TableHead scope="col">{t('comment')}</TableHead>
              <TableHead scope="col">{t('status')}</TableHead>
              <TableHead scope="col">{t('actions')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.data.items.map((i) => (
              <TableRow key={i.id}>
                <TableHead scope="row">{i.title}</TableHead>
                <TableCell>{i.score ?? '—'}</TableCell>
                <TableCell>
                  <Pill tone={impactTone(i.impact)}>{ti(i.impact)}</Pill>
                </TableCell>
                <TableCell>{tj(i.jurisdiction)}</TableCell>
                <TableCell>{fmt(i.effectiveDate)}</TableCell>
                <TableCell>{fmt(i.commentDeadline)}</TableCell>
                <TableCell>{ts(i.status)}</TableCell>
                <TableCell>
                  <ItemActions
                    item={i}
                    onDone={(m) => {
                      setStatus(m);
                      items.reload();
                    }}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
    </div>
  );
}

/** Écran E13 « Questions aux autorités ». */
export function QuestionsScreen() {
  const t = useTranslations('m5.questions');
  const ts = useTranslations('m5.questionStatuses');
  const questions = useApi(() => m5Api.questions(), []);
  const [status, setStatus] = useState<string>();
  const [error, setError] = useState<unknown>();
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <PageHeader title={t('title')} intro={t('intro')} />
      <M5Nav current="questions" />
      {status ? <p role="status">{status}</p> : null}
      {error ? <ErrorAlert error={error} /> : null}
      {questions.loading ? <Loading /> : null}
      {questions.error ? <ErrorAlert error={questions.error} /> : null}
      {questions.data ? (
        <Table data-testid="questions">
          <TableCaption>{t('caption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('code')}</TableHead>
              <TableHead scope="col">{t('question')}</TableHead>
              <TableHead scope="col">{t('authority')}</TableHead>
              <TableHead scope="col">{t('status')}</TableHead>
              <TableHead scope="col">{t('blocking')}</TableHead>
              <TableHead scope="col">{t('markSent')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {questions.data.items.map((q) => (
              <TableRow key={q.id}>
                <TableHead scope="row">{q.code}</TableHead>
                <TableCell>{q.question}</TableCell>
                <TableCell>{q.authority}</TableCell>
                <TableCell>{ts(q.status)}</TableCell>
                <TableCell>{q.blockingMilestoneIds.length}</TableCell>
                <TableCell>
                  {q.status === 'draft' ? (
                    <Button
                      type="button"
                      size="sm"
                      aria-label={`${t('markSent')} ${q.code}`}
                      onClick={async () => {
                        setError(undefined);
                        try {
                          await m5Api.patchQuestion(q.id, { status: 'sent' });
                          setStatus(t('done'));
                          questions.reload();
                        } catch (e) {
                          setError(e);
                        }
                      }}
                    >
                      {t('markSent')}
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
    </div>
  );
}
