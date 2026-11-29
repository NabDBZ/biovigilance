'use client';

import { Button } from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { useSession } from '../../_shell/session';
import { AuditFiltersForm } from '../../audit/_components/audit-screen';
import { AuditEventsTable } from '../../audit/_components/audit-timeline';
import { ErrorAlert, Loading, useApi, useDateTime } from '../../documents/_components/common';
import { fieldClass, labelClass } from '../../documents/_components/form';
import { auditApi, type AuditFilters, type InspectionSession } from '../../audit/_lib/audit-api';

function SessionList({ sessions }: { sessions: readonly InspectionSession[] }) {
  const t = useTranslations('core.inspection');
  const format = useDateTime();
  if (sessions.length === 0) return <p className="text-sm text-muted-foreground">{t('empty')}</p>;
  return (
    <ul className="flex flex-col gap-2" data-testid="inspection-sessions">
      {sessions.map((s) => (
        <li key={s.id} className="rounded-lg border border-border p-3 text-sm">
          <Link
            href={`/inspection/${s.id}`}
            className="font-semibold text-primary-strong underline"
          >
            {s.authority}
          </Link>
          <p className="text-muted-foreground">
            {t('window', { from: format(s.startsAt), to: format(s.endsAt) })}
            {' · '}
            {s.closedAt ? t('closed') : t('open')}
            {' · '}
            {t('itemsCount', { count: s.itemsProvided.length })}
          </p>
        </li>
      ))}
    </ul>
  );
}

/** Espace inspecteur : sessions (gestion) ou mes sessions (inspecteur). */
export function InspectionHome() {
  const t = useTranslations('core.inspection');
  const id = useId();
  const { state } = useSession();
  const perms = state.status === 'ready' ? state.permissions : new Set<string>();
  const canManage = perms.has('core.inspection.manage');
  const sessions = useApi(
    async () => (canManage ? (await auditApi.sessions()).items : auditApi.mySessions()),
    [canManage],
  );
  const [form, setForm] = useState({ authority: '', inspectors: '', from: '', to: '' });
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState('');
  const open = async (e: FormEvent) => {
    e.preventDefault();
    setError(undefined);
    try {
      await auditApi.openSession({
        authority: form.authority,
        inspectorUserIds: form.inspectors
          .split(/[\s,]+/)
          .map((x) => x.trim())
          .filter(Boolean),
        startsAt: new Date(form.from).toISOString(),
        endsAt: new Date(form.to).toISOString(),
      });
      setNotice(t('opened'));
      sessions.reload();
    } catch (err) {
      setError(err);
    }
  };
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground">
          {canManage ? t('introManage') : t('introInspector')}
        </p>
      </div>
      <p role="status" className="text-sm text-success empty:hidden">
        {notice}
      </p>
      {error ? <ErrorAlert error={error} /> : null}
      <section aria-labelledby={`${id}-list`} className="flex flex-col gap-2">
        <h2 id={`${id}-list`} className="text-lg font-semibold">
          {canManage ? t('sessions') : t('mySessions')}
        </h2>
        {sessions.loading && !sessions.data ? <Loading /> : null}
        {sessions.error ? <ErrorAlert error={sessions.error} /> : null}
        {sessions.data ? <SessionList sessions={sessions.data} /> : null}
      </section>
      {canManage ? (
        <section aria-labelledby={`${id}-open`} className="rounded-lg border border-border p-4">
          <h2 id={`${id}-open`} className="text-lg font-semibold">
            {t('openTitle')}
          </h2>
          <form onSubmit={open} className="mt-3 grid gap-3 sm:grid-cols-2">
            {(
              [
                ['authority', 'text'],
                ['inspectors', 'text'],
                ['from', 'datetime-local'],
                ['to', 'datetime-local'],
              ] as const
            ).map(([k, type]) => (
              <div key={k} className="flex flex-col gap-1">
                <label htmlFor={`${id}-${k}`} className={labelClass}>
                  {t(`form.${k}`)}
                </label>
                <input
                  id={`${id}-${k}`}
                  type={type}
                  required
                  className={fieldClass}
                  value={form[k]}
                  onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))}
                />
              </div>
            ))}
            <div>
              <Button type="submit" data-testid="open-session">
                {t('openButton')}
              </Button>
            </div>
          </form>
        </section>
      ) : null}
    </div>
  );
}

