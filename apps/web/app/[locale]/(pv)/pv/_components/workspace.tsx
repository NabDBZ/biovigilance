'use client';

/**
 * Poste de travail du cas (§9.4) : bandeau (numéro, état, échéance avec compte à rebours à la
 * minute, rôle responsable, prochaine action, gravité, pays) et onglets : Général (déclarants,
 * patient : PII masquées par défaut, démasquage motivé et audité), Codage MedDRA (§9.5), Triage,
 * Récit, Causalité, Revue et signature (réauthentification), Envoi E2B (§9.7) et Accusés (§9.8).
 */
import { M1_UNMASK_REASONS, WHO_UMC_CATEGORIES, type M1UnmaskReason } from '@biovigil/contracts/m1';
import {
  Badge,
  Button,
  HelpHint,
  ICON_PROPS,
  StepIndicator,
  TabPanel,
  Tabs,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { Globe, UserRound } from 'lucide-react';
import { useLocale } from 'next-intl';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import {
  m1Api,
  type CaseWorkspace,
  type MeddraHit,
  type MessageView,
  type ReactionInput,
} from '../_lib/api-client';
import { startM1Signature } from '../_lib/sign';
import { CaseActions } from './case-actions';
import { CaseStatusBadge, SeriousnessBadge } from './case-status';
import { NarrativeEditor } from './narrative-editor';
import {
  DateTime,
  Due,
  ErrorText,
  Field,
  PiiValue,
  PvPage,
  Status,
  inputClass,
  useApi,
  useM1T,
} from './common';

/** Formes affichées des sections (stockage ; champs PII masqués par défaut). */
interface Sections {
  reporters?: Record<string, unknown>[];
  patient?: Record<string, unknown>;
  products?: { seq: number; nameAsReported: string; role: string }[];
  reactions?: (Record<string, unknown> & {
    seq: number;
    verbatim: string;
    verbatimLanguage: string;
    lltCode?: number;
    ptCode?: number;
    primarySocCode?: number;
    meddraVersion?: string;
    seriousnessSource: string;
  })[];
  narrative?: { narrativeEn?: string; narrativeFr?: string };
  decisions?: { ruleCode?: string; required?: boolean }[];
}

const TABS = [
  'general',
  'coding',
  'triage',
  'narrative',
  'causality',
  'review',
  'e2b',
  'acks',
] as const;
type Tab = (typeof TABS)[number];

const SERIOUS = [
  'seriousDeath',
  'seriousLifeThreat',
  'seriousHospital',
  'seriousDisability',
  'seriousCongenital',
  'seriousOtherMedical',
] as const;

/** Action réussie : message traduit. */
function Done({ text }: { text?: string }) {
  return text ? (
    <p
      role="status"
      className="rounded-md border border-success/30 border-l-4 border-l-success bg-success-soft px-4 py-3 font-semibold text-success"
    >
      {text}
    </p>
  ) : null;
}

/** Bouton d'action asynchrone avec erreur traduite. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [done, setDone] = useState<string>();
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    setError(undefined);
    setDone(undefined);
    try {
      await fn();
      setDone(ok);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, done, run };
}

const STEPS = [
  'data_entry',
  'coding',
  'triage',
  'medical_review',
  'approval',
  'submission',
  'acknowledged',
] as const;

/** Étape d'avancement d'un état du cas (tout terminé pour un cas clos ou annulé). */
function stepOf(status: string): number {
  if (status.startsWith('submission') || status === 'submitted') return 5;
  const i = (STEPS as readonly string[]).indexOf(status);
  return i >= 0 ? i : STEPS.length;
}

/** Bandeau du cas : état, gravité, avancement en étapes, prochaine étape, responsable, échéance. */
function Banner({ w }: { w: CaseWorkspace }) {
  const t = useM1T('m1');
  const c = w.case;
  return (
    <section
      aria-label={t('workspace.banner')}
      className="overflow-hidden rounded-xl border border-border bg-surface shadow-card"
      data-testid="case-banner"
    >
      <div className="flex flex-col gap-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">{t('workspace.status')}</span>
            <span data-testid="case-status">
              <CaseStatusBadge status={c.status} />
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">{t('workspace.seriousness')}</span>
            <SeriousnessBadge serious={c.isSerious} />
            <HelpHint label={t('help.seriousLabel')}>{t('help.serious')}</HelpHint>
          </div>
          <div className="flex items-center gap-2">
            <Globe {...ICON_PROPS} className="size-4 text-muted-foreground" />
            <span className="text-sm text-muted-foreground">{t('workspace.country')}</span>
            <span className="font-semibold">{c.occurrenceCountry ?? t('common.empty')}</span>
          </div>
        </div>
        <StepIndicator
          label={t('workspace.progress')}
          steps={STEPS.map((id) => ({ id, label: t(`workspace.steps.${id}`) }))}
          current={stepOf(c.status)}
          srCompleted={t('workspace.stepDone')}
          srCurrent={t('workspace.stepCurrent')}
        />
      </div>
      <dl className="grid gap-px border-t border-border bg-border md:grid-cols-3">
        <div className="flex flex-col gap-1 bg-accent-soft/60 p-5 sm:px-6">
          <dt className="text-sm font-semibold tracking-wide text-accent-strong uppercase">
            {t('workspace.nextAction')}
          </dt>
          <dd
            className="font-display text-xl font-semibold text-primary-strong"
            data-testid="case-next"
          >
            {t(`next.${c.nextAction}`)}
          </dd>
        </div>
        <div className="flex flex-col gap-1 bg-surface p-5 sm:px-6">
          <dt className="text-sm text-muted-foreground">{t('workspace.owner')}</dt>
          <dd className="flex items-center gap-2 font-semibold">
            <UserRound {...ICON_PROPS} className="size-5 text-primary" />
            <span data-testid="case-owner">{t(`roles.${c.ownerRole}`)}</span>
          </dd>
        </div>
        <div className="flex flex-col gap-1.5 bg-surface p-5 sm:px-6">
          <dt className="text-sm text-muted-foreground">{t('workspace.deadline')}</dt>
          <dd className="flex flex-col gap-1">
            <Due dueAt={w.nearestDeadline?.dueAt} />
            {w.nearestDeadline ? (
              <span className="text-sm text-muted-foreground">
                {t(`rules.${w.nearestDeadline.rule}`)}
              </span>
            ) : null}
          </dd>
        </div>
      </dl>
    </section>
  );
}

/** Onglet Général : déclarants et patient, démasquage motivé. */
function GeneralTab({
  w,
  onUnmask,
}: {
  w: CaseWorkspace;
  onUnmask: (reason: M1UnmaskReason | undefined) => void;
}) {
  const t = useM1T('m1.workspace.general');
  const tm = useM1T('m1');
  const id = useId();
  const s = w.sections as Sections;
  const [reason, setReason] = useState<M1UnmaskReason | ''>('');
  const reporterFields = ['givenName', 'familyName', 'phone', 'email'];
  const patientFields = ['initials', 'birthDate'];
  return (
    <div>
      <dl className="mb-4 grid gap-2 md:grid-cols-2">
        <div>
          <dt className="text-sm text-muted-foreground">{t('caseNumber')}</dt>
          <dd className="font-mono">{w.case.caseNumber}</dd>
        </div>
        <div>
          <dt className="flex items-center gap-2 text-sm text-muted-foreground">
            {t('day0')}
            <HelpHint label={tm('help.day0Label')}>{tm('help.day0')}</HelpHint>
          </dt>
          <dd>
            <DateTime iso={w.case.day0At} />
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">{t('version')}</dt>
          <dd>
            {t('versionValue', {
              no: w.version.versionNo,
              kind: tm(`versionKinds.${w.version.kind}`),
            })}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">{t('meddra')}</dt>
          <dd>{w.version.meddraVersion}</dd>
        </div>
      </dl>
      <h2 className="mb-3 font-display text-xl font-semibold text-primary-strong">
        {t('reporters')}
      </h2>
      {(s.reporters ?? []).map((r, i) => (
        <dl key={i} className="mb-2 grid gap-1 md:grid-cols-4" data-testid="reporter">
          {reporterFields.map((f) => (
            <div key={f}>
              <dt className="text-sm text-muted-foreground">{t(`fields.${f}`)}</dt>
              <dd>
                <PiiValue value={r[f]} />
              </dd>
            </div>
          ))}
        </dl>
      ))}
      <h2 className="mb-3 font-display text-xl font-semibold text-primary-strong">
        {t('patient')}
      </h2>
      {s.patient ? (
        <dl className="mb-4 grid gap-1 md:grid-cols-4" data-testid="patient">
          {patientFields.map((f) => (
            <div key={f}>
              <dt className="text-sm text-muted-foreground">{t(`fields.${f}`)}</dt>
              <dd>
                <PiiValue value={s.patient?.[f]} />
              </dd>
            </div>
          ))}
          <div>
            <dt className="text-sm text-muted-foreground">{t('fields.sex')}</dt>
            <dd>{tm(`sexes.${String(s.patient.sex ?? 'unknown')}`)}</dd>
          </div>
        </dl>
      ) : (
        <p>{tm('common.empty')}</p>
      )}
      {w.unmasked ? (
        <div
          className="rounded-lg border border-warning bg-warning-soft p-3"
          data-testid="unmasked-notice"
        >
          <p>
            {t('unmaskedNotice', {
              reason: t(`reasons.${w.unmaskReason ?? 'data_quality_check'}`),
            })}
          </p>
          <Button className="mt-2" variant="secondary" onClick={() => onUnmask(undefined)}>
            {t('mask')}
          </Button>
        </div>
      ) : (
        <form
          className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-surface p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (reason) onUnmask(reason);
          }}
        >
          <Field id={`${id}-reason`} label={t('unmaskReason')} hint={t('unmaskHint')}>
            <select
              id={`${id}-reason`}
              required
              className={inputClass}
              value={reason}
              aria-describedby={`${id}-reason-hint`}
              onChange={(e) => setReason(e.target.value as M1UnmaskReason)}
            >
              <option value="">{tm('intake.form.choose')}</option>
              {M1_UNMASK_REASONS.map((r) => (
                <option key={r} value={r}>
                  {t(`reasons.${r}`)}
                </option>
              ))}
            </select>
          </Field>
          <Button type="submit" disabled={!reason}>
            {t('unmask')}
          </Button>
        </form>
      )}
    </div>
  );
}

