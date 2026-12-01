'use client';

/**
 * Écrans complets de M4 (lot M4-27) : formulaires de saisie (plainte, ERS E4, incident RSD) et
 * écrans E6, E7, E9, E11 à E17. Chaque dossier affiche son état, son échéance (compte à rebours à
 * la minute pour les règles en heures), le responsable et la prochaine action. Aucun texte en dur
 * (clés `m4.*`) ; aucune PII affichée (identifiants et numéros seulement).
 *
 * @packageDocumentation
 */
import { useTranslations } from 'next-intl';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { m4Forms, type M4ImportBatch } from '../_lib/api-client';
import {
  CountdownLabel,
  ErrorAlert,
  Loading,
  PageHeader,
  Section,
  useApi,
  useFormatDateTime,
} from './common';

/** Échéance minimale d'un dossier. */
interface DeadlineLike {
  rule: string;
  dueAt: string;
  status: string;
}

/** Règle en heures (compte à rebours à la minute). */
const hourly = (rule: string) => /_\d+H$/.test(rule);

/**
 * En-tête de dossier : état, prochaine échéance ouverte (compte à rebours), responsable et
 * prochaine action.
 */
export function DossierSummary({
  status,
  deadlines,
  ownerRole,
  nextAction,
}: {
  status: string;
  deadlines: readonly DeadlineLike[];
  ownerRole: string;
  nextAction: string;
}) {
  const t = useTranslations('m4');
  const next = [...deadlines]
    .filter((d) => d.status === 'open' || d.status === 'missed')
    .sort((a, b) => (a.dueAt < b.dueAt ? -1 : 1))[0];
  return (
    <dl className="grid grid-cols-1 gap-2 md:grid-cols-4" data-testid="dossier-summary">
      <div>
        <dt className="text-xs text-muted-foreground">{t('table.status')}</dt>
        <dd>{t(`statuses.${status}` as 'statuses.decided')}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">{t('table.deadline')}</dt>
        <dd>
          {next ? (
            <span className="flex flex-col">
              <span className="text-xs">
                {t(`rules.${next.rule}` as 'rules.M4_RECALL_HC_INITIAL_24H')}
              </span>
              <CountdownLabel dueAt={next.dueAt} hourly={hourly(next.rule)} />
            </span>
          ) : (
            t('full.noDeadline')
          )}
        </dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">{t('table.owner')}</dt>
        <dd>{t(`roles.${ownerRole}` as 'roles.qa')}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">{t('table.nextAction')}</dt>
        <dd>{t(`actions.${nextAction}` as 'actions.none')}</dd>
      </div>
    </dl>
  );
}

/** Champ de formulaire étiqueté. */
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span>{label}</span>
      {children}
    </label>
  );
}

const INPUT =
  'min-h-11 rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-foreground hover:border-primary focus-visible:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';
const BUTTON = 'w-fit rounded-md border border-border px-4 py-2 disabled:opacity-60';

/** Date-heure locale (champ `datetime-local`) → ISO UTC. */
const toIso = (local: string) => new Date(local).toISOString();

/** Formulaire envoyé avec un état d'erreur et de succès. */
function useSubmit<T>(fn: () => Promise<T>) {
  const [error, setError] = useState<unknown>();
  const [result, setResult] = useState<T>();
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      setResult(await fn());
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return { submit, error, result, busy };
}

// ───────────────────────────── Formulaires de saisie ─────────────────────────────