/** Session d'inspection : éléments remis, export de la piste d'audit, clôture. */
export function InspectionSessionScreen({ id }: { id: string }) {
  const t = useTranslations('core.inspection');
  const uid = useId();
  const format = useDateTime();
  const { state } = useSession();
  const perms = state.status === 'ready' ? state.permissions : new Set<string>();
  const session = useApi(() => auditApi.session(id), [id]);
  const [filters, setFilters] = useState<AuditFilters>({});
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof auditApi.events>>>();
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState('');
  const run = async (fn: () => Promise<void>) => {
    setError(undefined);
    try {
      await fn();
    } catch (e) {
      setError(e);
    }
  };
  if (session.error) return <ErrorAlert error={session.error} />;
  if (!session.data) return <Loading />;
  const s = session.data;
  const open = !s.closedAt;
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <nav aria-label={t('breadcrumb')}>
        <Link href="/inspection" className="text-sm text-primary-strong underline">
          {t('back')}
        </Link>
      </nav>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{s.authority}</h1>
        <p className="text-muted-foreground">
          {t('window', { from: format(s.startsAt), to: format(s.endsAt) })}
          {' · '}
          {open ? t('open') : t('closed')}
        </p>
        <p className="text-sm text-muted-foreground">{t('readOnly')}</p>
      </div>
      <p role="status" className="text-sm text-success empty:hidden">
        {notice}
      </p>
      {error ? <ErrorAlert error={error} /> : null}
      <section aria-labelledby={`${uid}-items`} className="flex flex-col gap-2">
        <h2 id={`${uid}-items`} className="text-lg font-semibold">
          {t('items')}
        </h2>
        {s.itemsProvided.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('noItems')}</p>
        ) : (
          <ol className="flex flex-col gap-1 text-sm" data-testid="items-provided">
            {s.itemsProvided.map((i, n) => (
              <li key={`${i.at}-${n}`}>
                {i.exportId
                  ? t('itemExport', { id: i.exportId, at: format(i.at) })
                  : t('itemVersion', { id: i.documentVersionId ?? '', at: format(i.at) })}
              </li>
            ))}
          </ol>
        )}
      </section>
      {perms.has('core.audit.read') ? (
        <section aria-labelledby={`${uid}-audit`} className="flex flex-col gap-3">
          <h2 id={`${uid}-audit`} className="text-lg font-semibold">
            {t('auditTitle')}
          </h2>
          <AuditFiltersForm
            value={filters}
            onSubmit={(f) => {
              setFilters(f);
              void run(async () => setPreview(await auditApi.events(f)));
            }}
          />
          {preview ? <AuditEventsTable events={preview.items} caption={t('auditCaption')} /> : null}
          {open && perms.has('core.audit.export') ? (
            <div className="flex flex-wrap gap-2">
              {(['csv', 'jsonl'] as const).map((fmt) => (
                <Button
                  key={fmt}
                  variant="secondary"
                  data-testid={`session-export-${fmt}`}
                  onClick={() =>
                    void run(async () => {
                      const r = await auditApi.sessionExport(id, filters, fmt);
                      setNotice(t('exported', { id: r.exportId }));
                      session.reload();
                    })
                  }
                >
                  {t('exportButton', { format: fmt.toUpperCase() })}
                </Button>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}
      {open && perms.has('core.inspection.manage') ? (
        <div>
          <Button
            variant="danger"
            onClick={() =>
              void run(async () => {
                await auditApi.closeSession(id);
                setNotice(t('closedNotice'));
                session.reload();
              })
            }
          >
            {t('close')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
