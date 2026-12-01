'use client';

import {
  Badge,
  Button,
  buttonClasses,
  Callout,
  EmptyState,
  FormField,
  ICON_PROPS,
  PageHeader,
  Section,
} from '@biovigil/ui';
import {
  ArrowLeft,
  ArrowRight,
  CalendarRange,
  Download,
  Eye,
  FileStack,
  Landmark,
  Lock,
  PackageOpen,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { useSession } from '../../_shell/session';
import { AuditFiltersForm } from '../../audit/_components/audit-screen';
import { AuditEventsTable } from '../../audit/_components/audit-timeline';
import {
  ErrorAlert,
  Loading,
  SuccessNotice,
  useApi,
  useDateTime,
} from '../../documents/_components/common';
import { fieldClass } from '../../documents/_components/form';
import { auditApi, type AuditFilters, type InspectionSession } from '../../audit/_lib/audit-api';

function SessionList({ sessions }: { sessions: readonly InspectionSession[] }) {
  const t = useTranslations('core.inspection');
  const format = useDateTime();
  if (sessions.length === 0)
    return <EmptyState illustration="folder" title={t('empty')} description={t('emptyHint')} />;
  return (
    <ul className="grid grid-cols-1 gap-3 md:grid-cols-2" data-testid="inspection-sessions">
      {sessions.map((s) => (
        <li key={s.id}>
          <Link
            href={`/inspection/${s.id}`}
            className="group flex h-full items-start gap-4 rounded-lg border border-border bg-surface p-4 text-foreground no-underline shadow-card transition-[box-shadow,transform,border-color] duration-200 hover:-translate-y-px hover:border-primary/40 hover:shadow-raised"
          >
            <span
              aria-hidden="true"
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary-strong"
            >
              <Landmark {...ICON_PROPS} className="size-5" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className="font-display text-lg font-semibold text-primary-strong group-hover:underline">
                {s.authority}
              </span>
              <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <CalendarRange {...ICON_PROPS} className="size-4" />
                {t('window', { from: format(s.startsAt), to: format(s.endsAt) })}
              </span>
              <span className="flex flex-wrap gap-2">
                <Badge tone={s.closedAt ? 'neutral' : 'success'} icon>
                  {s.closedAt ? t('closed') : t('open')}
                </Badge>
                <Badge tone="info">{t('itemsCount', { count: s.itemsProvided.length })}</Badge>
              </span>
            </span>
            <ArrowRight {...ICON_PROPS} className="size-5 shrink-0 text-primary" />
          </Link>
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
      <PageHeader
        title={t('title')}
        description={canManage ? t('introManage') : t('introInspector')}
      />
      <SuccessNotice>{notice}</SuccessNotice>
      {error ? <ErrorAlert error={error} /> : null}
      <section aria-labelledby={`${id}-list`} className="flex flex-col gap-2">
        <h2 id={`${id}-list`} className="font-display text-xl font-semibold text-primary-strong">
          {canManage ? t('sessions') : t('mySessions')}
        </h2>
        {sessions.loading && !sessions.data ? <Loading /> : null}
        {sessions.error ? <ErrorAlert error={sessions.error} /> : null}
        {sessions.data ? <SessionList sessions={sessions.data} /> : null}
      </section>
      {canManage ? (
        <Section
          id={`${id}-open`}
          title={t('openTitle')}
          description={t('openHint')}
          icon={<PackageOpen {...ICON_PROPS} />}
        >
          <form onSubmit={open} className="grid gap-4 sm:grid-cols-2">
            {(
              [
                ['authority', 'text'],
                ['inspectors', 'text'],
                ['from', 'datetime-local'],
                ['to', 'datetime-local'],
              ] as const
            ).map(([k, type]) => (
              <FormField key={k} id={`${id}-${k}`} label={t(`form.${k}`)}>
                <input
                  id={`${id}-${k}`}
                  type={type}
                  required
                  className={fieldClass}
                  value={form[k]}
                  onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))}
                />
              </FormField>
            ))}
            <div className="sm:col-span-2">
              <Button type="submit" data-testid="open-session">
                <PackageOpen {...ICON_PROPS} />
                {t('openButton')}
              </Button>
            </div>
          </form>
        </Section>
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
        <Link href="/inspection" className={buttonClasses('ghost', 'sm', '-ml-3')}>
          <ArrowLeft {...ICON_PROPS} />
          {t('back')}
        </Link>
      </nav>
      <PageHeader
        eyebrow={t('sessionEyebrow')}
        title={s.authority}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-2 text-base">
            <span>{t('window', { from: format(s.startsAt), to: format(s.endsAt) })}</span>
            <Badge tone={open ? 'success' : 'neutral'} icon>
              {open ? t('open') : t('closed')}
            </Badge>
          </span>
        }
      />
      <Callout tone="info" icon={<Eye {...ICON_PROPS} />}>
        {t('readOnly')}
      </Callout>
      <SuccessNotice>{notice}</SuccessNotice>
      {error ? <ErrorAlert error={error} /> : null}
      <Section id={`${uid}-items`} title={t('items')} icon={<FileStack {...ICON_PROPS} />}>
        {s.itemsProvided.length === 0 ? (
          <EmptyState size="compact" title={t('noItems')} />
        ) : (
          <ol className="flex flex-col divide-y divide-border" data-testid="items-provided">
            {s.itemsProvided.map((i, n) => (
              <li key={`${i.at}-${n}`} className="py-2">
                {i.exportId
                  ? t('itemExport', { id: i.exportId, at: format(i.at) })
                  : t('itemVersion', { id: i.documentVersionId ?? '', at: format(i.at) })}
              </li>
            ))}
          </ol>
        )}
      </Section>
      {perms.has('core.audit.read') ? (
        <section aria-labelledby={`${uid}-audit`} className="flex flex-col gap-3">
          <h2
            id={`${uid}-audit`}
            className="font-display text-xl font-semibold text-primary-strong"
          >
            {t('auditTitle')}
          </h2>
          <div className="rounded-lg border border-border bg-sunken/60 p-4 sm:p-5">
            <AuditFiltersForm
              value={filters}
              onSubmit={(f) => {
                setFilters(f);
                void run(async () => setPreview(await auditApi.events(f)));
              }}
            />
          </div>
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
                  <Download {...ICON_PROPS} />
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
            <Lock {...ICON_PROPS} />
            {t('close')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
