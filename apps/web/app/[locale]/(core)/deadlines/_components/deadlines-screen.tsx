'use client';

import { DEADLINE_STATUSES } from '@biovigil/contracts';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { useId, useMemo, useState, type FormEvent } from 'react';
import {
  DeadlineCountdown,
  ErrorAlert,
  Loading,
  useApi,
  useDateTime,
} from '../../documents/_components/common';
import { fieldClass, labelClass } from '../../documents/_components/form';
import {
  workApi,
  type DeadlinePreview,
  type DeadlineRule,
  type DeadlineView,
} from '../../tasks/_lib/work-api';

/** Titre traduit d'une règle (clé `titleKey` du manifeste), sinon son code. */
function useRuleTitle(rules: readonly DeadlineRule[] | undefined) {
  const t = useTranslations();
  const byCode = useMemo(() => new Map((rules ?? []).map((r) => [r.code, r])), [rules]);
  return (code: string) => {
    const key = byCode.get(code)?.titleKey;
    return key && t.has(key as never) ? t(key as never) : code;
  };
}

/** Description du calcul d'une règle. */
function useComputation() {
  const t = useTranslations('core.work.deadlines.computationKinds');
  return (rule: DeadlineRule) => {
    const c = rule.computation;
    switch (c.kind) {
      case 'hours':
        return t('hours', { value: c.hours });
      case 'calendar_days':
        return t('calendar_days', { value: c.days });
      case 'business_days':
        return t('business_days', { value: c.days });
      case 'months':
        return t('months', { value: c.months });
      case 'offset_before':
        return t(c.unit === 'months' ? 'offset_before_months' : 'offset_before_days', {
          value: c.amount,
        });
      case 'anchor':
        return t('anchor');
      default:
        return t('explicit');
    }
  };
}

/** Date civile du jour en heure de l'Est (`AAAA-MM-JJ`). */
function torontoToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function DeadlineDetails({
  deadline,
  rule,
  title,
}: {
  deadline: DeadlineView;
  rule: DeadlineRule | undefined;
  title: string;
}) {
  const t = useTranslations('core.work.deadlines');
  const format = useDateTime();
  const computation = useComputation();
  return (
    <section
      aria-labelledby="deadline-details-title"
      className="rounded-lg border border-border bg-surface p-4"
      data-testid="deadline-details"
    >
      <h2 id="deadline-details-title" className="text-lg font-semibold">
        {t('details')} : {title}
      </h2>
      <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="font-medium">{t('rule')}</dt>
          <dd>
            <code>{deadline.rule}</code> — {t('ruleVersion', { version: deadline.ruleVersion })}
          </dd>
        </div>
        <div>
          <dt className="font-medium">{t('legalBasis')}</dt>
          <dd>{rule?.legalBasis ?? '—'}</dd>
        </div>
        <div>
          <dt className="font-medium">{t('computation')}</dt>
          <dd>{rule ? computation(rule) : '—'}</dd>
        </div>
        <div>
          <dt className="font-medium">{t('day0')}</dt>
          <dd>{deadline.day0}</dd>
        </div>
        <div>
          <dt className="font-medium">{t('dueAt')}</dt>
          <dd>{format(deadline.dueAt)}</dd>
        </div>
        <div>
          <dt className="font-medium">{t('escalation')}</dt>
          <dd>
            {deadline.escalationLevel > 0
              ? t('escalationLevel', { level: deadline.escalationLevel })
              : t('noEscalation')}
          </dd>
        </div>
        {deadline.metAt ? (
          <div>
            <dt className="font-medium">{t('statuses.met')}</dt>
            <dd>
              {t('metAt', { date: format(deadline.metAt) })}
              {deadline.lateByMinutes
                ? ` — ${t('lateBy', { minutes: deadline.lateByMinutes })}`
                : ''}
            </dd>
          </div>
        ) : null}
        <div className="sm:col-span-2">
          <dt className="font-medium">{t('reminders')}</dt>
          <dd>
            {rule?.reminders?.length ? (
              <ul className="flex flex-wrap gap-2">
                {rule.reminders.map((r, i) => (
                  <li key={i}>
                    <code>
                      {'offset' in r ? r.offset : 'afterDay0' in r ? r.afterDay0 : r.atFraction}
                    </code>
                  </li>
                ))}
              </ul>
            ) : (
              t('noReminders')
            )}
          </dd>
        </div>
      </dl>
      <p className="mt-3 text-sm text-muted-foreground">{t('waiveHint')}</p>
    </section>
  );
}

