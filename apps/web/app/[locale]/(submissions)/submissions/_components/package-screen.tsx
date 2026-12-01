'use client';

import {
  Badge,
  Button,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { M6_ARCHIVE_FORMATS, M6_ENVIRONMENTS } from '@biovigil/contracts/m6';
import { SUBMISSION_CHANNELS } from '@biovigil/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { m6Api, type M6Package } from '../../_lib/api-client';
import { startM6Signature } from '../../_lib/sign';
import {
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
  useChannelLabel,
} from '../../_components/common';

/** Heure limite de réception de Santé Canada (heure de l'Est). */
const CUTOFF_HOUR = 17;

/** Jour réputé de réception si l'envoi part à `now` (fins de semaine ; jours fériés : serveur). */
export function deemedReceiptPreview(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    weekday: 'short',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const d = new Date(`${get('year')}-${get('month')}-${get('day')}T12:00:00Z`);
  const weekday = get('weekday');
  const hour = Number(get('hour')) % 24;
  const weekend = weekday === 'Sat' || weekday === 'Sun';
  if (weekend || hour >= CUTOFF_HOUR) {
    do d.setUTCDate(d.getUTCDate() + 1);
    while ([0, 6].includes(d.getUTCDay()));
  }
  return d.toISOString().slice(0, 10);
}

/** Condensé abrégé (16 premiers caractères). */
const shortHash = (h: string) => `${h.slice(0, 16)}…`;

/** Longueur du chemin et du nom, avec les plafonds de Santé Canada (200 et 64). */
function PathLength({ path, name }: { path: string; name: string }) {
  const lengths = `${path.length}/200 · ${name.length}/64`;
  return <span className="tabular-nums">{lengths}</span>;
}

/** Écran « Paquet » : assembleur, rapport de validation, signature et envoi. */
export function PackageScreen({ id }: { id: string }) {
  const t = useTranslations('m6.packages');
  const tc = useTranslations('m6.common');
  const tb = useTranslations('m6.board');
  const tf = useTranslations('m6.findings');
  const locale = useLocale();
  const uid = useId();
  const channelLabel = useChannelLabel();
  const pkg = useApi(() => m6Api.pkg(id), [id]);
  const board = useApi(() => m6Api.board('submissions'), []);
  const [format, setFormat] = useState<'non_ectd' | 'ectd'>('non_ectd');
  const [accepting, setAccepting] = useState<string>();
  const [reason, setReason] = useState('');
  const [channel, setChannel] = useState<string>('CESG_USP');
  const [environment, setEnvironment] = useState<string>('production');
  const [notice, setNotice] = useState<string>();
  const [gate, setGate] = useState<string>();
  const [queued, setQueued] = useState<string>();
  const [error, setError] = useState<unknown>();
  if (pkg.loading) return <Loading />;
  if (pkg.error || !pkg.data) return <ErrorAlert error={pkg.error} />;
  const p: M6Package = pkg.data;
  const item = board.data?.items.find((i) => i.href.endsWith(`/packages/${id}`));
  const act = async (fn: () => Promise<unknown>, message?: string) => {
    setError(undefined);
    setNotice(undefined);
    try {
      await fn();
      if (message) setNotice(message);
      pkg.reload();
      board.reload();
    } catch (e) {
      setError(e);
    }
  };
  const locked = p.status === 'signed' || p.status === 'superseded';
  const sign = async () => {
    setError(undefined);
    try {
      const challenge = await m6Api.packageSignChallenge(id);
      startM6Signature(challenge, { kind: 'package', packageId: id }, locale);
    } catch (e) {
      setError(e);
    }
  };
  const transmit = async () => {
    setError(undefined);
    setQueued(undefined);
    try {
      const r = await m6Api.transmit(id, { channel, environment });
      setGate(
        r.directModeGate.allowed
          ? t('gateOk')
          : t('gate', { missing: r.directModeGate.missing.join(', ') }),
      );
      setQueued(r.transmission.id);
      setNotice(t('queued'));
    } catch (e) {
      setError(e);
    }
  };
  const findingText = (key: string, rule: string) => {
    const k = key.replace(/^m6\.findings\./, '');
    return tf.has(k as 'generic') ? tf(k as 'generic') : `${tf('generic')} (${rule})`;
  };
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('title')} intro={t('intro')} />
      <M6Nav />
      <section aria-labelledby={`${uid}-sum`} className="flex flex-col gap-3">
        <h2 id={`${uid}-sum`} className="font-display text-xl font-semibold text-primary-strong">
          {t('summary')}
        </h2>
        <dl
          data-testid="strip"
          className="grid grid-cols-2 gap-3 rounded-md border border-border-strong p-3 text-sm md:grid-cols-4"
        >
          <div>
            <dt className="font-medium">{t('status')}</dt>
            <dd>
              <StatusPill status={p.status} />
            </dd>
          </div>
          <div>
            <dt className="font-medium">{t('dueLabel')}</dt>
            <dd>
              <Due dueAt={item?.dueAt} />
            </dd>
          </div>
          <div>
            <dt className="font-medium">{t('ownerLabel')}</dt>
            <dd>{item?.owner.role ? tb(`owners.${item.owner.role}` as 'owners.qa') : '—'}</dd>
          </div>
          <div>
            <dt className="font-medium">{t('nextLabel')}</dt>
            <dd>{item ? tb(`actions.${item.nextAction}`) : '—'}</dd>
          </div>
        </dl>
        <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
          <div>
            <dt className="font-medium">{t('version')}</dt>
            <dd>{p.packageVersion}</dd>
          </div>
          <div>
            <dt className="font-medium">{t('format')}</dt>
            <dd>{p.format ? t(`formats.${p.format}`) : '—'}</dd>
          </div>
          <div>
            <dt className="font-medium">{t('sequence')}</dt>
            <dd>{p.sequence ?? '—'}</dd>
          </div>
          <div>
            <dt className="font-medium">{t('size')}</dt>
            <dd>
              {p.totalBytes} · {t('fileCount')} : {p.fileCount}
            </dd>
          </div>
          <div className="col-span-2 md:col-span-4">
            <dt className="font-medium">{t('archiveSha')}</dt>
            <dd className="break-all font-mono text-xs">{p.archiveSha256 ?? '—'}</dd>
          </div>
          <div className="col-span-2 md:col-span-4">
            <dt className="font-medium">{t('cutoff')}</dt>
            <dd>
              {t('deemedReceipt')} : <DateTime iso={deemedReceiptPreview(new Date())} dateOnly />{' '}
              {t('deemedReceiptNote')}
            </dd>
          </div>
        </dl>
        <p className="text-sm">
          {p.repTemplateVersion ? t('repXml', { version: p.repTemplateVersion }) : t('repXmlNone')}
        </p>
      </section>

      <section aria-labelledby={`${uid}-files`} className="flex flex-col gap-2">
        <h2 id={`${uid}-files`} className="font-display text-xl font-semibold text-primary-strong">
          {t('filesTitle')}
        </h2>
        {p.files.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('noFiles')}</p>
        ) : (
          <Table data-testid="files">
            <TableCaption>{t('filesCaption')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t('path')}</TableHead>
                <TableHead scope="col">{t('pathLength')}</TableHead>
                <TableHead scope="col">{t('bytes')}</TableHead>
                <TableHead scope="col">{t('sha')}</TableHead>
                <TableHead scope="col">{t('pdf')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {p.files.map((f) => (
                <TableRow key={f.id}>
                  <TableCell className="break-all">{f.relativePath}</TableCell>
                  <TableCell>
                    <PathLength path={f.relativePath} name={f.fileName} />
                  </TableCell>
                  <TableCell>{f.bytes}</TableCell>
                  <TableCell className="break-all font-mono text-xs">
                    {shortHash(f.sha256)}
                  </TableCell>
                  <TableCell>
                    {f.pdfVersion
                      ? t('pdfInfo', {
                          version: f.pdfVersion,
                          pages: f.pageCount ?? 0,
                          bookmarks: f.hasBookmarks ? tc('yes') : tc('no'),
                          text: f.isSearchable ? tc('yes') : tc('no'),
                        })
                      : t('notPdf')}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {!locked ? (
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor={`${uid}-fmt`} className={labelClass}>
                {t('assembleFormat')}
              </label>
              <select
                id={`${uid}-fmt`}
                className={fieldClass}
                value={format}
                onChange={(e) => setFormat(e.target.value as 'non_ectd' | 'ectd')}
              >
                <option value="non_ectd">{t('formats.non_ectd')}</option>
                <option value="ectd">{t('formats.ectd')}</option>
              </select>
            </div>
            <Button type="button" onClick={() => act(() => m6Api.assemble(id, format))}>
              {t('assemble')}
            </Button>
            <Button type="button" variant="secondary" onClick={() => act(() => m6Api.validate(id))}>
              {t('validate')}
            </Button>
          </div>
        ) : null}
      </section>

      <section aria-labelledby={`${uid}-val`} className="flex flex-col gap-2">
        <h2 id={`${uid}-val`} className="font-display text-xl font-semibold text-primary-strong">
          {t('validation')}
        </h2>
        {p.latestValidationRuns.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('noRuns')}</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm" data-testid="runs">
            {p.latestValidationRuns.map((r) => (
              <li key={r.id}>
                {t('run', {
                  ruleset: r.rulesetCode,
                  version: r.rulesetVersion,
                  errors: r.errorCount,
                  warnings: r.warningCount,
                })}{' '}
                <Badge tone={r.result === 'pass' ? 'success' : 'danger'}>{r.result}</Badge>
              </li>
            ))}
          </ul>
        )}
        {p.latestValidationRuns.some((r) => r.findings.length > 0) ? (
          <Table data-testid="findings">
            <TableCaption>{t('findingsCaption')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t('rule')}</TableHead>
                <TableHead scope="col">{t('severity')}</TableHead>
                <TableHead scope="col">{t('file')}</TableHead>
                <TableHead scope="col">{t('message')}</TableHead>
                <TableHead scope="col">
                  <span className="sr-only">{t('accept')}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {p.latestValidationRuns
                .flatMap((r) => r.findings)
                .map((f) => (
                  <TableRow key={f.id}>
                    <TableCell>{f.ruleCode}</TableCell>
                    <TableCell>
                      <Badge
                        tone={
                          f.severity === 'error'
                            ? 'danger'
                            : f.severity === 'warning'
                              ? 'warning'
                              : 'info'
                        }
                      >
                        {t(`severities.${f.severity}`)}
                      </Badge>
                    </TableCell>
                    <TableCell className="break-all">{f.filePath ?? '—'}</TableCell>
                    <TableCell>{findingText(f.messageKey, f.ruleCode)}</TableCell>
                    <TableCell>
                      {f.acceptedReason ? (
                        t('accepted', { reason: f.acceptedReason })
                      ) : f.severity === 'warning' && !locked ? (
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => setAccepting(f.id)}
                        >
                          {t('accept')}
                          <span className="sr-only"> — {f.ruleCode}</span>
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        ) : null}
        {accepting ? (
          <form
            className="flex max-w-md flex-col gap-2"
            aria-label={t('accept')}
            onSubmit={(e) => {
              e.preventDefault();
              const fid = accepting;
              void act(() => m6Api.acceptFinding(id, fid, reason.trim()), tc('saved')).then(() => {
                setAccepting(undefined);
                setReason('');
              });
            }}
          >
            <label htmlFor={`${uid}-acc`} className={labelClass}>
              {t('acceptReason')}
            </label>
            <input
              id={`${uid}-acc`}
              className={fieldClass}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
            />
            <Button type="submit">{t('acceptConfirm')}</Button>
          </form>
        ) : null}
      </section>

      <section aria-labelledby={`${uid}-sign`} className="flex flex-col gap-2">
        <h2 id={`${uid}-sign`} className="font-display text-xl font-semibold text-primary-strong">
          {t('sign')}
        </h2>
        {p.status === 'validated' ? (
          <>
            <p className="text-sm">{t('signHint')}</p>
            <div>
              <Button type="button" onClick={sign}>
                {t('sign')}
              </Button>
            </div>
          </>
        ) : null}
        {p.status === 'signed' ? <Notice>{t('signed')}</Notice> : null}
      </section>

      {p.status === 'signed' ? (
        <section aria-labelledby={`${uid}-send`} className="flex flex-col gap-3">
          <h2 id={`${uid}-send`} className="font-display text-xl font-semibold text-primary-strong">
            {t('transmit')}
          </h2>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor={`${uid}-ch`} className={labelClass}>
                {t('channel')}
              </label>
              <select
                id={`${uid}-ch`}
                className={fieldClass}
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
              >
                {SUBMISSION_CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {channelLabel(c)}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor={`${uid}-env`} className={labelClass}>
                {t('environment')}
              </label>
              <select
                id={`${uid}-env`}
                className={fieldClass}
                value={environment}
                onChange={(e) => setEnvironment(e.target.value)}
              >
                {M6_ENVIRONMENTS.map((e) => (
                  <option key={e} value={e}>
                    {t(`envs.${e}`)}
                  </option>
                ))}
              </select>
            </div>
            <Button type="button" onClick={transmit}>
              {t('transmit')}
            </Button>
          </div>
          {gate ? <p className="text-sm">{gate}</p> : null}
          {queued ? (
            <Link
              className="font-semibold text-primary-strong underline"
              href={`/submissions/transmissions/${queued}`}
            >
              {t('openTransmission')}
            </Link>
          ) : null}
          <p className="flex gap-4 text-sm">
            {M6_ARCHIVE_FORMATS.map((f) => (
              <a
                key={f}
                className="font-semibold text-primary-strong underline"
                href={m6Api.downloadUrl(id, f)}
              >
                {t('download')} {t(f)}
              </a>
            ))}
          </p>
        </section>
      ) : null}
      {notice ? <Notice>{notice}</Notice> : null}
      {error ? <ErrorAlert error={error} /> : null}
    </div>
  );
}
