'use client';

import { DEADLINE_STATUSES } from '@biovigil/contracts';
import {
  Badge,
  Button,
  DeadlineChip,
  DescriptionList,
  EmptyState,
  FilterBar,
  FormField,
  HelpHint,
  ICON_PROPS,
  PageHeader,
  Section,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  type BadgeTone,
} from '@biovigil/ui';
import { Calculator, ChevronDown, ChevronUp, Info } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useMemo, useState, type FormEvent } from 'react';
import { useDeadlineText } from '../../_home/deadline-label';
import { ErrorAlert, Loading, useApi, useDateTime } from '../../documents/_components/common';
import { fieldClass } from '../../documents/_components/form';
import {
  workApi,
  type DeadlinePreview,
  type DeadlineRule,
  type DeadlineView,
} from '../../tasks/_lib/work-api';
import { moduleOfRule } from '../../_widgets/indicators';

/**
 * Titre en clair d'une règle : clé `titleKey` du manifeste, sinon libellé du module propriétaire
 * (`m2.rules.M2_…`), sinon « Échéance réglementaire (module) » — jamais le code brut.
 */
function useRuleTitle(rules: readonly DeadlineRule[] | undefined) {
  const t = useTranslations();
  const td = useTranslations('core.work.deadlines');
  const moduleName = useModuleName();
  const byCode = useMemo(() => new Map((rules ?? []).map((r) => [r.code, r])), [rules]);
  return (code: string) => {
    const key = byCode.get(code)?.titleKey;
    if (key && t.has(key as never)) return t(key as never);
    const owner = moduleOfRule(code);
    const moduleKey = owner && owner !== 'm0' ? `${owner}.rules.${code}` : undefined;
    if (moduleKey && t.has(moduleKey as never)) return t(moduleKey as never);
    return td('genericRule', { module: moduleName(owner ?? 'm0') });
  };
}

