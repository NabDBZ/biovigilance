'use client';

/**
 * Concédants et partenaires (lot M1-29, REQ-M1-017) : conditions d'entente, échanges entrants et
 * sortants (retard contre les délais de l'entente), réconciliation périodique et signature du
 * rapport. Un envoi de cas vers une organisation hors Québec sans autorisation de transfert est
 * refusé (Loi 25) : le refus s'affiche sans rien enregistrer.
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
import { useLocale } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';
import { m1Api } from '../_lib/api-client';
import { startM1Signature } from '../_lib/sign';
import { DateTime, ErrorText, Field, PvPage, Status, inputClass, useApi, useM1T } from './common';

function Exchanges({ partnerId }: { partnerId: string }) {
  const t = useM1T('m1.partners');
  const id = useId();
  const list = useApi(() => m1Api.partnerExchanges(partnerId), [partnerId]);
  const [caseId, setCaseId] = useState('');
  const [direction, setDirection] = useState<'inbound' | 'outbound'>('outbound');
  const [method, setMethod] = useState('secure_email');
  const [error, setError] = useState<unknown>();
  const [ok, setOk] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(undefined);
    setOk(false);
    try {
      await m1Api.createExchange(caseId, { partnerId, direction, method: method as never });
      setOk(true);
      list.reload();
    } catch (err) {
      setError(err);
    }
  };
  return (
    <section aria-labelledby={`${id}-h`} className="mt-6">
      <h2 id={`${id}-h`} className="font-display text-xl font-semibold text-primary-strong">
        {t('exchanges')}
      </h2>
      <Status loading={list.loading && !list.data} error={list.error} />
      {list.data ? (
        list.data.items.length === 0 ? (
          <EmptyState size="compact" title={t('noExchanges')} />
        ) : (
          <Table>
            <TableCaption>{t('exchangesCaption')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>{t('direction')}</TableHead>
                <TableHead>{t('partnerCaseNo')}</TableHead>
                <TableHead>{t('due')}</TableHead>
                <TableHead>{t('exchangedAt')}</TableHead>
                <TableHead>{t('late')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.data.items.map((x) => (
                <TableRow key={x.id} data-testid="exchange-row">
                  <TableCell>{t(`directions.${x.direction}`)}</TableCell>
                  <TableCell className="font-mono">{x.partnerCaseNo ?? t('none')}</TableCell>
                  <TableCell>{x.dueAt ? <DateTime iso={x.dueAt} /> : t('none')}</TableCell>
                  <TableCell>
                    {x.exchangedAt ? <DateTime iso={x.exchangedAt} /> : t('none')}
                  </TableCell>
                  <TableCell>
                    {x.lateDays ? (
                      <Badge tone="warning">{t('lateDays', { n: x.lateDays })}</Badge>
                    ) : (
                      t('none')
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )
      ) : null}
      <form onSubmit={(e) => void submit(e)} className="mt-4 max-w-xl">
        <h3 className="mb-2 font-semibold">{t('newExchange')}</h3>
        <Field id={`${id}-c`} label={t('caseId')}>
          <input
            id={`${id}-c`}
            className={inputClass}
            value={caseId}
            onChange={(e) => setCaseId(e.target.value)}
            required
          />
        </Field>
        <Field id={`${id}-d`} label={t('direction')}>
          <select
            id={`${id}-d`}
            className={inputClass}
            value={direction}
            onChange={(e) => setDirection(e.target.value as typeof direction)}
          >
            <option value="outbound">{t('directions.outbound')}</option>
            <option value="inbound">{t('directions.inbound')}</option>
          </select>
        </Field>
        <Field id={`${id}-m`} label={t('method')}>
          <select
            id={`${id}-m`}
            className={inputClass}
            value={method}
            onChange={(e) => setMethod(e.target.value)}
          >
            {['e2b', 'cioms', 'secure_email', 'portal', 'sftp'].map((m) => (
              <option key={m} value={m}>
                {t(`methods.${m}`)}
              </option>
            ))}
          </select>
        </Field>
        <Button type="submit">{t('record')}</Button>
        {ok ? (
          <p role="status" data-testid="exchange-ok">
            {t('recorded')}
          </p>
        ) : null}
        {error ? <ErrorText error={error} /> : null}
      </form>
    </section>
  );
}

function Reconciliations({ partnerId }: { partnerId: string }) {
  const t = useM1T('m1.partners');
  const id = useId();
  const locale = useLocale();
  const list = useApi(() => m1Api.partnerReconciliations(partnerId), [partnerId]);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [file, setFile] = useState('');
  const [error, setError] = useState<unknown>();
  const run = async (e: FormEvent) => {
    e.preventDefault();
    setError(undefined);
    try {
      await m1Api.reconcile(partnerId, {
        periodStart: start,
        periodEnd: end,
        partnerListFileId: file,
      });
      list.reload();
    } catch (err) {
      setError(err);
    }
  };
  const sign = async (recId: string) => {
    setError(undefined);
    try {
      const ch = await m1Api.reconciliationChallenge(recId);
      startM1Signature(ch, { kind: 'reconciliation', caseId: '', reconciliationId: recId }, locale);
    } catch (err) {
      setError(err);
    }
  };
  return (
    <section aria-labelledby={`${id}-h`} className="mt-6">
      <h2 id={`${id}-h`} className="font-display text-xl font-semibold text-primary-strong">
        {t('reconciliations')}
      </h2>
      <Status loading={list.loading && !list.data} error={list.error} />
      {list.data && list.data.items.length > 0 ? (
        <Table>
          <TableCaption>{t('reconciliationsCaption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>{t('period')}</TableHead>
              <TableHead>{t('counts')}</TableHead>
              <TableHead>{t('discrepancies')}</TableHead>
              <TableHead>{t('state')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.data.items.map((r) => (
              <TableRow key={r.id} data-testid="reconciliation-row">
                <TableCell>
                  {r.periodStart} — {r.periodEnd}
                </TableCell>
                <TableCell>
                  {r.biomedCount} / {r.partnerCount}
                </TableCell>
                <TableCell>
                  <ul>
                    {r.discrepancies.map((d, i) => (
                      <li key={i}>
                        {t(`issues.${d.issue}`)}{' '}
                        <span className="font-mono">{d.partnerCaseNo ?? d.caseNumber}</span>
                      </li>
                    ))}
                  </ul>
                </TableCell>
                <TableCell>
                  {r.signed ? (
                    <Badge tone="success">{t('signed')}</Badge>
                  ) : (
                    <Button variant="secondary" onClick={() => void sign(r.id)}>
                      {t('sign')}
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <EmptyState size="compact" title={t('noReconciliations')} />
      )}
      <form onSubmit={(e) => void run(e)} className="mt-4 max-w-xl">
        <Field id={`${id}-s`} label={t('periodStart')}>
          <input
            id={`${id}-s`}
            type="date"
            className={inputClass}
            value={start}
            onChange={(e) => setStart(e.target.value)}
            required
          />
        </Field>
        <Field id={`${id}-e`} label={t('periodEnd')}>
          <input
            id={`${id}-e`}
            type="date"
            className={inputClass}
            value={end}
            onChange={(e) => setEnd(e.target.value)}
            required
          />
        </Field>
        <Field id={`${id}-f`} label={t('listFile')}>
          <input
            id={`${id}-f`}
            className={inputClass}
            value={file}
            onChange={(e) => setFile(e.target.value)}
            required
          />
        </Field>
        <Button type="submit">{t('reconcile')}</Button>
        {error ? <ErrorText error={error} /> : null}
      </form>
    </section>
  );
}

/** Écran des partenaires et concédants. */
export function PartnersScreen() {
  const t = useM1T('m1.partners');
  const id = useId();
  const [draft, setDraft] = useState('');
  const [partnerId, setPartnerId] = useState<string>();
  const terms = useApi(
    () => (partnerId ? m1Api.partnerTerms(partnerId) : Promise.resolve(undefined)),
    [partnerId],
  );
  return (
    <PvPage title={t('title')} description={t('intro')}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setPartnerId(draft.trim());
        }}
        className="max-w-xl"
      >
        <Field id={`${id}-p`} label={t('partnerId')}>
          <input
            id={`${id}-p`}
            className={inputClass}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            required
          />
        </Field>
        <Button type="submit">{t('open')}</Button>
      </form>
      {partnerId ? (
        <>
          <section aria-labelledby={`${id}-t`} className="mt-6">
            <h2 id={`${id}-t`} className="font-display text-xl font-semibold text-primary-strong">
              {t('terms')}
            </h2>
            <Status loading={terms.loading && !terms.data} error={terms.error} />
            {terms.data ? (
              terms.data.items.length === 0 ? (
                <EmptyState size="compact" title={t('noTerms')} />
              ) : (
                <ul data-testid="terms-list">
                  {terms.data.items.map((x) => (
                    <li key={x.id}>
                      {t('termsLine', {
                        from: x.effectiveFrom.slice(0, 10),
                        inS: x.inboundSeriousDays,
                        outS: x.outboundSeriousDays,
                        freq: t(`frequencies.${x.reconciliationFrequency}`),
                      })}
                    </li>
                  ))}
                </ul>
              )
            ) : null}
          </section>
          <Exchanges partnerId={partnerId} />
          <Reconciliations partnerId={partnerId} />
        </>
      ) : null}
    </PvPage>
  );
}
