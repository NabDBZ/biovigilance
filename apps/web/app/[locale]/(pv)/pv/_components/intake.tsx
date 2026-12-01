'use client';

/**
 * Réception (§9.1, §9.2) : formulaire « Déclarer un effet indésirable » ouvert à tout employé
 * (champs guidés par les 4 critères minimaux, date et heure de connaissance ; accusé avec numéro
 * d'intake, REQ-M1-034) et boîte de réception PV (canal, état, compte à rebours à la minute vers
 * le jour 0 + 15 jours, texte libre masqué).
 */
import {
  Button,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { useId, useState, type FormEvent } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { m1Api } from '../_lib/api-client';
import {
  DateTime,
  Due,
  ErrorText,
  Field,
  PvPage,
  Status,
  inputClass,
  useApi,
  useM1T,
} from './common';

/** Valeur `datetime-local` → instant UTC (le navigateur interprète l'heure locale saisie). */
function toInstant(local: string): string {
  return new Date(local).toISOString();
}

function nowLocal(): string {
  const d = new Date();
  d.setSeconds(0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** Formulaire interne d'effet indésirable. */
export function IntakeForm({ onSubmitted }: { onSubmitted?: () => void }) {
  const t = useM1T('m1.intake.form');
  const id = useId();
  const [awareAt, setAwareAt] = useState(nowLocal);
  const [reporterName, setReporterName] = useState('');
  const [qualification, setQualification] = useState('');
  const [initials, setInitials] = useState('');
  const [age, setAge] = useState('');
  const [sex, setSex] = useState('');
  const [product, setProduct] = useState('');
  const [event, setEvent] = useState('');
  const [ack, setAck] = useState<string>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const r = await m1Api.submitInternalForm({
        awareAt: toInstant(awareAt),
        reporter: {
          ...(reporterName.trim() ? { name: reporterName.trim() } : {}),
          ...(qualification ? { qualification: qualification as never } : {}),
        },
        patient: {
          ...(initials.trim() ? { initials: initials.trim() } : {}),
          ...(age.trim() ? { age: age.trim() } : {}),
          ...(sex ? { sex: sex as never } : {}),
        },
        products: [{ name: product.trim() }],
        event: { description: event.trim() },
      });
      setAck(r.intakeNumber);
      onSubmitted?.();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  if (ack) {
    return (
      <div role="status" className="rounded border border-success p-4" data-testid="intake-ack">
        <p>{t('ack', { number: ack })}</p>
        <Button className="mt-2" onClick={() => setAck(undefined)}>
          {t('another')}
        </Button>
      </div>
    );
  }
  return (
    <form onSubmit={submit} aria-labelledby={`${id}-title`} className="max-w-2xl">
      <h2 id={`${id}-title`} className="mb-2 text-xl font-semibold">
        {t('title')}
      </h2>
      <p className="mb-4 text-sm text-muted-foreground">{t('intro')}</p>
      <Field id={`${id}-aware`} label={t('awareAt')} hint={t('awareAtHint')}>
        <input
          id={`${id}-aware`}
          type="datetime-local"
          required
          className={inputClass}
          value={awareAt}
          aria-describedby={`${id}-aware-hint`}
          onChange={(e) => setAwareAt(e.target.value)}
        />
      </Field>
      <fieldset className="mb-3 rounded-lg border border-border bg-surface p-3">
        <legend className="font-medium">{t('criteria.reporter')}</legend>
        <Field id={`${id}-rname`} label={t('reporterName')}>
          <input
            id={`${id}-rname`}
            className={inputClass}
            value={reporterName}
            onChange={(e) => setReporterName(e.target.value)}
          />
        </Field>
        <Field id={`${id}-rqual`} label={t('qualification')}>
          <select
            id={`${id}-rqual`}
            className={inputClass}
            value={qualification}
            onChange={(e) => setQualification(e.target.value)}
          >
            <option value="">{t('choose')}</option>
            {['physician', 'pharmacist', 'other_hcp', 'lawyer', 'consumer'].map((q) => (
              <option key={q} value={q}>
                {t(`qualifications.${q}`)}
              </option>
            ))}
          </select>
        </Field>
      </fieldset>
      <fieldset className="mb-3 rounded-lg border border-border bg-surface p-3">
        <legend className="font-medium">{t('criteria.patient')}</legend>
        <Field id={`${id}-pinit`} label={t('initials')}>
          <input
            id={`${id}-pinit`}
            className={inputClass}
            value={initials}
            onChange={(e) => setInitials(e.target.value)}
          />
        </Field>
        <Field id={`${id}-page`} label={t('age')}>
          <input
            id={`${id}-page`}
            className={inputClass}
            value={age}
            onChange={(e) => setAge(e.target.value)}
          />
        </Field>
        <Field id={`${id}-psex`} label={t('sex')}>
          <select
            id={`${id}-psex`}
            className={inputClass}
            value={sex}
            onChange={(e) => setSex(e.target.value)}
          >
            <option value="">{t('choose')}</option>
            {['female', 'male', 'unknown'].map((s) => (
              <option key={s} value={s}>
                {t(`sexes.${s}`)}
              </option>
            ))}
          </select>
        </Field>
      </fieldset>
      <fieldset className="mb-3 rounded-lg border border-border bg-surface p-3">
        <legend className="font-medium">{t('criteria.product')}</legend>
        <Field id={`${id}-prod`} label={t('product')}>
          <input
            id={`${id}-prod`}
            required
            className={inputClass}
            value={product}
            onChange={(e) => setProduct(e.target.value)}
          />
        </Field>
      </fieldset>
      <fieldset className="mb-3 rounded-lg border border-border bg-surface p-3">
        <legend className="font-medium">{t('criteria.event')}</legend>
        <Field id={`${id}-event`} label={t('event')}>
          <textarea
            id={`${id}-event`}
            required
            rows={4}
            className={inputClass}
            value={event}
            onChange={(e) => setEvent(e.target.value)}
          />
        </Field>
      </fieldset>
      {error ? <ErrorText error={error} /> : null}
      <Button type="submit" disabled={busy}>
        {t('submit')}
      </Button>
    </form>
  );
}

/** Boîte de réception PV. */
export function IntakeInbox({ version }: { version: number }) {
  const t = useM1T('m1.intake.inbox');
  const tm = useM1T('m1');
  const list = useApi(() => m1Api.intakes(), [version]);
  return (
    <section aria-labelledby="inbox-title" className="mt-8">
      <h2 id="inbox-title" className="mb-2 text-xl font-semibold">
        {t('title')}
      </h2>
      <Status loading={list.loading} error={list.error} />
      {list.data ? (
        list.data.items.length === 0 ? (
          <p>{t('empty')}</p>
        ) : (
          <Table>
            <TableCaption>{t('caption')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>{t('number')}</TableHead>
                <TableHead>{t('channel')}</TableHead>
                <TableHead>{t('status')}</TableHead>
                <TableHead>{t('receivedAt')}</TableHead>
                <TableHead>{t('due')}</TableHead>
                <TableHead>{t('case')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.data.items.map((i) => (
                <TableRow key={i.id} data-testid="intake-row">
                  <TableCell className="font-mono">{i.intakeNumber}</TableCell>
                  <TableCell>{tm(`channels.${i.channel}`)}</TableCell>
                  <TableCell>{tm(`intakeStatuses.${i.status}`)}</TableCell>
                  <TableCell>
                    <DateTime iso={i.receivedAt} />
                  </TableCell>
                  <TableCell>
                    <Due dueAt={i.dueAt} />
                  </TableCell>
                  <TableCell>
                    {i.caseId ? (
                      <Link href={`/pv/cases/${i.caseId}`} className="underline">
                        {t('openCase')}
                      </Link>
                    ) : (
                      t('noCase')
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )
      ) : null}
    </section>
  );
}

/** Écran de réception. */
export function IntakeScreen() {
  const t = useM1T('m1.intake');
  const [version, setVersion] = useState(0);
  return (
    <PvPage title={t('title')}>
      <IntakeForm onSubmitted={() => setVersion((v) => v + 1)} />
      <IntakeInbox version={version} />
    </PvPage>
  );
}