/** Réaction stockée → entrée du contrat (`reactionSchema`), terme MedDRA remplacé si fourni. */
function reactionInput(
  r: NonNullable<Sections['reactions']>[number],
  term?: MeddraHit,
): ReactionInput {
  const bool = (k: string) => r[k] === true;
  return {
    seq: r.seq,
    verbatim: r.verbatim,
    verbatimLanguage: r.verbatimLanguage,
    term: term
      ? {
          meddraVersion: term.version,
          lltCode: term.lltCode,
          ptCode: term.ptCode,
          primarySocCode: term.primarySocCode,
        }
      : {
          meddraVersion: r.meddraVersion ?? '',
          lltCode: r.lltCode ?? 0,
          ...(r.ptCode ? { ptCode: r.ptCode } : {}),
          ...(r.primarySocCode ? { primarySocCode: r.primarySocCode } : {}),
        },
    seriousDeath: bool('seriousDeath'),
    seriousLifeThreat: bool('seriousLifeThreat'),
    seriousHospital: bool('seriousHospital'),
    seriousDisability: bool('seriousDisability'),
    seriousCongenital: bool('seriousCongenital'),
    seriousOtherMedical: bool('seriousOtherMedical'),
    seriousnessSource: r.seriousnessSource as ReactionInput['seriousnessSource'],
    ...(typeof r.outcome === 'string' ? { outcome: r.outcome as ReactionInput['outcome'] } : {}),
    ...(typeof r.country === 'string' ? { country: r.country } : {}),
  };
}

