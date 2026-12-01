'use client';

import { SUBMISSION_CHANNELS } from '@biovigil/contracts';
import { M6_PROOF_KINDS, M6_TERMINAL_TRANSMISSION_STATUSES } from '@biovigil/contracts/m6';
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
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { m6Api, type M6TransmissionDetail } from '../../_lib/api-client';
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
  useAuthorityLabel,
  useChannelLabel,
} from '../../_components/common';

/** États après lesquels un repli est refusé (aucun renvoi après le MDN, REQ-M6-011). */
const NO_FALLBACK = [
  'mdn_received',
  'gateway_ack',
  'hc_receipt_received',
  'hc_validation_failed',
  'accepted',
  'rejected',
  'cancelled',
  'manual_recorded',
];

/** Étapes de la chronologie, dans l'ordre (mise en file → ACK Receipt de Santé Canada). */
export function timelineSteps(d: M6TransmissionDetail) {
  const t = d.transmission;
  const ack = (type: string) => d.acknowledgements.find((a) => a.type === type);
  const reached = (statuses: string[]) => statuses.includes(t.status);
  const mdn = ack('as2_mdn');
  const fda = ack('fda_ack');
  const hc = ack('hc_ack_receipt');
  return [
    { key: 'queued', at: t.queuedAt as string | undefined, done: true },
    { key: 'sent', at: t.sentAt, done: Boolean(t.sentAt) },
    {
      key: 'mdn',
      at: mdn?.receivedAt,
      done:
        Boolean(mdn) || reached(['mdn_received', 'gateway_ack', 'hc_receipt_received', 'accepted']),
    },
    {
      key: 'gateway',
      at: fda?.receivedAt,
      done: Boolean(fda) || reached(['gateway_ack', 'hc_receipt_received', 'accepted']),
    },
    {
      key: 'hc',
      at: hc?.officialTimestamp ?? t.hcOfficialReceiptAt,
      done: Boolean(hc) || Boolean(t.hcOfficialReceiptAt),
    },
  ];
}

