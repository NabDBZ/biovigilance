'use client';

import {
  M5_ALERT_DECISIONS,
  M5_SEVERITIES,
  M5_WATCH_KINDS,
  M5_WATCH_ROLES,
  type M5Severity,
} from '@biovigil/contracts/m5';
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
import { m5Api, type M5Alert } from '../../_lib/api-client';
import {
  ErrorAlert,
  Loading,
  PageHeader,
  Pill,
  useApi,
  useFormatDate,
} from '../../_components/common';
import { M5Nav } from '../../_components/m5-nav';

/** Ton d'une gravité. */
export function severityTone(s: M5Severity): BadgeTone {
  return s === 'critical'
    ? 'danger'
    : s === 'high'
      ? 'warning'
      : s === 'medium'
        ? 'info'
        : 'neutral';
}

const field =
  'min-h-11 rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-foreground hover:border-primary focus-visible:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';

/** Écran E7 « Veille concurrentielle par molécule ». */
export function WatchScreen() {
  const t = useTranslations('m5.watch');
  const tk = useTranslations('m5.watchKinds');
  const tr = useTranslations('m5.watchRoles');
  const tc = useTranslations('m5.common2');
  const fmt = useFormatDate();
  const uid = useId();
  const [ingredient, setIngredient] = useState('');
  const [applied, setApplied] = useState<string>();
  const list = useApi(() => m5Api.watchlist(), []);
  const products = useApi(() => m5Api.watchProducts(applied), [applied]);
  const [form, setForm] = useState({
    kind: 'ingredient',
    value: '',
    label: '',
    role: 'our_molecule',
  });
  const [status, setStatus] = useState<string>();
  const [error, setError] = useState<unknown>();
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <PageHeader title={t('title')} intro={t('intro')} />
      <M5Nav current="watch" />
      {list.loading ? <Loading /> : null}
      {list.error ? <ErrorAlert error={list.error} /> : null}
      {list.data ? (
        <Table data-testid="watchlist">
          <TableCaption>{t('watchlistCaption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('label')}</TableHead>
              <TableHead scope="col">{t('kind')}</TableHead>
              <TableHead scope="col">{t('value')}</TableHead>
              <TableHead scope="col">{t('role')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.data.items.map((w) => (
              <TableRow key={w.id}>
                <TableHead scope="row">{w.label}</TableHead>
                <TableCell>{tk(w.kind)}</TableCell>
                <TableCell>{w.value}</TableCell>
                <TableCell>{tr(w.role)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
      <form
        className="flex flex-col gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(undefined);
          try {
            await m5Api.addWatch(form);
            setStatus(t('added'));
            list.reload();
          } catch (err) {
            setError(err);
          }
        }}
      >
        <fieldset className="grid grid-cols-1 gap-2 md:grid-cols-4">
          <legend className="font-medium">{t('addLegend')}</legend>
          <label className="flex flex-col text-sm">
            {t('kind')}
            <select
              className={field}
              value={form.kind}
              onChange={(e) => setForm({ ...form, kind: e.target.value })}
            >
              {M5_WATCH_KINDS.map((k) => (
                <option key={k} value={k}>
                  {tk(k)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col text-sm">
            {t('value')}
            <input
              required
              className={field}
              value={form.value}
              onChange={(e) => setForm({ ...form, value: e.target.value })}
            />
          </label>
          <label className="flex flex-col text-sm">
            {t('label')}
            <input
              required
              className={field}
              value={form.label}
              onChange={(e) => setForm({ ...form, label: e.target.value })}
            />
          </label>
          <label className="flex flex-col text-sm">
            {t('role')}
            <select
              className={field}
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            >
              {M5_WATCH_ROLES.map((r) => (
                <option key={r} value={r}>
                  {tr(r)}
                </option>
              ))}
            </select>
          </label>
        </fieldset>
        <Button type="submit">{t('add')}</Button>
      </form>
      {status ? <p role="status">{status}</p> : null}
      {error ? <ErrorAlert error={error} /> : null}
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setApplied(ingredient || undefined);
        }}
      >
        <label htmlFor={`${uid}-ing`} className="flex flex-col text-sm">
          {t('ingredient')}
          <input
            id={`${uid}-ing`}
            className={field}
            value={ingredient}
            onChange={(e) => setIngredient(e.target.value)}
          />
        </label>
        <Button type="submit" variant="secondary">
          {t('filter')}
        </Button>
      </form>
      {products.data ? (
        <Table data-testid="products">
          <TableCaption>{t('productsCaption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('brand')}</TableHead>
              <TableHead scope="col">{t('din')}</TableHead>
              <TableHead scope="col">{t('company')}</TableHead>
              <TableHead scope="col">{t('status')}</TableHead>
              <TableHead scope="col">{t('lastSeen')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {products.data.items.map((p) => (
              <TableRow key={p.drugCode}>
                <TableHead scope="row">{p.brandName}</TableHead>
                <TableCell>{p.din ?? tc('none')}</TableCell>
                <TableCell>{p.companyName}</TableCell>
                <TableCell>{p.status}</TableCell>
                <TableCell>{fmt(p.lastSeenAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
    </div>
  );
}

function TriageForm({ alert, onDone }: { alert: M5Alert; onDone: (msg: string) => void }) {
  const t = useTranslations('m5.alerts');
  const td = useTranslations('m5.decisions');
  const tc = useTranslations('m5.common2');
  const uid = useId();
  const [decision, setDecision] = useState<string>('actionable');
  const [reason, setReason] = useState('');
  const [createTask, setCreateTask] = useState(false);
  const [error, setError] = useState<unknown>();
  return (
    <form
      className="flex flex-col gap-1"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(undefined);
        try {
          await m5Api.triage(alert.id, {
            decision,
            ...(reason ? { reason } : {}),
            createTask,
          });
          onDone(t('done'));
        } catch (err) {
          setError(err);
        }
      }}
    >
      <fieldset className="flex flex-wrap items-end gap-2">
        <legend className="sr-only">{t('triageLegend', { title: alert.title })}</legend>
        <label htmlFor={`${uid}-d`} className="flex flex-col text-xs">
          {t('decision')}
          <select
            id={`${uid}-d`}
            className={field}
            value={decision}
            onChange={(e) => setDecision(e.target.value)}
          >
            {M5_ALERT_DECISIONS.map((d) => (
              <option key={d} value={d}>
                {td(d)}
              </option>
            ))}
          </select>
        </label>
        <label htmlFor={`${uid}-r`} className="flex flex-col text-xs">
          {tc('reason')}
          <input
            id={`${uid}-r`}
            className={field}
            required={decision === 'dismissed'}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <label className="flex items-center gap-1 text-xs">
          <input
            type="checkbox"
            checked={createTask}
            onChange={(e) => setCreateTask(e.target.checked)}
          />
          {t('createTask')}
        </label>
        <Button type="submit" size="sm">
          {t('triage')}
        </Button>
      </fieldset>
      {error ? <ErrorAlert error={error} /> : null}
    </form>
  );
}

/** Écran E8 « Boîte d'alertes » : file par gravité, triage. */
export function AlertsScreen() {
  const t = useTranslations('m5.alerts');
  const tsv = useTranslations('m5.severities');
  const tst = useTranslations('m5.alertStatuses');
  const tty = useTranslations('m5.alertTypes');
  const fmt = useFormatDate();
  const uid = useId();
  const [severity, setSeverity] = useState<string>('');
  const alerts = useApi(() => m5Api.alerts(severity || undefined), [severity]);
  const [status, setStatus] = useState<string>();
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('title')} intro={t('intro')} />
      <M5Nav current="alerts" />
      <label htmlFor={`${uid}-sev`} className="flex w-56 flex-col text-sm">
        {t('filter')}
        <select
          id={`${uid}-sev`}
          className={field}
          value={severity}
          onChange={(e) => setSeverity(e.target.value)}
        >
          <option value="">{t('all')}</option>
          {M5_SEVERITIES.map((s) => (
            <option key={s} value={s}>
              {tsv(s)}
            </option>
          ))}
        </select>
      </label>
      {status ? <p role="status">{status}</p> : null}
      {alerts.loading ? <Loading /> : null}
      {alerts.error ? <ErrorAlert error={alerts.error} /> : null}
      {alerts.data ? (
        <Table data-testid="alerts">
          <TableCaption>{t('caption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('summary')}</TableHead>
              <TableHead scope="col">{t('severity')}</TableHead>
              <TableHead scope="col">{t('type')}</TableHead>
              <TableHead scope="col">{t('status')}</TableHead>
              <TableHead scope="col">{t('due')}</TableHead>
              <TableHead scope="col">{t('triage')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {alerts.data.items.map((a) => (
              <TableRow key={a.id}>
                <TableHead scope="row">
                  <span className="font-medium">{a.title}</span>
                  <span className="block text-xs text-muted-foreground">{a.summary}</span>
                </TableHead>
                <TableCell>
                  <Pill tone={severityTone(a.severity)}>{tsv(a.severity)}</Pill>
                </TableCell>
                <TableCell>{tty(a.type)}</TableCell>
                <TableCell>{tst(a.status)}</TableCell>
                <TableCell>{fmt(a.triageDueAt)}</TableCell>
                <TableCell>
                  {a.status === 'new' ? (
                    <TriageForm
                      alert={a}
                      onDone={(m) => {
                        setStatus(m);
                        alerts.reload();
                      }}
                    />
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