/** E3 (saisie) : réception d'une plainte qualité (jour 0 = réception ; PII chiffrée). */
export function ComplaintForm() {
  const t = useTranslations('m4');
  const [v, setV] = useState({
    receivedAt: '',
    channel: 'phone',
    reporterType: 'pharmacist',
    productPresentationId: '',
    category: 'quality_defect',
    description: '',
    hasAdverseEvent: false,
  });
  const s = useSubmit(() =>
    m4Forms.createComplaint({ ...v, receivedAt: toIso(v.receivedAt) } as never),
  );
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('full.complaint.title')} intro={t('full.complaint.intro')} />
      <form className="flex max-w-xl flex-col gap-3" onSubmit={s.submit}>
        <Field label={t('full.complaint.receivedAt')}>
          <input
            required
            type="datetime-local"
            className={INPUT}
            value={v.receivedAt}
            onChange={(e) => setV({ ...v, receivedAt: e.target.value })}
          />
        </Field>
        <Field label={t('full.complaint.channel')}>
          <select
            className={INPUT}
            value={v.channel}
            onChange={(e) => setV({ ...v, channel: e.target.value })}
          >
            {['phone', 'email', 'web', 'wholesaler', 'licensor', 'hc'].map((c) => (
              <option key={c} value={c}>
                {t(`full.channels.${c}` as 'full.channels.phone')}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('full.complaint.presentation')}>
          <input
            required
            className={INPUT}
            value={v.productPresentationId}
            onChange={(e) => setV({ ...v, productPresentationId: e.target.value })}
          />
        </Field>
        <Field label={t('full.complaint.category')}>
          <select
            className={INPUT}
            value={v.category}
            onChange={(e) => setV({ ...v, category: e.target.value })}
          >
            {['quality_defect', 'counterfeit_suspected', 'packaging', 'other'].map((c) => (
              <option key={c} value={c}>
                {t(`full.categories.${c}` as 'full.categories.other')}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('full.complaint.description')}>
          <textarea
            required
            className={INPUT}
            value={v.description}
            onChange={(e) => setV({ ...v, description: e.target.value })}
          />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={v.hasAdverseEvent}
            onChange={(e) => setV({ ...v, hasAdverseEvent: e.target.checked })}
          />
          {t('full.complaint.adverseEvent')}
        </label>
        <button type="submit" className={BUTTON} disabled={s.busy}>
          {t('full.save')}
        </button>
      </form>
      {s.error ? <ErrorAlert error={s.error} /> : null}
      {s.result ? (
        <Section title={s.result.number}>
          <DossierSummary
            status={s.result.status}
            deadlines={[]}
            ownerRole="qa"
            nextAction="triage"
          />
        </Section>
      ) : null}
    </div>
  );
}

const ANNEX_A = Array.from({ length: 11 }, (_, i) => `A${i + 1}`);

/** E4 : évaluation des risques pour la santé (assistant ; classe proposée). */
export function HhaForm() {
  const t = useTranslations('m4');
  const [v, setV] = useState({
    hazard: '',
    exposedPopulation: '',
    probability: 'medium',
    severity: 'serious',
    shortageRisk: false,
    answers: Object.fromEntries(ANNEX_A.map((c) => [c, ''])) as Record<string, string>,
  });
  const s = useSubmit(() =>
    m4Forms.createHha({
      sourceType: 'deviation',
      hazard: v.hazard,
      exposedPopulation: v.exposedPopulation,
      probability: v.probability,
      severity: v.severity,
      shortageRisk: v.shortageRisk,
      medicalNecessity: {
        sections: ANNEX_A.filter((c) => v.answers[c]).map((code) => ({
          code,
          answer: v.answers[code] as string,
        })),
      },
    } as never),
  );
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('full.hha.title')} intro={t('full.hha.intro')} />
      <form className="flex max-w-2xl flex-col gap-3" onSubmit={s.submit}>
        <Field label={t('full.hha.hazard')}>
          <textarea
            required
            className={INPUT}
            value={v.hazard}
            onChange={(e) => setV({ ...v, hazard: e.target.value })}
          />
        </Field>
        <Field label={t('full.hha.exposure')}>
          <textarea
            required
            className={INPUT}
            value={v.exposedPopulation}
            onChange={(e) => setV({ ...v, exposedPopulation: e.target.value })}
          />
        </Field>
        <div className="flex gap-3">
          <Field label={t('full.hha.probability')}>
            <select
              className={INPUT}
              value={v.probability}
              onChange={(e) => setV({ ...v, probability: e.target.value })}
            >
              {['low', 'medium', 'high'].map((c) => (
                <option key={c} value={c}>
                  {t(`full.levels.${c}` as 'full.levels.low')}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('full.hha.severity')}>
            <select
              className={INPUT}
              value={v.severity}
              onChange={(e) => setV({ ...v, severity: e.target.value })}
            >
              {['minor', 'moderate', 'serious', 'life_threatening'].map((c) => (
                <option key={c} value={c}>
                  {t(`full.severities.${c}` as 'full.severities.minor')}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-semibold">{t('full.hha.annexA')}</legend>
          {ANNEX_A.map((c) => (
            <Field key={c} label={t('full.hha.section', { code: c })}>
              <input
                required={c === 'A1'}
                className={INPUT}
                value={v.answers[c]}
                onChange={(e) => setV({ ...v, answers: { ...v.answers, [c]: e.target.value } })}
              />
            </Field>
          ))}
        </fieldset>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={v.shortageRisk}
            onChange={(e) => setV({ ...v, shortageRisk: e.target.checked })}
          />
          {t('full.hha.shortageRisk')}
        </label>
        <button type="submit" className={BUTTON} disabled={s.busy}>
          {t('full.save')}
        </button>
      </form>
      {s.error ? <ErrorAlert error={s.error} /> : null}
      {s.result ? (
        <Section title={s.result.number}>
          <p data-testid="proposed-class">
            {t('full.hha.proposed', { cls: s.result.proposedClass ?? '—' })}
          </p>
          <DossierSummary status="under_hha" deadlines={[]} ownerRole="qa" nextAction="decide" />
        </Section>
      ) : null}
    </div>
  );
}

/** E10 (saisie) : incident de substance désignée (jour 0 à la minute, jamais futur). */
export function IncidentForm({ defaultLicence = '' }: { defaultLicence?: string }) {
  const t = useTranslations('m4');
  const [v, setV] = useState({
    facilityLicenceId: defaultLicence,
    knowledgeAt: '',
    description: '',
    substanceId: '',
    qtyUnits: 1,
  });
  const s = useSubmit(() =>
    m4Forms.createIncident({
      facilityLicenceId: v.facilityLicenceId,
      knowledgeAt: toIso(v.knowledgeAt),
      description: v.description,
      lines: [{ substanceId: v.substanceId, qtyUnits: Number(v.qtyUnits) }],
    } as never),
  );
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('full.incident.title')} intro={t('full.incident.intro')} />
      <form className="flex max-w-xl flex-col gap-3" onSubmit={s.submit}>
        <Field label={t('full.incident.licence')}>
          <input
            required
            className={INPUT}
            value={v.facilityLicenceId}
            onChange={(e) => setV({ ...v, facilityLicenceId: e.target.value })}
          />
        </Field>
        <Field label={t('full.incident.knowledgeAt')}>
          <input
            required
            type="datetime-local"
            className={INPUT}
            value={v.knowledgeAt}
            onChange={(e) => setV({ ...v, knowledgeAt: e.target.value })}
          />
        </Field>
        <Field label={t('full.incident.description')}>
          <textarea
            required
            className={INPUT}
            value={v.description}
            onChange={(e) => setV({ ...v, description: e.target.value })}
          />
        </Field>
        <Field label={t('full.incident.substance')}>
          <input
            required
            className={INPUT}
            value={v.substanceId}
            onChange={(e) => setV({ ...v, substanceId: e.target.value })}
          />
        </Field>
        <Field label={t('full.incident.qty')}>
          <input
            required
            type="number"
            min={1}
            className={INPUT}
            value={v.qtyUnits}
            onChange={(e) => setV({ ...v, qtyUnits: Number(e.target.value) })}
          />
        </Field>
        <button type="submit" className={BUTTON} disabled={s.busy}>
          {t('full.save')}
        </button>
      </form>
      {s.error ? <ErrorAlert error={s.error} /> : null}
      {s.result ? (
        <p>
          <Link
            href={`/m4/rsd/incidents/${s.result.id}`}
            className="font-semibold text-primary-strong underline"
          >
            {s.result.number}
          </Link>
        </p>
      ) : null}
    </div>
  );
}

/** Prochaine action d'un incident RSD selon son état. */
const INCIDENT_NEXT: Record<string, string> = {
  detected: 'qualify_or_report_police',
  qualified: 'report_police',
  police_reported: 'report_minister',
  hc_reported: 'investigate',
  investigated: 'close',
  recorded: 'close',
};

/** E10 (détail) : incident RSD avec ses échéances (police 24 h, ministre 72 h). */
export function IncidentDetail({ id }: { id: string }) {
  const t = useTranslations('m4');
  const fmt = useFormatDateTime();
  const q = useApi(() => m4Forms.incident(id), [id]);
  const i = q.data as (NonNullable<typeof q.data> & { deadlines?: DeadlineLike[] }) | undefined;
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      {q.loading ? <Loading /> : null}
      {q.error ? <ErrorAlert error={q.error} /> : null}
      {i ? (
        <>
          <PageHeader
            title={i.number}
            intro={t('full.incident.knowledge', { at: fmt(i.knowledgeAt) })}
          />
          <DossierSummary
            status={i.status}
            deadlines={i.deadlines ?? []}
            ownerRole="qp_rsd"
            nextAction={INCIDENT_NEXT[i.status] ?? 'none'}
          />
          <Section title={t('full.incident.lines')}>
            <ul>
              {i.lines.map((l, n) => (
                <li key={n}>
                  {t('full.incident.line', { units: l.qtyUnits, mg: l.qtyBase ?? '—' })}
                </li>
              ))}
            </ul>
          </Section>
        </>
      ) : null}
    </div>
  );
}

// ───────────────────────────── Écrans E6, E7, E9 ─────────────────────────────

/** E6 : destinataires du rappel (avis, accusés, réponses, quantités, relances). */
export function ConsigneesScreen({ id }: { id: string }) {
  const t = useTranslations('m4');
  const fmt = useFormatDateTime();
  const q = useApi(() => m4Forms.consignees(id), [id]);
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('full.consignees.title')} intro={t('full.consignees.intro')} />
      {q.loading ? <Loading /> : null}
      {q.error ? <ErrorAlert error={q.error} /> : null}
      {q.data ? (
        <table className="w-full text-left text-sm" data-testid="consignees">
          <caption className="sr-only">{t('full.consignees.title')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('full.consignees.level')}</th>
              <th scope="col">{t('full.consignees.shipped')}</th>
              <th scope="col">{t('full.consignees.notified')}</th>
              <th scope="col">{t('full.consignees.ack')}</th>
              <th scope="col">{t('full.consignees.returned')}</th>
              <th scope="col">{t('full.consignees.followUps')}</th>
            </tr>
          </thead>
          <tbody>
            {q.data.consignees.map((c) => (
              <tr key={c.id} className="border-t border-border">
                <th scope="row" className="font-normal">
                  {t(`full.levelsDist.${c.level}` as 'full.levelsDist.wholesaler')}
                </th>
                <td>{c.shippedByLot.reduce((n, l) => n + l.qtyUnits, 0)}</td>
                <td>{fmt(c.notifiedAt)}</td>
                <td>{c.ackReceivedAt ? fmt(c.ackReceivedAt) : t('full.consignees.noAck')}</td>
                <td>{c.qtyReturned}</td>
                <td>{c.followUpCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </div>
  );
}

/** E7 : prévision des pénuries (signaux, couverture, rupture projetée). */
export function ForecastScreen() {
  const t = useTranslations('m4');
  const q = useApi(() => m4Forms.signals(), []);
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('full.forecast.title')} intro={t('full.forecast.intro')} />
      {q.loading ? <Loading /> : null}
      {q.error ? <ErrorAlert error={q.error} /> : null}
      {q.data ? (
        <table className="w-full text-left text-sm" data-testid="signals">
          <caption className="sr-only">{t('full.forecast.title')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('full.forecast.presentation')}</th>
              <th scope="col">{t('full.forecast.cover')}</th>
              <th scope="col">{t('full.forecast.stockout')}</th>
              <th scope="col">{t('table.nextAction')}</th>
            </tr>
          </thead>
          <tbody>
            {q.data.items.map((s) => (
              <tr key={s.id} className="border-t border-border">
                <th scope="row" className="font-mono text-xs font-normal">
                  {s.productPresentationId}
                </th>
                <td>{t('full.forecast.weeks', { n: s.weeksOfCover })}</td>
                <td>{s.projectedStockoutDate ?? '—'}</td>
                <td>{t('actions.confirm_or_dismiss')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </div>
  );
}

/** E9 : surveillance des DIN sans vente (12 mois ; avis au ministre en 30 jours). */
export function NoSaleScreen() {
  const t = useTranslations('m4');
  const q = useApi(() => m4Forms.noSale(), []);
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('full.noSale.title')} intro={t('full.noSale.intro')} />
      {q.loading ? <Loading /> : null}
      {q.error ? <ErrorAlert error={q.error} /> : null}
      {q.data ? (
        <table className="w-full text-left text-sm" data-testid="no-sale">
          <caption className="sr-only">{t('full.noSale.title')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('full.noSale.din')}</th>
              <th scope="col">{t('full.noSale.lastSale')}</th>
              <th scope="col">{t('full.noSale.periodEnd')}</th>
              <th scope="col">{t('table.deadline')}</th>
            </tr>
          </thead>
          <tbody>
            {q.data.items.map((w) => (
              <tr key={w.productPresentationId} className="border-t border-border">
                <th scope="row" className="font-normal">
                  {w.din}
                </th>
                <td>{w.lastSaleAt ?? '—'}</td>
                <td>{w.periodEndAt ?? '—'}</td>
                <td>
                  {w.deadline ? (
                    <CountdownLabel dueAt={w.deadline.dueAt} hourly={false} />
                  ) : (
                    t('full.noDeadline')
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </div>
  );
}

// ───────────────────────────── Écrans E11 à E17 ─────────────────────────────

/** E11 : feuille d'inventaire physique (écarts en temps réel avec le théorique). */
export function CountScreen() {
  const t = useTranslations('m4');
  const [lines, setLines] = useState([{ lot: '', theoretical: 0, physical: 0 }]);
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('full.count.title')} intro={t('full.count.intro')} />
      <table className="w-full text-left text-sm" data-testid="count-sheet">
        <caption className="sr-only">{t('full.count.title')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('full.count.lot')}</th>
            <th scope="col">{t('full.count.theoretical')}</th>
            <th scope="col">{t('full.count.physical')}</th>
            <th scope="col">{t('full.count.variance')}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, n) => {
            const set = (patch: Partial<typeof l>) =>
              setLines(lines.map((x, k) => (k === n ? { ...x, ...patch } : x)));
            const variance = l.physical - l.theoretical;
            return (
              <tr key={n} className="border-t border-border">
                <td>
                  <input
                    aria-label={t('full.count.lot')}
                    className={INPUT}
                    value={l.lot}
                    onChange={(e) => set({ lot: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    aria-label={t('full.count.theoretical')}
                    type="number"
                    className={INPUT}
                    value={l.theoretical}
                    onChange={(e) => set({ theoretical: Number(e.target.value) })}
                  />
                </td>
                <td>
                  <input
                    aria-label={t('full.count.physical')}
                    type="number"
                    className={INPUT}
                    value={l.physical}
                    onChange={(e) => set({ physical: Number(e.target.value) })}
                  />
                </td>
                <td data-testid="variance" className={variance !== 0 ? 'font-semibold' : ''}>
                  {variance}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <button
        type="button"
        className={BUTTON}
        onClick={() => setLines([...lines, { lot: '', theoretical: 0, physical: 0 }])}
      >
        {t('full.count.addLine')}
      </button>
      <p className="text-sm text-muted-foreground">{t('full.count.signNote')}</p>
    </div>
  );
}

/** E12 : rapport mensuel RSD (lignes en unités, écarts, rattachement, signature). */
export function MonthlyScreen({ id }: { id: string }) {
  const t = useTranslations('m4');
  const q = useApi(() => m4Forms.monthly(id), [id]);
  const r = q.data;
  const unreconciled = r?.lines.filter(
    (l) => Number(l.variance) !== 0 && l.varianceIncidentIds.length === 0,
  );
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      {q.loading ? <Loading /> : null}
      {q.error ? <ErrorAlert error={q.error} /> : null}
      {r ? (
        <>
          <PageHeader title={r.number} intro={t('full.monthly.intro', { period: r.period })} />
          <DossierSummary
            status={r.status}
            deadlines={[]}
            ownerRole="qp_rsd"
            nextAction={unreconciled && unreconciled.length > 0 ? 'reconcile' : 'sign_and_submit'}
          />
          <table className="w-full text-left text-sm" data-testid="monthly-lines">
            <caption className="sr-only">{r.number}</caption>
            <thead>
              <tr>
                <th scope="col">{t('full.monthly.unit')}</th>
                <th scope="col">{t('full.monthly.opening')}</th>
                <th scope="col">{t('full.monthly.received')}</th>
                <th scope="col">{t('full.monthly.sold')}</th>
                <th scope="col">{t('full.monthly.closing')}</th>
                <th scope="col">{t('full.monthly.physical')}</th>
                <th scope="col">{t('full.monthly.variance')}</th>
              </tr>
            </thead>
            <tbody>
              {r.lines.map((l, n) => (
                <tr key={n} className="border-t border-border">
                  <th scope="row" className="font-normal">
                    {l.unit}
                  </th>
                  <td>{l.opening}</td>
                  <td>{l.received}</td>
                  <td>{l.sold}</td>
                  <td>{l.closingTheoretical}</td>
                  <td>{l.physicalCount}</td>
                  <td>{l.variance}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
    </div>
  );
}

/** E13 : destruction (demande, autorisation, témoins, déclaration). */
export function DestructionScreen({ id }: { id: string }) {
  const t = useTranslations('m4');
  const fmt = useFormatDateTime();
  const q = useApi(() => m4Forms.destruction(id), [id]);
  const d = q.data;
  const next: Record<string, string> = {
    planned: 'request_authorization',
    scheduled: 'perform',
    request_signed: 'send_request',
    request_sent: 'record_authorization',
    authorized: 'perform',
    performed: 'sign_declaration',
    declaration_signed: 'close',
  };
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      {q.loading ? <Loading /> : null}
      {q.error ? <ErrorAlert error={q.error} /> : null}
      {d ? (
        <>
          <PageHeader
            title={d.number}
            intro={t('full.destruction.intro', { at: fmt(d.plannedAt) })}
          />
          <DossierSummary
            status={d.status}
            deadlines={[]}
            ownerRole="qp_rsd"
            nextAction={next[d.status] ?? 'none'}
          />
        </>
      ) : null}
    </div>
  );
}

/** E14 : retour (autorisation, commande écrite, réception, quarantaine, décision AQ). */
export function ReturnScreen({ id }: { id: string }) {
  const t = useTranslations('m4');
  const q = useApi(() => m4Forms.returnOf(id), [id]);
  const r = q.data;
  const next: Record<string, string> = {
    requested: 'authorize',
    authorized: 'receive',
    in_transit: 'receive',
    received: 'qa_decide',
    quarantined: 'qa_decide',
  };
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      {q.loading ? <Loading /> : null}
      {q.error ? <ErrorAlert error={q.error} /> : null}
      {r ? (
        <>
          <PageHeader
            title={r.number}
            intro={t(r.controlled ? 'full.return.controlled' : 'full.return.standard')}
          />
          <DossierSummary
            status={r.status}
            deadlines={[]}
            ownerRole={r.controlled ? 'qp_rsd' : 'qa'}
            nextAction={next[r.status] ?? 'none'}
          />
        </>
      ) : null}
    </div>
  );
}

const REGISTERS = [
  'receipts',
  'sales',
  'storage',
  'orders',
  'shipments',
  'explained_losses',
  'destructions',
  'returns',
] as const;

/** E15 : registres RSD (art. 75 à 84), export CSV horodaté avec trace d'audit. */
export function RegistersScreen() {
  const t = useTranslations('m4');
  const [from, setFrom] = useState('2027-01-01');
  const [to, setTo] = useState('2027-01-31');
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('full.registers.title')} intro={t('full.registers.intro')} />
      <div className="flex gap-3">
        <Field label={t('full.registers.from')}>
          <input
            type="date"
            className={INPUT}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </Field>
        <Field label={t('full.registers.to')}>
          <input type="date" className={INPUT} value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
      </div>
      <ul className="flex flex-col gap-1" data-testid="registers">
        {REGISTERS.map((k) => (
          <li key={k}>
            <a
              className="font-semibold text-primary-strong underline"
              href={m4Forms.registerUrl(k, from, to)}
            >
              {t(`full.registers.kinds.${k}` as 'full.registers.kinds.receipts')}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** E16 : imports (lots, erreurs par ligne, téléversement, acceptation). */
export function ImportsScreen() {
  const t = useTranslations('m4');
  const fmt = useFormatDateTime();
  const q = useApi(() => m4Forms.imports(), []);
  const [selected, setSelected] = useState<M4ImportBatch>();
  const errors = useApi(
    () => (selected ? m4Forms.importErrors(selected.id) : Promise.resolve([])),
    [selected?.id],
  );
  const [file, setFile] = useState<File>();
  const [manifest, setManifest] = useState<File>();
  const s = useSubmit(async () => {
    if (!file || !manifest) throw new Error('fichier');
    const b = await m4Forms.upload(file, manifest);
    q.reload();
    return b;
  });
  const [acceptError, setAcceptError] = useState<unknown>();
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('full.imports.title')} intro={t('full.imports.intro')} />
      <form className="flex flex-wrap items-end gap-3" onSubmit={s.submit}>
        <Field label={t('full.imports.file')}>
          <input
            type="file"
            accept=".csv,.jsonl"
            onChange={(e) => setFile(e.target.files?.[0] ?? undefined)}
          />
        </Field>
        <Field label={t('full.imports.manifest')}>
          <input
            type="file"
            accept=".json"
            onChange={(e) => setManifest(e.target.files?.[0] ?? undefined)}
          />
        </Field>
        <button type="submit" className={BUTTON} disabled={s.busy || !file || !manifest}>
          {t('full.imports.upload')}
        </button>
      </form>
      {s.error ? <ErrorAlert error={s.error} /> : null}
      {q.loading ? <Loading /> : null}
      {q.error ? <ErrorAlert error={q.error} /> : null}
      {q.data ? (
        <table className="w-full text-left text-sm" data-testid="imports">
          <caption className="sr-only">{t('full.imports.title')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('full.imports.kind')}</th>
              <th scope="col">{t('table.status')}</th>
              <th scope="col">{t('full.imports.rows')}</th>
              <th scope="col">{t('full.imports.received')}</th>
              <th scope="col">{t('table.nextAction')}</th>
            </tr>
          </thead>
          <tbody>
            {q.data.items.map((b) => (
              <tr key={b.id} className="border-t border-border">
                <th scope="row" className="font-normal">
                  <button
                    type="button"
                    className="font-semibold text-primary-strong underline"
                    onClick={() => setSelected(b)}
                  >
                    {t(`full.imports.kinds.${b.kind}` as 'full.imports.kinds.sales')}
                  </button>
                </th>
                <td>
                  {t(`full.imports.statuses.${b.status}` as 'full.imports.statuses.accepted')}
                </td>
                <td>
                  {t('full.imports.counts', {
                    rows: b.rowCount,
                    errors: b.errorCount,
                    warnings: b.warningCount,
                  })}
                </td>
                <td>{fmt(b.receivedAt)}</td>
                <td>
                  {b.status === 'validating' ? (
                    <button
                      type="button"
                      className={BUTTON}
                      onClick={() =>
                        m4Forms.acceptImport(b.id).then(q.reload, (e: unknown) => setAcceptError(e))
                      }
                    >
                      {t('full.imports.accept')}
                    </button>
                  ) : (
                    t('actions.none')
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {acceptError ? <ErrorAlert error={acceptError} /> : null}
      {selected && errors.data ? (
        <Section title={t('full.imports.errors')}>
          <ul data-testid="import-errors">
            {errors.data.map((e) => (
              <li key={e.id}>
                {t('full.imports.errorLine', { row: e.rowNumber, field: e.field ?? '—' })} ·{' '}
                <code>{e.code}</code>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}

/** E17 : paramètres de M4 (seuils de perte explicable ; autres paramètres par M0, avec raison). */
export function SettingsScreen() {
  const t = useTranslations('m4');
  const q = useApi(() => m4Forms.thresholds(), []);
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('full.settings.title')} intro={t('full.settings.intro')} />
      <Section title={t('full.settings.thresholds')}>
        {q.loading ? <Loading /> : null}
        {q.error ? <ErrorAlert error={q.error} /> : null}
        {q.data ? (
          <table className="w-full text-left text-sm" data-testid="thresholds">
            <caption className="sr-only">{t('full.settings.thresholds')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('full.settings.scope')}</th>
                <th scope="col">{t('full.settings.max')}</th>
                <th scope="col">{t('full.settings.validity')}</th>
                <th scope="col">{t('table.status')}</th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((x) => (
                <tr key={x.id} className="border-t border-border">
                  <th scope="row" className="font-normal">
                    {x.scope}
                  </th>
                  <td>{t('full.settings.percent', { n: x.maxPercent })}</td>
                  <td>
                    {x.validFrom} → {x.validTo ?? '…'}
                  </td>
                  <td>{x.approvedAt ? t('full.settings.approved') : t('full.settings.pending')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </Section>
      <p className="text-sm text-muted-foreground">{t('full.settings.others')}</p>
    </div>
  );
}