function PreviewForm({ rules }: { rules: readonly DeadlineRule[] }) {
  const t = useTranslations('core.work.deadlines.preview');
  const format = useDateTime();
  const title = useRuleTitle(rules);
  const id = useId();
  const usable = rules.filter((r) => r.computation.kind !== 'explicit');
  const [rule, setRule] = useState(usable[0]?.code ?? '');
  const [day0, setDay0] = useState(torontoToday());
  const [result, setResult] = useState<DeadlinePreview>();
  const [error, setError] = useState<unknown>();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(undefined);
    try {
      setResult(await workApi.previewDeadline(rule, day0));
    } catch (e) {
      setResult(undefined);
      setError(e);
    }
  };

  return (
    <Card aria-labelledby={`${id}-title`}>
      <CardHeader>
        <CardTitle id={`${id}-title`}>{t('title')}</CardTitle>
        <CardDescription>{t('intro')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={(e) => void submit(e)} className="flex flex-wrap items-end gap-4">
          <div className="flex min-w-64 flex-col gap-1">
            <label htmlFor={`${id}-rule`} className={labelClass}>
              {t('rule')}
            </label>
            <select
              id={`${id}-rule`}
              className={fieldClass}
              value={rule}
              onChange={(e) => setRule(e.target.value)}
            >
              {usable.map((r) => (
                <option key={r.code} value={r.code}>
                  {title(r.code)} ({r.code})
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-day0`} className={labelClass}>
              {t('day0')}
            </label>
            <input
              id={`${id}-day0`}
              type="date"
              required
              className={fieldClass}
              value={day0}
              onChange={(e) => setDay0(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={!rule}>
            {t('submit')}
          </Button>
        </form>
        <div role="status" className="mt-4 text-sm" data-testid="deadline-preview-result">
          {result ? (
            <>
              <p className="font-semibold">{t('result', { date: format(result.dueAt) })}</p>
              {result.reminders.length > 0 ? (
                <>
                  <p className="mt-2 font-medium">{t('reminders')}</p>
                  <ul className="list-disc pl-5">
                    {result.reminders.map((r) => (
                      <li key={`${r.label}-${r.at}`}>
                        <code>{r.label}</code> — {format(r.at)}
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </>
          ) : null}
        </div>
        {error ? <ErrorAlert error={error} /> : null}
      </CardContent>
    </Card>
  );
}

/** Écran E4 « Échéances » : filtre d'état, liste, détails (règle, base légale), aperçu du calcul. */
export function DeadlinesScreen() {
  const t = useTranslations('core.work.deadlines');
  const format = useDateTime();
  const id = useId();
  const [status, setStatus] = useState<string>('open');
  const [selected, setSelected] = useState<string>();
  const rules = useApi(() => workApi.deadlineRules(), []);
  const deadlines = useApi(() => workApi.deadlines(status ? { status: [status] } : {}), [status]);
  const title = useRuleTitle(rules.data);
  const items = [...(deadlines.data?.items ?? [])].sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const current = items.find((d) => d.id === selected);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground">{t('intro')}</p>
      </div>
      <div className="flex min-w-48 max-w-xs flex-col gap-1">
        <label htmlFor={`${id}-status`} className={labelClass}>
          {t('filterStatus')}
        </label>
        <select
          id={`${id}-status`}
          className={fieldClass}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setSelected(undefined);
          }}
        >
          {DEADLINE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`statuses.${s}`)}
            </option>
          ))}
        </select>
      </div>
      {deadlines.loading && !deadlines.data ? <Loading /> : null}
      {deadlines.error ? <ErrorAlert error={deadlines.error} /> : null}
      {deadlines.data ? (
        items.length === 0 ? (
          <p className="rounded-md border border-dashed border-border-strong bg-muted px-4 py-6 text-center">
            {t('empty')}
          </p>
        ) : (
          <Table>
            <TableCaption>{t('caption', { count: items.length })}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t('dueAt')}</TableHead>
                <TableHead scope="col">{t('rule')}</TableHead>
                <TableHead scope="col">{t('entity')}</TableHead>
                <TableHead scope="col">{t('day0')}</TableHead>
                <TableHead scope="col">{t('filterStatus')}</TableHead>
                <TableHead scope="col">{t('escalation')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((d) => (
                <TableRow key={d.id} data-testid="deadline-row">
                  <TableCell>
                    <div className="flex flex-col gap-1">
                      {d.status === 'open' ? <DeadlineCountdown dueAt={d.dueAt} /> : null}
                      <span className="text-xs text-muted-foreground">{format(d.dueAt)}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-expanded={selected === d.id}
                      aria-label={t('showDetails', { rule: title(d.rule) })}
                      onClick={() => setSelected(selected === d.id ? undefined : d.id)}
                    >
                      {title(d.rule)}
                    </Button>
                    <span className="block text-xs text-muted-foreground">
                      <code>{d.rule}</code> {t('versionShort', { version: d.ruleVersion })}
                    </span>
                  </TableCell>
                  <TableCell>
                    <code className="text-xs">
                      {d.entity.module}:{d.entity.type}:{d.entity.id.slice(-12)}
                    </code>
                  </TableCell>
                  <TableCell>{d.day0}</TableCell>
                  <TableCell>{t(`statuses.${d.status}`)}</TableCell>
                  <TableCell>
                    {d.escalationLevel > 0
                      ? t('escalationLevel', { level: d.escalationLevel })
                      : t('noEscalation')}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )
      ) : null}
      {current ? (
        <DeadlineDetails
          deadline={current}
          rule={rules.data?.find((r) => r.code === current.rule)}
          title={title(current.rule)}
        />
      ) : null}
      {rules.data ? <PreviewForm rules={rules.data} /> : null}
      {rules.error ? <ErrorAlert error={rules.error} /> : null}
    </div>
  );
}