/** Onglet Codage MedDRA. */
function CodingTab({ w, reload }: { w: CaseWorkspace; reload: () => void }) {
  const t = useM1T('m1.workspace.coding');
  const locale = useLocale();
  const id = useId();
  const s = w.sections as Sections;
  const reactions = s.reactions ?? [];
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<MeddraHit[]>();
  const [target, setTarget] = useState(reactions[0]?.seq ?? 1);
  const a = useAction();
  const search = (e: FormEvent) => {
    e.preventDefault();
    void a.run(async () =>
      setHits(await m1Api.meddraSearch(q, locale === 'en' ? 'en' : 'fr', w.version.meddraVersion)),
    );
  };
  const code = (hit: MeddraHit) =>
    a.run(async () => {
      await m1Api.patchReactions(
        w.case.id,
        w.version.versionNo,
        reactions.map((r) => reactionInput(r, r.seq === target ? hit : undefined)),
      );
      reload();
    }, t('coded'));
  return (
    <div>
      <Table>
        <TableCaption>{t('caption', { version: w.version.meddraVersion })}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{t('verbatim')}</TableHead>
            <TableHead>{t('llt')}</TableHead>
            <TableHead>{t('pt')}</TableHead>
            <TableHead>{t('soc')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {reactions.map((r) => (
            <TableRow key={r.seq} data-testid="reaction-row">
              <TableCell>{r.verbatim}</TableCell>
              <TableCell className="font-mono">{r.lltCode ?? t('notCoded')}</TableCell>
              <TableCell className="font-mono">{r.ptCode ?? t('notCoded')}</TableCell>
              <TableCell className="font-mono">{r.primarySocCode ?? t('notCoded')}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <form onSubmit={search} className="mt-4 flex flex-wrap items-end gap-2">
        <Field id={`${id}-target`} label={t('target')}>
          <select
            id={`${id}-target`}
            className={inputClass}
            value={target}
            onChange={(e) => setTarget(Number(e.target.value))}
          >
            {reactions.map((r) => (
              <option key={r.seq} value={r.seq}>
                {r.verbatim}
              </option>
            ))}
          </select>
        </Field>
        <Field id={`${id}-q`} label={t('search')}>
          <input
            id={`${id}-q`}
            type="search"
            minLength={2}
            required
            className={inputClass}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </Field>
        <Button type="submit" disabled={a.busy}>
          {t('searchButton')}
        </Button>
      </form>
      {hits ? (
        hits.length === 0 ? (
          <p className="mt-2">{t('noHit')}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2" aria-label={t('hits')}>
            {hits.map((h) => (
              <li
                key={h.lltCode}
                className="flex flex-wrap items-center gap-2"
                data-testid="meddra-hit"
              >
                <span>{t('hit', { llt: h.lltName, pt: h.ptName, soc: h.primarySocName })}</span>
                {!h.current ? <Badge tone="warning">{t('nonCurrent')}</Badge> : null}
                <Button size="sm" onClick={() => void code(h)} disabled={a.busy}>
                  {t('use')}
                </Button>
              </li>
            ))}
          </ul>
        )
      ) : null}
      {a.error ? <ErrorText error={a.error} /> : null}
      <Done text={a.done} />
    </div>
  );
}

/** Onglet Triage : gravité (sans déclasser le déclarant), pays, nature de la source. */
function TriageTab({ w, reload }: { w: CaseWorkspace; reload: () => void }) {
  const t = useM1T('m1.workspace.triage');
  const s = w.sections as Sections;
  const a = useAction();
  const reactions = s.reactions ?? [];
  const confirm = () =>
    a.run(async () => {
      await m1Api.triage(w.case.id, w.version.versionNo, {
        reactionSeriousness: reactions.map((r) => ({
          reactionSeq: r.seq,
          seriousDeath: r.seriousDeath === true,
          seriousLifeThreat: r.seriousLifeThreat === true,
          seriousHospital: r.seriousHospital === true,
          seriousDisability: r.seriousDisability === true,
          seriousCongenital: r.seriousCongenital === true,
          seriousOtherMedical: r.seriousOtherMedical === true,
          seriousnessSource: r.seriousnessSource as never,
        })),
        expectedness: [],
        ...(w.case.occurrenceCountry ? { occurrenceCountry: w.case.occurrenceCountry } : {}),
        isDomestic: w.case.isDomestic,
        sourceNature: 'unsolicited',
        specialSituations: [],
      });
      reload();
    }, t('confirmed'));
  return (
    <div>
      <Table>
        <TableCaption>{t('caption')}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{t('reaction')}</TableHead>
            <TableHead>{t('criteria')}</TableHead>
            <TableHead>{t('source')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {reactions.map((r) => (
            <TableRow key={r.seq}>
              <TableCell>{r.verbatim}</TableCell>
              <TableCell>
                {SERIOUS.filter((k) => r[k] === true)
                  .map((k) => t(`serious.${k}`))
                  .join(', ') || t('nonSerious')}
              </TableCell>
              <TableCell>{t(`sources.${r.seriousnessSource}`)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="my-2 text-sm text-muted-foreground">{t('hint')}</p>
      <ul className="mb-2" aria-label={t('decisions')}>
        {(s.decisions ?? []).map((d, i) => (
          <li key={i} data-testid="decision">
            {d.ruleCode ? t('decision', { rule: d.ruleCode }) : t('notReportable')}
          </li>
        ))}
      </ul>
      <Button onClick={() => void confirm()} disabled={a.busy || w.case.status !== 'triage'}>
        {t('confirm')}
      </Button>
      {a.error ? <ErrorText error={a.error} /> : null}
      <Done text={a.done} />
    </div>
  );
}

/** Onglet Récit (éditeur FR/EN). */
function NarrativeTab({ w, reload }: { w: CaseWorkspace; reload: () => void }) {
  const t = useM1T('m1.workspace.narrative');
  const s = w.sections as Sections;
  const [en, setEn] = useState(s.narrative?.narrativeEn ?? '');
  const [fr, setFr] = useState(s.narrative?.narrativeFr ?? '');
  const [rev, setRev] = useState(0);
  const [lang, setLang] = useState<'en' | 'fr'>('en');
  const a = useAction();
  const draft = () =>
    a.run(async () => {
      const d = await m1Api.draftNarrative(w.case.id, w.version.versionNo);
      setEn(d.narrativeEn);
      setFr(d.narrativeFr ?? '');
      setRev((n) => n + 1);
    }, t('drafted'));
  const save = () =>
    a.run(async () => {
      await m1Api.saveNarrative(w.case.id, w.version.versionNo, {
        narrativeEn: en,
        ...(fr.trim() ? { narrativeFr: fr } : {}),
      });
      reload();
    }, t('saved'));
  return (
    <div>
      <p className="mb-2 text-sm text-muted-foreground">{t('hint')}</p>
      <div className="mb-2 flex gap-2" role="group" aria-label={t('language')}>
        {(['en', 'fr'] as const).map((l) => (
          <Button
            key={l}
            variant={lang === l ? 'primary' : 'secondary'}
            aria-pressed={lang === l}
            onClick={() => setLang(l)}
          >
            {t(l)}
          </Button>
        ))}
      </div>
      <div className="mb-3">
        <NarrativeEditor
          key={`${lang}-${rev}`}
          lang={lang}
          label={t(lang)}
          value={lang === 'en' ? en : fr}
          onChange={lang === 'en' ? setEn : setFr}
        />
      </div>
      <div className="flex gap-2">
        <Button variant="secondary" onClick={() => void draft()} disabled={a.busy}>
          {t('draft')}
        </Button>
        <Button onClick={() => void save()} disabled={a.busy || !en.trim()}>
          {t('save')}
        </Button>
      </div>
      {a.error ? <ErrorText error={a.error} /> : null}
      <Done text={a.done} />
    </div>
  );
}

interface MatrixCell {
  productSeq: number;
  reactionSeq: number;
  reasonablePossibility: boolean;
  missing: boolean;
  assessments: { source: string; result: string }[];
}

/** Onglet Causalité : matrice produit × réaction (OMS-UMC par défaut). */
function CausalityTab({ w }: { w: CaseWorkspace }) {
  const t = useM1T('m1.workspace.causality');
  const id = useId();
  const matrix = useApi(() => m1Api.causality(w.case.id, w.version.versionNo), [w.case.id]);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const a = useAction();
  const cells = ((matrix.data?.cells as MatrixCell[] | undefined) ?? []).slice();
  const save = () =>
    a.run(async () => {
      await m1Api.putCausality(w.case.id, w.version.versionNo, {
        causalities: cells
          .filter((c) => choice[`${c.productSeq}-${c.reactionSeq}`])
          .map((c) => ({
            productSeq: c.productSeq,
            reactionSeq: c.reactionSeq,
            source: 'company',
            method: 'who_umc',
            whoUmc: choice[`${c.productSeq}-${c.reactionSeq}`] as never,
          })),
      });
      matrix.reload();
    }, t('saved'));
  return (
    <div>
      <Status loading={matrix.loading} error={matrix.error} />
      {matrix.data ? (
        <>
          <p className="mb-2 text-sm">{t(matrix.data.implicit ? 'implicit' : 'explicit')}</p>
          <Table>
            <TableCaption>{t('caption')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>{t('pair')}</TableHead>
                <TableHead>{t('current')}</TableHead>
                <TableHead>{t('whoUmc')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {cells.map((c) => {
                const k = `${c.productSeq}-${c.reactionSeq}`;
                return (
                  <TableRow key={k} data-testid="causality-cell">
                    <TableCell>
                      {t('pairValue', { product: c.productSeq, reaction: c.reactionSeq })}
                    </TableCell>
                    <TableCell>
                      {c.missing
                        ? t('missing')
                        : t(c.reasonablePossibility ? 'possible' : 'notPossible')}
                    </TableCell>
                    <TableCell>
                      <label htmlFor={`${id}-${k}`} className="sr-only">
                        {t('whoUmcFor', { product: c.productSeq, reaction: c.reactionSeq })}
                      </label>
                      <select
                        id={`${id}-${k}`}
                        className={inputClass}
                        value={choice[k] ?? ''}
                        onChange={(e) => setChoice({ ...choice, [k]: e.target.value })}
                      >
                        <option value="">{t('none')}</option>
                        {WHO_UMC_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {t(`categories.${cat}`)}
                          </option>
                        ))}
                      </select>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <Button
            className="mt-2"
            onClick={() => void save()}
            disabled={a.busy || Object.keys(choice).length === 0}
          >
            {t('save')}
          </Button>
        </>
      ) : null}
      {a.error ? <ErrorText error={a.error} /> : null}
      <Done text={a.done} />
    </div>
  );
}

/** Onglet Revue et signature (réauthentification OIDC, MFA). */
function ReviewTab({ w, reload }: { w: CaseWorkspace; reload: () => void }) {
  const t = useM1T('m1.workspace.review');
  const locale = useLocale();
  const a = useAction();
  const v = w.version.versionNo;
  const status = w.case.status;
  const move = (to: 'coding' | 'triage' | 'medical_review') =>
    a.run(async () => {
      await m1Api.transition(w.case.id, v, to);
      reload();
    }, t('moved'));
  const sign = (meaning: 'reviewed' | 'approved') =>
    a.run(async () => {
      const ch = await m1Api.caseSignChallenge(w.case.id, v, meaning);
      startM1Signature(ch, { kind: 'case', caseId: w.case.id, versionNo: v, meaning }, locale);
    });
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{t('hint')}</p>
      <div className="flex flex-wrap gap-2">
        {status === 'data_entry' ? (
          <Button onClick={() => void move('coding')}>{t('toCoding')}</Button>
        ) : null}
        {status === 'coding' ? (
          <Button onClick={() => void move('triage')}>{t('toTriage')}</Button>
        ) : null}
        {status === 'triage' ? (
          <Button onClick={() => void move('medical_review')}>{t('toReview')}</Button>
        ) : null}
        {status === 'medical_review' ? (
          <Button onClick={() => void sign('reviewed')} disabled={a.busy}>
            {t('signReviewed')}
          </Button>
        ) : null}
        {status === 'approval' ? (
          <Button onClick={() => void sign('approved')} disabled={a.busy}>
            {t('signApproved')}
          </Button>
        ) : null}
      </div>
      <p className="text-sm">{t('statement')}</p>
      {a.error ? <ErrorText error={a.error} /> : null}
      <Done text={a.done} />
    </div>
  );
}

/** Rapport de validation et accusés d'un message. */
function MessageCard({ m, children }: { m: MessageView; children?: ReactNode }) {
  const t = useM1T('m1');
  return (
    <div className="rounded-lg border border-border bg-surface p-3" data-testid="message-card">
      <p className="font-mono">{m.messageNumber}</p>
      <p>
        {t('workspace.e2b.status')} <Badge tone="info">{t(`messageStatuses.${m.status}`)}</Badge>
      </p>
      <p>{t('workspace.e2b.errors', { count: m.errorCount })}</p>
      {m.acks.length > 0 ? (
        <ul aria-label={t('workspace.acks.title')}>
          {m.acks.map((ack) => (
            <li key={ack.id} data-testid="ack">
              {t('workspace.acks.ack', {
                code: ack.batchCode,
                message: ack.messageCode ?? '—',
              })}{' '}
              <DateTime iso={ack.receivedAt} />
            </li>
          ))}
        </ul>
      ) : null}
      {children}
    </div>
  );
}

/** Onglet Envoi E2B : génération, validation, soumission signée `submitted`. */
function E2bTab({ w, reload }: { w: CaseWorkspace; reload: () => void }) {
  const t = useM1T('m1.workspace.e2b');
  const locale = useLocale();
  const list = useApi(() => m1Api.caseMessages(w.case.id), [w.case.id]);
  const a = useAction();
  const generate = () =>
    a.run(async () => {
      await m1Api.generateMessage(w.case.id, w.version.versionNo);
      list.reload();
      reload();
    }, t('generated'));
  const submit = (m: MessageView) =>
    a.run(async () => {
      const ch = await m1Api.submitChallenge(m.id);
      startM1Signature(ch, { kind: 'message', caseId: w.case.id, messageId: m.id }, locale);
    });
  return (
    <div className="flex flex-col gap-3">
      <Button
        onClick={() => void generate()}
        disabled={a.busy || w.case.status !== 'submission_pending'}
      >
        {t('generate')}
      </Button>
      <Status loading={list.loading} error={list.error} />
      {(list.data ?? []).map((m) => (
        <MessageCard key={m.id} m={m}>
          {m.status === 'valid' ? (
            <Button className="mt-2" onClick={() => void submit(m)} disabled={a.busy}>
              {t('submit')}
            </Button>
          ) : null}
        </MessageCard>
      ))}
      {list.data?.length === 0 ? <p>{t('none')}</p> : null}
      {a.error ? <ErrorText error={a.error} /> : null}
      <Done text={a.done} />
    </div>
  );
}

/** Onglet Accusés du cas. */
function AcksTab({ w }: { w: CaseWorkspace }) {
  const t = useM1T('m1.workspace.acks');
  const list = useApi(() => m1Api.caseMessages(w.case.id), [w.case.id]);
  return (
    <div className="flex flex-col gap-3">
      <Status loading={list.loading} error={list.error} />
      {(list.data ?? []).map((m) => (
        <MessageCard key={m.id} m={m} />
      ))}
      {list.data?.length === 0 ? <p>{t('none')}</p> : null}
    </div>
  );
}

/** Écran du poste de travail du cas. */
export function CaseWorkspaceScreen({
  caseId,
  initialTab,
}: {
  caseId: string;
  initialTab?: string;
}) {
  const t = useM1T('m1.workspace');
  const id = useId();
  const [unmask, setUnmask] = useState<M1UnmaskReason>();
  const [tab, setTab] = useState<Tab>(
    TABS.includes(initialTab as Tab) ? (initialTab as Tab) : 'general',
  );
  const w = useApi(() => m1Api.getCase(caseId, unmask), [caseId, unmask]);
  const title = w.data ? t('title', { number: w.data.case.caseNumber }) : t('loadingTitle');
  const panel = (data: CaseWorkspace) => {
    switch (tab) {
      case 'general':
        return <GeneralTab w={data} onUnmask={setUnmask} />;
      case 'coding':
        return <CodingTab w={data} reload={w.reload} />;
      case 'triage':
        return <TriageTab w={data} reload={w.reload} />;
      case 'narrative':
        return <NarrativeTab w={data} reload={w.reload} />;
      case 'causality':
        return <CausalityTab w={data} />;
      case 'review':
        return <ReviewTab w={data} reload={w.reload} />;
      case 'e2b':
        return <E2bTab w={data} reload={w.reload} />;
      case 'acks':
        return <AcksTab w={data} />;
    }
  };
  return (
    <PvPage title={title}>
      <Status loading={w.loading && !w.data} error={w.error} />
      {w.data ? (
        <>
          <Banner w={w.data} />
          <CaseActions caseId={w.data.case.id} status={w.data.case.status} />
          <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-card">
            <Tabs
              label={t('tabs.label')}
              idBase={id}
              value={tab}
              onValueChange={setTab}
              items={TABS.map((k) => ({ id: k, label: t(`tabs.${k}`) }))}
              className="bg-canvas/60 px-2 pt-2"
            />
            <TabPanel idBase={id} value={tab} className="p-5 sm:p-6">
              {panel(w.data)}
            </TabPanel>
          </div>
        </>
      ) : null}
    </PvPage>
  );
}