/** Écran « Détail d'une transmission » : chronologie, preuves, envoi assisté, annulation, repli. */
export function TransmissionDetail({ id }: { id: string }) {
  const t = useTranslations('m6.transmissions');
  const ta = useTranslations('m6.assist');
  const tb = useTranslations('m6.board');
  const tc = useTranslations('m6.common');
  const uid = useId();
  const authorityLabel = useAuthorityLabel();
  const channelLabel = useChannelLabel();
  const detail = useApi(() => m6Api.transmission(id), [id]);
  const board = useApi(() => m6Api.board('transmissions'), []);
  const manual = detail.data?.transmission.status === 'manual_pending';
  const assistance = useApi(
    () => (manual ? m6Api.assistance(id) : Promise.resolve(undefined)),
    [id, manual],
  );
  const [proofKind, setProofKind] = useState<string>('portal_confirmation_pdf');
  const [confirmation, setConfirmation] = useState('');
  const [sentAt, setSentAt] = useState(() => new Date().toISOString().slice(0, 16));
  const [file, setFile] = useState<File>();
  const [reason, setReason] = useState('');
  const [fallbackChannel, setFallbackChannel] = useState('email');
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState<unknown>();
  if (detail.loading) return <Loading />;
  if (detail.error || !detail.data) return <ErrorAlert error={detail.error} />;
  const d = detail.data;
  const tr = d.transmission;
  const item = board.data?.items.find((i) => i.id === id);
  const open = !M6_TERMINAL_TRANSMISSION_STATUSES.includes(tr.status) && tr.status !== 'cancelled';
  const act = async (fn: () => Promise<unknown>, message: string) => {
    setError(undefined);
    setNotice(undefined);
    try {
      await fn();
      setNotice(message);
      setReason('');
      detail.reload();
      board.reload();
    } catch (e) {
      setError(e);
    }
  };
  const record = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    await act(async () => {
      const stored = await m6Api.uploadFile(file);
      await m6Api.recordManual(id, {
        sentAt: new Date(sentAt).toISOString(),
        proofs: [
          {
            kind: proofKind,
            file: stored,
            ...(confirmation.trim() ? { confirmationNumber: confirmation.trim() } : {}),
          },
        ],
      });
    }, t('recorded'));
  };
  const a = assistance.data;
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('detailTitle')} intro={`${channelLabel(tr.channel)} · ${tr.id}`} />
      <M6Nav current="transmissions" />
      <dl
        data-testid="strip"
        className="grid grid-cols-2 gap-3 rounded-md border border-border-strong p-3 text-sm md:grid-cols-4"
      >
        <div>
          <dt className="font-medium">{tb('status')}</dt>
          <dd>
            <StatusPill status={tr.status} />
          </dd>
        </div>
        <div>
          <dt className="font-medium">{tb('due')}</dt>
          <dd>
            <Due dueAt={item?.dueAt} />
          </dd>
        </div>
        <div>
          <dt className="font-medium">{tb('owner')}</dt>
          <dd>{item?.owner.role ? tb(`owners.${item.owner.role}` as 'owners.qa') : '—'}</dd>
        </div>
        <div>
          <dt className="font-medium">{tb('nextAction')}</dt>
          <dd>{item ? tb(`actions.${item.nextAction}`) : '—'}</dd>
        </div>
        <div>
          <dt className="font-medium">{t('mode')}</dt>
          <dd>{t(`modes.${tr.mode}`)}</dd>
        </div>
        <div>
          <dt className="font-medium">{t('attempt')}</dt>
          <dd>{tr.attempt}</dd>
        </div>
        <div>
          <dt className="font-medium">{t('upstream')}</dt>
          <dd>{d.upstreamDeadlineId ?? t('none')}</dd>
        </div>
        <div>
          <dt className="font-medium">{t('fallbackOf')}</dt>
          <dd>{tr.fallbackOfId ?? t('none')}</dd>
        </div>
        {item?.authority ? (
          <div>
            <dt className="font-medium">{t('authority')}</dt>
            <dd>{authorityLabel(item.authority)}</dd>
          </div>
        ) : null}
      </dl>

      <section aria-labelledby={`${uid}-tl`} className="flex flex-col gap-2">
        <h2 id={`${uid}-tl`} className="font-display text-xl font-semibold text-primary-strong">
          {t('timeline')}
        </h2>
        <ol aria-label={t('timelineLabel')} className="flex flex-col gap-2" data-testid="timeline">
          {timelineSteps(d).map((s) => (
            <li
              key={s.key}
              className="flex flex-wrap items-center gap-2 text-sm"
              data-done={s.done}
            >
              <span className="font-medium">{t(`steps.${s.key}` as 'steps.queued')}</span>
              <span>{s.done ? t('stepDone') : t('stepPending')}</span>
              {s.at ? <DateTime iso={s.at} /> : null}
              {s.key === 'gateway' && tr.coreId ? <code>{tr.coreId}</code> : null}
            </li>
          ))}
        </ol>
        {tr.deemedReceiptDate ? (
          <p className="text-sm">
            {t('receipt')} : <DateTime iso={tr.hcOfficialReceiptAt} /> ({tr.deemedReceiptDate})
          </p>
        ) : null}
        {['sent_awaiting_mdn', 'mdn_received', 'gateway_ack'].includes(tr.status) ? (
          <p className="text-sm">{t('noResend')}</p>
        ) : null}
      </section>

      <section aria-labelledby={`${uid}-acks`} className="flex flex-col gap-2">
        <h2 id={`${uid}-acks`} className="font-display text-xl font-semibold text-primary-strong">
          {t('acks')}
        </h2>
        <Table data-testid="acks">
          <TableCaption>{t('acks')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('proofKind')}</TableHead>
              <TableHead scope="col">{t('ackReceived')}</TableHead>
              <TableHead scope="col">{t('ackMatch')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {d.acknowledgements.map((x) => (
              <TableRow key={x.id}>
                <TableCell>{t(`ackTypes.${x.type}`)}</TableCell>
                <TableCell>
                  <DateTime iso={x.receivedAt} />
                </TableCell>
                <TableCell>{x.matchMethod ?? '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>

      <section aria-labelledby={`${uid}-proofs`} className="flex flex-col gap-2">
        <h2 id={`${uid}-proofs`} className="font-display text-xl font-semibold text-primary-strong">
          {t('proofs')}
        </h2>
        <Table data-testid="proofs">
          <TableCaption>{t('proofs')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('proofKind')}</TableHead>
              <TableHead scope="col">{t('confirmationNumber')}</TableHead>
              <TableHead scope="col">{t('ackReceived')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {d.proofs.map((x) => (
              <TableRow key={x.id}>
                <TableCell>{t(`proofKinds.${x.kind}`)}</TableCell>
                <TableCell>{x.confirmationNumber ?? '—'}</TableCell>
                <TableCell>
                  <DateTime iso={x.capturedAt} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>

      {a ? (
        <section
          aria-labelledby={`${uid}-as`}
          className="flex flex-col gap-3"
          data-testid="assistance"
        >
          <h2 id={`${uid}-as`} className="font-display text-xl font-semibold text-primary-strong">
            {t('assistance')}
          </h2>
          <p className="text-sm">
            {t('recipients')} :{' '}
            {a.recipients.length > 0 ? a.recipients.join(', ') : t('recipientsNone')}
          </p>
          {a.portalUrl ? (
            <p className="text-sm">
              {t('portalUrl')} :{' '}
              <a
                className="font-semibold text-primary-strong underline"
                href={a.portalUrl}
                rel="noreferrer noopener"
              >
                {a.portalUrl}
              </a>
            </p>
          ) : null}
          {a.proofDueAt ? (
            <p className="text-sm">
              {t('proofDue')} : <Due dueAt={a.proofDueAt} />
            </p>
          ) : null}
          <p className="text-sm">{t('automated', { value: a.automated ? tc('yes') : tc('no') })}</p>
          <h3 className="font-medium">{t('checklist')}</h3>
          <ul className="flex flex-col gap-1 text-sm">
            {a.checklist.map((c) => (
              <li key={c.key}>
                <span aria-hidden="true">{c.done ? '☑' : '☐'}</span> {ta(c.key as 'open_portal')}{' '}
                <span className="sr-only">{c.done ? t('stepDone') : t('stepPending')}</span>
              </li>
            ))}
          </ul>
          <form onSubmit={record} className="flex max-w-lg flex-col gap-3" aria-label={t('record')}>
            <h3 className="font-medium">{t('record')}</h3>
            <div className="flex flex-col gap-1">
              <label htmlFor={`${uid}-pk`} className={labelClass}>
                {t('proofType')}
              </label>
              <select
                id={`${uid}-pk`}
                className={fieldClass}
                value={proofKind}
                onChange={(e) => setProofKind(e.target.value)}
              >
                {a.acceptedProofKinds.length > 0
                  ? a.acceptedProofKinds.map((k) => (
                      <option key={k} value={k}>
                        {t(`proofKinds.${k}`)}
                      </option>
                    ))
                  : M6_PROOF_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {t(`proofKinds.${k}`)}
                      </option>
                    ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor={`${uid}-file`} className={labelClass}>
                {t('proofFile')}
              </label>
              <input
                id={`${uid}-file`}
                type="file"
                className={fieldClass}
                onChange={(e) => setFile(e.target.files?.[0])}
                required
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor={`${uid}-cn`} className={labelClass}>
                {t('confirmationInput')}
              </label>
              <input
                id={`${uid}-cn`}
                className={fieldClass}
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor={`${uid}-sa`} className={labelClass}>
                {t('sentAtInput')}
              </label>
              <input
                id={`${uid}-sa`}
                type="datetime-local"
                className={fieldClass}
                value={sentAt}
                onChange={(e) => setSentAt(e.target.value)}
                required
              />
            </div>
            <Button type="submit">{t('record')}</Button>
          </form>
        </section>
      ) : null}

      {open ? (
        <section aria-labelledby={`${uid}-act`} className="flex flex-col gap-4">
          <h2 id={`${uid}-act`} className="font-display text-xl font-semibold text-primary-strong">
            {t('actions')}
          </h2>
          <div className="flex max-w-lg flex-col gap-1">
            <label htmlFor={`${uid}-reason`} className={labelClass}>
              {tc('reason')}
            </label>
            <input
              id={`${uid}-reason`}
              className={fieldClass}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <Button
              type="button"
              variant="secondary"
              disabled={!reason.trim()}
              onClick={() => act(() => m6Api.cancel(id, reason.trim()), t('cancelled'))}
            >
              {t('cancel')}
            </Button>
            {!NO_FALLBACK.includes(tr.status) ? (
              <>
                <div className="flex flex-col gap-1">
                  <label htmlFor={`${uid}-fb`} className={labelClass}>
                    {t('fallbackChannel')}
                  </label>
                  <select
                    id={`${uid}-fb`}
                    className={fieldClass}
                    value={fallbackChannel}
                    onChange={(e) => setFallbackChannel(e.target.value)}
                  >
                    {SUBMISSION_CHANNELS.filter((c) => c !== tr.channel).map((c) => (
                      <option key={c} value={c}>
                        {channelLabel(c)}
                      </option>
                    ))}
                  </select>
                </div>
                <Button
                  type="button"
                  disabled={!reason.trim()}
                  onClick={() =>
                    act(
                      () => m6Api.fallback(id, { channel: fallbackChannel, reason: reason.trim() }),
                      t('fallbackStarted'),
                    )
                  }
                >
                  {t('fallback')}
                </Button>
              </>
            ) : null}
          </div>
        </section>
      ) : null}
      {notice ? <Notice>{notice}</Notice> : null}
      {error ? <ErrorAlert error={error} /> : null}
    </div>
  );
}
