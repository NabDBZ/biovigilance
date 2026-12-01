'use client';

/**
 * Écrans de M3 (lot M3-15 ; spec §9) : tableau de bord (dossiers, calendrier de couverture),
 * stratégies par molécule, calendrier des exécutions (réalisées et attendues), tri L1 (surlignage,
 * raccourcis clavier), tri L2 (grille des 4 critères, issues), cas créés, synthèse de période.
 * Chaque dossier affiche son état, son échéance avec compte à rebours, le responsable et la
 * prochaine action. Aucun texte en dur (clés `m3.*`).
 */
import {
  Badge,
  Button,
  EmptyState,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { useEffect, useMemo, useState } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { m3Api, type CalendarRow, type QueueItem } from '../_lib/api-client';
import {
  decisionForKey,
  highlight,
  missingCategories,
  SPECIAL_SITUATION_TERMS,
  type L1Decision,
} from '../_lib/screening';
import { DateTime, DossierTable, Due, M3Page, Status, useApi, useM3T } from './common';

const short = (id: string) => id.slice(-6);

/** Calendrier de couverture : bande continue, rupture en cas d'écart. */
function CoverageCalendar({ rows }: { rows: CalendarRow[] }) {
  const t = useM3T('m3.dashboard');
  return (
    <Table>
      <TableCaption>{t('calendar')}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{t('substance')}</TableHead>
          <TableHead>{t('source')}</TableHead>
          <TableHead>{t('performed')}</TableHead>
          <TableHead>{t('gaps')}</TableHead>
          <TableHead>{t('nextExpected')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={`${r.substanceId}-${r.sourceId}`} data-testid="coverage-row">
            <TableCell>{short(r.substanceId)}</TableCell>
            <TableCell>{r.sourceCode}</TableCell>
            <TableCell>
              {t('runsCount', { count: r.runs.filter((x) => x.status === 'completed').length })}
            </TableCell>
            <TableCell>
              {r.gaps.length === 0 ? (
                <Badge tone="success">{t('noGap')}</Badge>
              ) : (
                <Badge tone="danger">
                  {t('gapCount', {
                    count: r.gaps.length,
                    from: r.gaps[0]?.from ?? '',
                    to: r.gaps[0]?.to ?? '',
                  })}
                </Badge>
              )}
            </TableCell>
            <TableCell>
              {r.nextExpected ? <DateTime iso={r.nextExpected} dateOnly /> : null}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** `/m3` : tableau de bord. */
export function DashboardScreen() {
  const t = useM3T('m3');
  const s = useApi(() => m3Api.dashboard(), []);
  return (
    <M3Page title={t('dashboard.title')} pubmed>
      <Status loading={s.loading} error={s.error} />
      {s.data ? (
        <>
          <CoverageCalendar rows={s.data.calendar} />
          <div className="mt-6">
            <DossierTable items={s.data.items} caption={t('dashboard.dossiers')} />
          </div>
        </>
      ) : null}
    </M3Page>
  );
}

/** `/m3/strategies` : stratégies par molécule. */
export function StrategiesScreen() {
  const t = useM3T('m3');
  const s = useApi(() => m3Api.strategies(), []);
  return (
    <M3Page title={t('strategies.title')}>
      <Status loading={s.loading} error={s.error} />
      {s.data ? (
        <Table>
          <TableCaption>{t('strategies.caption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>{t('strategies.substance')}</TableHead>
              <TableHead>{t('strategies.version')}</TableHead>
              <TableHead>{t('dossiers.state')}</TableHead>
              <TableHead>{t('strategies.frequency')}</TableHead>
              <TableHead>{t('strategies.effective')}</TableHead>
              <TableHead>{t('strategies.completeness')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {s.data.items.map((x) => {
              const missing = missingCategories(x.terms.map((term) => term.category));
              return (
                <TableRow key={x.id} data-testid="strategy-row">
                  <TableCell>{short(x.substanceId)}</TableCell>
                  <TableCell>
                    <Link
                      href={`/m3/strategies/${x.id}`}
                      className="font-semibold text-primary-strong underline"
                    >
                      {t('strategies.versionLabel', { version: x.version })}
                    </Link>
                  </TableCell>
                  <TableCell>{t(`states.${x.status}`)}</TableCell>
                  <TableCell>{t('strategies.days', { days: x.frequencyDays })}</TableCell>
                  <TableCell>
                    {x.effectiveFrom ? (
                      <DateTime iso={x.effectiveFrom} dateOnly />
                    ) : (
                      t('common.none')
                    )}
                  </TableCell>
                  <TableCell>
                    {missing.length === 0 ? (
                      <Badge tone="success">{t('strategies.complete')}</Badge>
                    ) : (
                      <Badge tone="warning">
                        {t('strategies.missing', { count: missing.length })}
                      </Badge>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      ) : null}
    </M3Page>
  );
}

/** `/m3/strategies/[id]` : termes par catégorie, requêtes par source. */
export function StrategyScreen({ id }: { id: string }) {
  const t = useM3T('m3');
  const s = useApi(() => m3Api.strategy(id), [id]);
  const categories = useMemo(
    () => [...new Set(s.data?.terms.map((x) => x.category) ?? [])],
    [s.data],
  );
  return (
    <M3Page
      title={
        s.data ? t('strategies.detailTitle', { version: s.data.version }) : t('strategies.title')
      }
    >
      <Status loading={s.loading} error={s.error} />
      {s.data ? (
        <>
          <p>
            {t(`states.${s.data.status}`)} — {t('strategies.days', { days: s.data.frequencyDays })}
          </p>
          <h2 className="font-display text-xl font-semibold text-primary-strong">
            {t('strategies.terms')}
          </h2>
          <dl>
            {categories.map((c) => (
              <div key={c} className="mt-2">
                <dt className="font-medium">{t(`termCategories.${c}`)}</dt>
                <dd>
                  {s.data?.terms
                    .filter((x) => x.category === c)
                    .map((x) => x.value)
                    .join(' · ')}
                </dd>
              </div>
            ))}
          </dl>
          {missingCategories(categories).length > 0 ? (
            <p role="alert">
              {t('strategies.missingList', {
                list: missingCategories(categories)
                  .map((c) => t(`termCategories.${c}`))
                  .join(', '),
              })}
            </p>
          ) : null}
          <h2 className="font-display text-xl font-semibold text-primary-strong">
            {t('strategies.queries')}
          </h2>
          <ul>
            {s.data.queries.map((q) => (
              <li key={q.id}>
                <code>{q.queryText}</code>{' '}
                <span className="text-sm">
                  {t('strategies.hash', { hash: q.queryHash.slice(0, 12) })}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </M3Page>
  );
}

/** `/m3/runs` : calendrier des exécutions réalisées et attendues. */
export function RunsScreen() {
  const t = useM3T('m3');
  const runs = useApi(() => m3Api.runs(), []);
  const dash = useApi(() => m3Api.dashboard(), []);
  return (
    <M3Page title={t('runs.title')} pubmed>
      <Status loading={runs.loading || dash.loading} error={runs.error ?? dash.error} />
      {dash.data ? (
        <section aria-labelledby="runs-expected">
          <h2 id="runs-expected" className="font-display text-xl font-semibold text-primary-strong">
            {t('runs.expected')}
          </h2>
          <ul>
            {dash.data.calendar.map((r) => (
              <li key={`${r.substanceId}-${r.sourceId}`} data-testid="expected-run">
                {r.sourceCode} — {short(r.substanceId)} —{' '}
                {r.nextExpected ? <DateTime iso={r.nextExpected} dateOnly /> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {runs.data ? (
        <Table>
          <TableCaption>{t('runs.performed')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>{t('runs.window')}</TableHead>
              <TableHead>{t('dossiers.state')}</TableHead>
              <TableHead>{t('runs.counts')}</TableHead>
              <TableHead>{t('runs.searchRecord')}</TableHead>
              <TableHead>{t('dossiers.nextAction')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {runs.data.items
              .filter((r) => r.splitParentRunId === null)
              .map((r) => (
                <TableRow key={r.id} data-testid="run-row">
                  <TableCell>
                    <DateTime iso={r.windowFrom} dateOnly /> →{' '}
                    <DateTime iso={r.windowTo} dateOnly />
                  </TableCell>
                  <TableCell>{t(`states.${r.status}`)}</TableCell>
                  <TableCell>
                    {t('runs.countValues', {
                      reported: r.reportedCount ?? 0,
                      retrieved: r.retrievedCount ?? 0,
                      fresh: r.newCount ?? 0,
                    })}
                  </TableCell>
                  <TableCell>
                    {r.searchRecordId ? short(r.searchRecordId) : t('common.none')}
                  </TableCell>
                  <TableCell>
                    {t(
                      `actions.${r.status === 'manual_pending' ? 'import_results' : r.status === 'failed' ? 'retry_run' : 'none'}`,
                    )}
                  </TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>
      ) : null}
    </M3Page>
  );
}

/** `/m3/screening/l1` : tri de niveau 1 (raccourcis N, A, C, F). */
export function L1Screen() {
  const t = useM3T('m3');
  const queue = useApi(() => m3Api.queue('L1'), []);
  const strategies = useApi(() => m3Api.strategies(), []);
  const [index, setIndex] = useState(0);
  const [reason, setReason] = useState('no_safety_content');
  const [message, setMessage] = useState<string>();
  const items: QueueItem[] = queue.data?.items ?? [];
  const current = items[Math.min(index, Math.max(items.length - 1, 0))];
  const article = useApi(
    () => (current ? m3Api.article(current.articleId) : Promise.resolve(undefined)),
    [current?.articleId],
  );
  const terms = useMemo(() => {
    const s = strategies.data?.items.find(
      (x) => x.substanceId === current?.substanceId && x.status === 'active',
    );
    return [...(s?.terms.map((x) => x.value) ?? []), ...SPECIAL_SITUATION_TERMS];
  }, [strategies.data, current?.substanceId]);

  const decide = async (decision: L1Decision) => {
    if (!current) return;
    await m3Api.screen({
      articleId: current.articleId,
      substanceId: current.substanceId,
      level: 'L1',
      l1Decision: decision,
      ...(decision === 'not_relevant' ? { notRelevantReason: reason as 'no_safety_content' } : {}),
      rationale: t(`l1.rationale.${decision}`),
    });
    setMessage(t('l1.recorded', { decision: t(`l1Decisions.${decision}`) }));
    queue.reload();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;
      const d = decisionForKey(e.key, { ctrl: e.ctrlKey, meta: e.metaKey, alt: e.altKey });
      if (d) {
        e.preventDefault();
        void decide(d);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <M3Page title={t('l1.title')} pubmed>
      <p>{t('l1.shortcuts')}</p>
      <Status loading={queue.loading} error={queue.error} />
      <p role="status" aria-live="polite">
        {message}
      </p>
      {queue.data && items.length === 0 ? (
        <EmptyState size="compact" title={t('l1.empty')} />
      ) : null}
      {current ? (
        <article
          aria-labelledby="l1-title"
          className="mt-4 rounded border p-4"
          data-testid="l1-current"
        >
          <p className="text-sm">
            {t('l1.position', {
              position: Math.min(index, items.length - 1) + 1,
              total: items.length,
            })}{' '}
            — {t(`dedupe.${current.dedupeStatus}`)}
          </p>
          <h2 id="l1-title" className="font-display text-xl font-semibold text-primary-strong">
            {highlight(current.title, terms).map((seg, i) =>
              seg.hit ? <mark key={i}>{seg.text}</mark> : <span key={i}>{seg.text}</span>,
            )}
          </h2>
          <p className="mt-2">
            {highlight(article.data?.abstract ?? '', terms).map((seg, i) =>
              seg.hit ? <mark key={i}>{seg.text}</mark> : <span key={i}>{seg.text}</span>,
            )}
          </p>
          <p className="mt-2">
            {t('dossiers.due')} : <Due dueAt={current.dueAt} />
          </p>
          <div className="mt-4 flex flex-wrap items-end gap-2">
            <label className="flex flex-col text-sm">
              {t('l1.reason')}
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="rounded border p-1"
              >
                {[
                  'no_drug_mention',
                  'no_safety_content',
                  'animal_or_in_vitro_only',
                  'other_substance',
                  'editorial_no_data',
                  'duplicate_content',
                  'other',
                ].map((r) => (
                  <option key={r} value={r}>
                    {t(`notRelevantReasons.${r}`)}
                  </option>
                ))}
              </select>
            </label>
            {(
              ['not_relevant', 'relevant_aggregate', 'potential_icsr', 'needs_full_text'] as const
            ).map((d) => (
              <Button key={d} onClick={() => void decide(d)} aria-keyshortcuts={t(`l1.keys.${d}`)}>
                {t(`l1Decisions.${d}`)}
              </Button>
            ))}
            <Button
              variant="secondary"
              onClick={() => setIndex((i) => (i + 1) % Math.max(items.length, 1))}
            >
              {t('l1.next')}
            </Button>
          </div>
        </article>
      ) : null}
    </M3Page>
  );
}

/** `/m3/screening/l2/[articleId]` : grille des 4 critères et issues. */
export function L2Screen({ articleId }: { articleId: string }) {
  const t = useM3T('m3');
  const a = useApi(() => m3Api.article(articleId), [articleId]);
  const l2 = a.data?.screenings.filter((s) => s.level === 'L2' && s.supersededById === null).at(-1);
  return (
    <M3Page title={t('l2.title')} pubmed>
      <Status loading={a.loading} error={a.error} />
      {a.data ? (
        <>
          <h2 className="font-display text-xl font-semibold text-primary-strong">{a.data.title}</h2>
          <p className="text-sm">{t('l2.copyNotice')}</p>
          <Table>
            <TableCaption>{t('l2.criteria')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>{t('l2.patient')}</TableHead>
                {(['reporter', 'patient', 'product', 'reaction'] as const).map((c) => (
                  <TableHead key={c}>{t(`criteria.${c}`)}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {(l2?.criteriaChecklist ?? []).map((c) => (
                <TableRow key={c.patientIndex} data-testid="criteria-row">
                  <TableCell>{c.patientIndex}</TableCell>
                  {(['reporter', 'patient', 'product', 'reaction'] as const).map((k) => (
                    <TableCell key={k}>{c[k] ? t('common.yes') : t('common.no')}</TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <h2 className="font-display text-xl font-semibold text-primary-strong">
            {t('l2.outcomes')}
          </h2>
          <ul>
            {a.data.outcomes.map((o) => (
              <li key={o.id} data-testid="outcome-item">
                {t(`outcomeTypes.${o.type}`)}
                {o.patientIndex ? ` — ${t('l2.patientNo', { n: o.patientIndex })}` : ''}
                {o.day0 ? (
                  <>
                    {' '}
                    — {t('l2.day0')} <DateTime iso={o.day0} dateOnly /> (
                    {t(`day0Bases.${o.day0Basis ?? 'notice_retrieval'}`)})
                  </>
                ) : null}{' '}
                — {o.confirmedAt ? t('states.confirmed') : t('states.outcomes_pending_qhp')}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </M3Page>
  );
}

/** `/m3/cases` : cas créés (transmission à M1). */
export function CasesScreen() {
  const t = useM3T('m3');
  const s = useApi(() => m3Api.outcomes('valid_case'), []);
  return (
    <M3Page title={t('cases.title')}>
      <Status loading={s.loading} error={s.error} />
      {s.data ? (
        <Table>
          <TableCaption>{t('cases.caption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>{t('cases.case')}</TableHead>
              <TableHead>{t('l2.day0')}</TableHead>
              <TableHead>{t('dossiers.state')}</TableHead>
              <TableHead>{t('cases.m1')}</TableHead>
              <TableHead>{t('dossiers.nextAction')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {s.data.items.map((o) => (
              <TableRow key={o.id} data-testid="case-row">
                <TableCell>
                  <Link
                    href={`/m3/screening/l2/${o.articleId}`}
                    className="font-semibold text-primary-strong underline"
                  >
                    {t('cases.label', { id: short(o.id), patient: o.patientIndex ?? 1 })}
                  </Link>
                </TableCell>
                <TableCell>{o.day0 ? <DateTime iso={o.day0} dateOnly /> : null}</TableCell>
                <TableCell>
                  {t(
                    `states.${o.confirmedAt ? (o.handoffStatus ?? 'pending') : 'outcomes_pending_qhp'}`,
                  )}
                </TableCell>
                <TableCell>{o.m1CaseId ? short(o.m1CaseId) : t('common.none')}</TableCell>
                <TableCell>
                  {t(
                    `actions.${!o.confirmedAt ? 'confirm_outcome' : o.handoffStatus === 'failed' ? 'retry_handoff' : o.m1CaseId ? 'none' : 'await_m1_case'}`,
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
    </M3Page>
  );
}

/** `/m3/period-summary` : synthèses de période (vers M2). */
export function PeriodSummaryScreen() {
  const t = useM3T('m3');
  const s = useApi(() => m3Api.periodSummaries(), []);
  return (
    <M3Page title={t('periodSummary.title')} pubmed>
      <Status loading={s.loading} error={s.error} />
      {s.data ? (
        <Table>
          <TableCaption>{t('periodSummary.caption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>{t('strategies.substance')}</TableHead>
              <TableHead>{t('periodSummary.period')}</TableHead>
              <TableHead>{t('periodSummary.coverage')}</TableHead>
              <TableHead>{t('periodSummary.ready')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {s.data.items.map((p) => (
              <TableRow key={p.id} data-testid="summary-row">
                <TableCell>{short(p.substanceId)}</TableCell>
                <TableCell>
                  <DateTime iso={p.periodStart} dateOnly /> →{' '}
                  <DateTime iso={p.periodEnd} dateOnly />
                </TableCell>
                <TableCell>
                  {p.coverageOk ? (
                    <Badge tone="success">{t('dashboard.noGap')}</Badge>
                  ) : (
                    <Badge tone="danger">{t('states.coverage_gap')}</Badge>
                  )}
                </TableCell>
                <TableCell>{p.readyAt ? <DateTime iso={p.readyAt} /> : t('common.none')}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
    </M3Page>
  );
}
