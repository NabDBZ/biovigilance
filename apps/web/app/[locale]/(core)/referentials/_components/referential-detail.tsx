'use client';

import {
  Button,
  buttonClasses,
  EmptyState,
  FormField,
  ICON_PROPS,
  PageHeader,
  Section,
} from '@biovigil/ui';
import {
  ArrowLeft,
  BadgeCheck,
  Eye,
  EyeOff,
  History,
  Info,
  Package,
  PencilLine,
  Save,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { useSession } from '../../_shell/session';
import { AuditTimeline } from '../../audit/_components/audit-timeline';
import { ErrorAlert, Loading, SuccessNotice, useApi } from '../../documents/_components/common';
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
        <Link href={`/referentials/${kind}`} className={buttonClasses('ghost', 'sm', '-ml-3')}>
          <ArrowLeft {...ICON_PROPS} />
          {t('backTo', { kind: t(`kinds.${kind}`) })}
        </Link>
      </nav>
      <PageHeader
        eyebrow={t(`kinds.${kind}`)}
        title={<span data-testid="referential-title">{title}</span>}
        description={canWrite ? t('detailHintWrite') : t('detailHintRead')}
      />
      <SuccessNotice>{notice}</SuccessNotice>
      {error ? <ErrorAlert error={error} /> : null}
      <Section
        id={`${uid}-values`}
        title={t('detailsTitle')}
        icon={<Info {...ICON_PROPS} />}
        actions={
          hasPii ? (
            <Button size="sm" variant="secondary" onClick={() => setReveal((r) => !r)}>
              {reveal ? <EyeOff {...ICON_PROPS} /> : <Eye {...ICON_PROPS} />}
              {reveal ? t('pii.hide') : t('pii.show')}
            </Button>
          ) : undefined
        }
      >
        <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
          {fields.map((f) => (
            <div key={f.key} className="flex flex-col gap-1 border-b border-border pb-3">
              <dt className="text-sm font-semibold text-muted-foreground">
                {t(`fields.${f.key}` as never)}
              </dt>
              <dd data-field={f.key}>{display(f.key, f.pii)}</dd>
            </div>
          ))}
        </dl>
      </Section>
      {kind === 'product' ? (
        <Section id={`${uid}-pres`} title={t('presentations')} icon={<Package {...ICON_PROPS} />}>
          <ul className="flex flex-col divide-y divide-border">
            {presentations.map((p) => (
              <li key={p.id} className="py-2">
                <Link
                  href={`/referentials/presentation/${p.id}`}
                  className="font-semibold text-primary-strong underline"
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
        </Section>
      ) : null}
      {kind === 'person' ? (
        <Section
          id={`${uid}-desig`}
          title={t('designations.title')}
          icon={<BadgeCheck {...ICON_PROPS} />}
        >
          {designations.length === 0 ? (
            <EmptyState size="compact" title={t('designations.empty')} />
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
        </Section>
      ) : null}
      {canWrite ? (
        <Section
          id={`${uid}-edit`}
          title={t('editTitle')}
          description={t('editHint')}
          icon={<PencilLine {...ICON_PROPS} />}
        >
          <form onSubmit={save} className="flex flex-col gap-4">
            <FieldInputs
              idPrefix={`${uid}-edit`}
              fields={fields.filter((f) => !f.readOnly && (!f.pii || reveal))}
              values={values}
              onChange={(k, v) => setValues((s) => ({ ...s, [k]: v }))}
            />
            <FormField
              id={`${uid}-reason`}
              label={t('reason')}
              hint={t('reasonHint')}
              className="max-w-xl"
            >
              <input
                aria-describedby={`${uid}-reason-hint`}
                id={`${uid}-reason`}
                className={fieldClass}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                data-testid="referential-reason"
              />
            </FormField>
            <div>
              <Button type="submit" data-testid="referential-save">
                <Save {...ICON_PROPS} />
                {t('save')}
              </Button>
            </div>
          </form>
        </Section>
      ) : null}
      <Section id={`${uid}-history`} title={t('history')} icon={<History {...ICON_PROPS} />}>
        <AuditTimeline
          key={historyTick}
          entity={{ module: 'm0', type: kind, id: id as never }}
          caption={t('historyCaption')}
        />
      </Section>
    </div>
  );
}
