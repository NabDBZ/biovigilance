'use client';

import { Button } from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { useSession } from '../../_shell/session';
import { AuditTimeline } from '../../audit/_components/audit-timeline';
import { ErrorAlert, Loading, useApi } from '../../documents/_components/common';
import { fieldClass, labelClass } from '../../documents/_components/form';
import {
  REFERENTIAL_FIELDS,
  REGULATORY_ROLES,
  dataToForm,
  formToData,
  maskPii,
  referentialsApi,
  titleOf,
  type ReferentialKind,
} from '../_lib/referentials-api';
import { FieldInputs, useValueLabel } from './fields';

/** Fiche d'un élément de référentiel : valeurs, modification motivée, désignations, historique. */
export function ReferentialDetail({ kind, id }: { kind: ReferentialKind; id: string }) {
  const t = useTranslations('core.referentials');
  const uid = useId();
  const valueLabel = useValueLabel();
  const { state } = useSession();
  const canWrite = state.status === 'ready' && state.permissions.has('core.referential.write');
  const item = useApi(() => referentialsApi.get(kind, id), [kind, id]);
  const fields = REFERENTIAL_FIELDS[kind];
  const [values, setValues] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [reveal, setReveal] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState<unknown>();
  const [historyTick, setHistoryTick] = useState(0);
  const [designation, setDesignation] = useState({
    role: REGULATORY_ROLES[0] as string,
    validFrom: '',
  });
  const row = item.data as Record<string, unknown> | undefined;
  useEffect(() => {
    if (row) setValues(dataToForm(fields, row));
  }, [row, fields]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!row) return;
    setError(undefined);
    try {
      const data = formToData(fields, values, row);
      await referentialsApi.update(kind, id, data, reason);
      setNotice(t('updated'));
      setReason('');
      item.reload();
      setHistoryTick((n) => n + 1);
    } catch (err) {
      setError(err);
    }
  };
  const designate = async (e: FormEvent) => {
    e.preventDefault();
    setError(undefined);
    try {
      await referentialsApi.addDesignation(id, {
        role: designation.role as (typeof REGULATORY_ROLES)[number],
        validFrom: designation.validFrom,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      });
      setNotice(t('designations.added'));
      item.reload();
      setHistoryTick((n) => n + 1);
    } catch (err) {
      setError(err);
    }
  };

  if (item.error) return <ErrorAlert error={item.error} />;
  if (!row) return <Loading />;
  const display = (key: string, pii?: boolean) => {
    const raw = row[key];
    if (raw === undefined || raw === null || raw === '') return '—';
    if (pii && typeof raw === 'string' && !reveal) return maskPii(raw);
    const f = fields.find((x) => x.key === key);
    return f ? valueLabel(f, raw) : String(raw);
  };
  const hasPii = fields.some((f) => f.pii);
  const title = fields[0]?.pii && !reveal ? maskPii(titleOf(kind, row)) : titleOf(kind, row);
  const designations =
    (row.regulatoryRoles as
      | { id: string; role: string; validFrom: string; validTo?: string }[]
      | undefined) ?? [];
  const presentations =
    (row.presentations as
      | { id: string; strength: string; din?: string; dinStatus: string }[]
      | undefined) ?? [];

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <nav aria-label={t('breadcrumb')}>
        <Link href={`/referentials/${kind}`} className="text-sm text-primary-strong underline">
          {t('backTo', { kind: t(`kinds.${kind}`) })}
        </Link>
      </nav>
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">{t(`kinds.${kind}`)}</p>
        <h1 className="text-2xl font-bold tracking-tight" data-testid="referential-title">
          {title}
        </h1>
      </div>
      <p role="status" className="text-sm text-success empty:hidden">
        {notice}
      </p>
      {error ? <ErrorAlert error={error} /> : null}
      <section aria-labelledby={`${uid}-values`} className="flex flex-col gap-2">
        <h2 id={`${uid}-values`} className="text-lg font-semibold">
          {t('detailsTitle')}
        </h2>
        {hasPii ? (
          <div>
            <Button size="sm" variant="secondary" onClick={() => setReveal((r) => !r)}>
              {reveal ? t('pii.hide') : t('pii.show')}
            </Button>
          </div>
        ) : null}
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[12rem_1fr]">
          {fields.map((f) => (
            <div key={f.key} className="contents">
              <dt className="text-sm font-medium">{t(`fields.${f.key}` as never)}</dt>
              <dd className="text-sm" data-field={f.key}>
                {display(f.key, f.pii)}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      {kind === 'product' ? (
        <section aria-labelledby={`${uid}-pres`} className="flex flex-col gap-2">
          <h2 id={`${uid}-pres`} className="text-lg font-semibold">
            {t('presentations')}
          </h2>
          <ul className="flex flex-col gap-1 text-sm">
            {presentations.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/referentials/presentation/${p.id}`}
                  className="text-primary-strong underline"
                >
                  {p.strength}
                </Link>{' '}
                {t('dinLine', {
                  din: p.din ?? '—',
                  status: valueLabel({ key: 'dinStatus', type: 'select' }, p.dinStatus),
                })}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {kind === 'person' ? (
        <section aria-labelledby={`${uid}-desig`} className="flex flex-col gap-2">
          <h2 id={`${uid}-desig`} className="text-lg font-semibold">
            {t('designations.title')}
          </h2>
          {designations.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('designations.empty')}</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm" data-testid="designations">
              {designations.map((d) => (
                <li key={d.id}>
                  {t('designations.line', {
                    role: valueLabel({ key: 'role', type: 'select' }, d.role),
                    from: d.validFrom,
                    to: d.validTo ?? t('designations.open'),
                  })}
                </li>
              ))}
            </ul>
          )}
          {canWrite ? (
            <form onSubmit={designate} className="flex flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor={`${uid}-role`} className={labelClass}>
                  {t('designations.role')}
                </label>
                <select
                  id={`${uid}-role`}
                  className={fieldClass}
                  value={designation.role}
                  onChange={(e) => setDesignation((d) => ({ ...d, role: e.target.value }))}
                >
                  {REGULATORY_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {valueLabel({ key: 'role', type: 'select' }, r)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor={`${uid}-from`} className={labelClass}>
                  {t('designations.validFrom')}
                </label>
                <input
                  id={`${uid}-from`}
                  type="date"
                  className={fieldClass}
                  value={designation.validFrom}
                  onChange={(e) => setDesignation((d) => ({ ...d, validFrom: e.target.value }))}
                />
              </div>
              <Button type="submit" disabled={!designation.validFrom}>
                {t('designations.add')}
              </Button>
            </form>
          ) : null}
        </section>
      ) : null}
      {canWrite ? (
        <section aria-labelledby={`${uid}-edit`} className="rounded-lg border border-border p-4">
          <h2 id={`${uid}-edit`} className="text-lg font-semibold">
            {t('editTitle')}
          </h2>
          <form onSubmit={save} className="mt-3 flex flex-col gap-3">
            <FieldInputs
              idPrefix={`${uid}-edit`}
              fields={fields.filter((f) => !f.readOnly && (!f.pii || reveal))}
              values={values}
              onChange={(k, v) => setValues((s) => ({ ...s, [k]: v }))}
            />
            <div className="flex max-w-xl flex-col gap-1">
              <label htmlFor={`${uid}-reason`} className={labelClass}>
                {t('reason')}
              </label>
              <input
                id={`${uid}-reason`}
                className={fieldClass}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                data-testid="referential-reason"
              />
            </div>
            <div>
              <Button type="submit" data-testid="referential-save">
                {t('save')}
              </Button>
            </div>
          </form>
        </section>
      ) : null}
      <section aria-labelledby={`${uid}-history`} className="flex flex-col gap-2">
        <h2 id={`${uid}-history`} className="text-lg font-semibold">
          {t('history')}
        </h2>
        <AuditTimeline
          key={historyTick}
          entity={{ module: 'm0', type: kind, id: id as never }}
          caption={t('historyCaption')}
        />
      </section>
    </div>
  );
}