/** Nom en clair du module propriétaire (jamais son code). */
function useModuleName() {
  const t = useTranslations();
  const tp = useTranslations('core.home.priorities');
  return (module: string) =>
    module === 'm0'
      ? tp('platform')
      : (t as unknown as (k: string) => string)(`${module}.nav.main`);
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

const STATUS_TONE: Record<string, BadgeTone> = {
  open: 'info',
  met: 'success',
  missed: 'danger',
  waived: 'neutral',
  superseded: 'neutral',
};

/** Date civile (`AAAA-MM-JJ`) lisible, sans conversion de fuseau. */
function useCivilDate() {
  const locale = useLocale();
  return (day: string) => {
    const [y, m, d] = day.split('-').map(Number);
    if (!y || !m || !d) return day;
    return new Intl.DateTimeFormat(locale === 'fr' ? 'fr-CA' : 'en-CA', {
      dateStyle: 'long',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(y, m - 1, d)));
  };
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
  const civil = useCivilDate();
  const computation = useComputation();
  const items = [
    { term: t('legalBasis'), description: rule?.legalBasis ?? '—' },
    { term: t('computation'), description: rule ? computation(rule) : '—' },
    { term: t('day0'), description: civil(deadline.day0) },
    { term: t('dueAt'), description: format(deadline.dueAt) },
    {
      term: t('escalation'),
      description:
        deadline.escalationLevel > 0
          ? t('escalationLevel', { level: deadline.escalationLevel })
          : t('noEscalation'),
    },
    ...(deadline.metAt
      ? [
          {
            term: t('statuses.met'),
            description: `${t('metAt', { date: format(deadline.metAt) })}${
              deadline.lateByMinutes ? ` — ${t('lateBy', { minutes: deadline.lateByMinutes })}` : ''
            }`,
          },
        ]
      : []),
    {
      term: t('reminders'),
      wide: true,
      description: rule?.reminders?.length ? (
        <ul className="flex flex-wrap gap-2">
          {rule.reminders.map((r, i) => (
            <li key={i}>
              <Badge tone="neutral">
                {'offset' in r ? r.offset : 'afterDay0' in r ? r.afterDay0 : r.atFraction}
              </Badge>
            </li>
          ))}
        </ul>
      ) : (
        t('noReminders')
      ),
    },
    {
      term: t('technicalCode'),
      wide: true,
      description: (
        <span className="font-mono text-sm">
          {deadline.rule} — {t('ruleVersion', { version: deadline.ruleVersion })}
        </span>
      ),
    },
  ];
  return (
    <Section
      id="deadline-details"
      title={`${t('details')} : ${title}`}
      icon={<Info {...ICON_PROPS} />}
      data-testid="deadline-details"
      footer={<p className="text-sm text-muted-foreground">{t('waiveHint')}</p>}
    >
      <DescriptionList items={items} />
    </Section>
  );
}

function PreviewForm({ rules }: { rules: readonly DeadlineRule[] }) {
  const t = useTranslations('core.work.deadlines.preview');
  const td = useTranslations('core.work.deadlines');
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
    <Section
      id={`${id}-preview`}
      title={t('title')}
      description={t('intro')}
      icon={<Calculator {...ICON_PROPS} />}
    >
      <form onSubmit={(e) => void submit(e)} className="flex flex-wrap items-end gap-4">
        <FormField id={`${id}-rule`} label={t('rule')} className="min-w-64 flex-1">
          <select
            id={`${id}-rule`}
            className={fieldClass}
            value={rule}
            onChange={(e) => setRule(e.target.value)}
          >
            {usable.map((r) => (
              <option key={r.code} value={r.code}>
                {title(r.code)}
              </option>
            ))}
          </select>
        </FormField>
        <FormField
          id={`${id}-day0`}
          label={t('day0')}
          help={<HelpHint label={td('day0HelpLabel')}>{td('day0Help')}</HelpHint>}
        >
          <input
            id={`${id}-day0`}
            type="date"
            required
            className={fieldClass}
            value={day0}
            onChange={(e) => setDay0(e.target.value)}
          />
        </FormField>
        <Button type="submit" variant="secondary" disabled={!rule}>
          <Calculator {...ICON_PROPS} />
          {t('submit')}
        </Button>
      </form>
      <div role="status" data-testid="deadline-preview-result">
        {result ? (
          <div className="flex flex-col gap-2 rounded-md border border-primary/25 bg-primary-soft/50 p-4">
            <p className="text-lg font-semibold text-primary-strong">
              {t('result', { date: format(result.dueAt) })}
            </p>
            {result.reminders.length > 0 ? (
              <>
                <p className="font-semibold">{t('reminders')}</p>
                <ul className="flex flex-col gap-1">
                  {result.reminders.map((r) => (
                    <li key={`${r.label}-${r.at}`} className="flex flex-wrap items-center gap-2">
                      <Badge tone="neutral">{r.label}</Badge> {format(r.at)}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
      {error ? <ErrorAlert error={error} /> : null}
    </Section>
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
  const describe = useDeadlineText();
  const civil = useCivilDate();
  const moduleName = useModuleName();
  const now = new Date();

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <PageHeader
        title={t('title')}
        description={
          <>
            {t('intro')} <HelpHint label={t('day0HelpLabel')}>{t('day0Help')}</HelpHint>
          </>
        }
      />
      <FilterBar
        label={t('filtersLabel')}
        summary={deadlines.data ? t('caption', { count: items.length }) : undefined}
      >
        <FormField id={`${id}-status`} label={t('filterStatus')}>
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
        </FormField>
      </FilterBar>
      {deadlines.loading && !deadlines.data ? <Loading /> : null}
      {deadlines.error ? <ErrorAlert error={deadlines.error} /> : null}
      {deadlines.data ? (
        items.length === 0 ? (
          <EmptyState
            illustration={status === 'open' ? 'done' : 'search'}
            title={t('empty')}
            description={t(status === 'open' ? 'emptyOpenHint' : 'emptyHint')}
          />
        ) : (
          <Table>
            <TableCaption>{t('caption', { count: items.length })}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t('dueAt')}</TableHead>
                <TableHead scope="col">{t('what')}</TableHead>
                <TableHead scope="col">{t('entity')}</TableHead>
                <TableHead scope="col">{t('day0')}</TableHead>
                <TableHead scope="col">{t('filterStatus')}</TableHead>
                <TableHead scope="col">{t('escalation')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((d) => {
                const text = describe(d.dueAt, now);
                const open = selected === d.id;
                return (
                  <TableRow key={d.id} data-testid="deadline-row">
                    <TableCell>
                      <div className="flex flex-col items-start gap-1">
                        {d.status === 'open' ? (
                          <DeadlineChip
                            urgency={text.urgency}
                            label={text.label}
                            dateTime={d.dueAt}
                            srLabel={text.sr}
                          />
                        ) : null}
                        <span className="text-sm text-muted-foreground">{format(d.dueAt)}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="-ml-3 text-left"
                        aria-expanded={open}
                        aria-label={t('showDetails', { rule: title(d.rule) })}
                        onClick={() => setSelected(open ? undefined : d.id)}
                      >
                        {title(d.rule)}
                        {open ? <ChevronUp {...ICON_PROPS} /> : <ChevronDown {...ICON_PROPS} />}
                      </Button>
                    </TableCell>
                    <TableCell>
                      <span className="flex flex-col">
                        <span>{moduleName(d.entity.module)}</span>
                        <span className="font-mono text-sm text-muted-foreground">
                          {t('reference', { id: d.entity.id.slice(-8) })}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{civil(d.day0)}</TableCell>
                    <TableCell>
                      <Badge tone={STATUS_TONE[d.status] ?? 'neutral'} icon>
                        {t(`statuses.${d.status}`)}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {d.escalationLevel > 0 ? (
                        <Badge tone="warning" icon>
                          {t('escalationLevel', { level: d.escalationLevel })}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">{t('noEscalation')}</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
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
