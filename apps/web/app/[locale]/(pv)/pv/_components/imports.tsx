'use client';

/**
 * Imports de partenaires (lot M1-16, REQ-M1-017) : fichier E2B (R2 ou R3) ou CIOMS I déjà téléversé
 * dans le dépôt documentaire. Chaque ICSR devient une réception à valider ; rejouer l'import ne crée
 * pas de doublon ; le rapport n'affiche aucune PII (règles, gravité, chemin).
 */
import { Badge, Button } from '@biovigil/ui';
import { useId, useState, type FormEvent } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { m1Api, type ImportReport } from '../_lib/api-client';
import { ErrorText, Field, PvPage, inputClass, useM1T } from './common';

/** Écran des imports de partenaires. */
export function ImportsScreen() {
  const t = useM1T('m1.imports');
  const id = useId();
  const [kind, setKind] = useState<'e2b' | 'cioms'>('e2b');
  const [fileId, setFileId] = useState('');
  const [partnerId, setPartnerId] = useState('');
  const [externalRef, setExternalRef] = useState('');
  const [report, setReport] = useState<ImportReport>();
  const [created, setCreated] = useState<string>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    setReport(undefined);
    setCreated(undefined);
    try {
      if (kind === 'e2b') {
        setReport(await m1Api.importE2b({ fileId, partnerId }));
      } else {
        const r = await m1Api.importCioms({
          fileId,
          receivedAt: new Date().toISOString(),
          ...(partnerId ? { partnerId } : {}),
          ...(externalRef ? { externalRef } : {}),
        });
        setCreated(r.intakeNumber);
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <PvPage title={t('title')} description={t('intro')}>
      <form
        onSubmit={(e) => void submit(e)}
        className="flex max-w-2xl flex-col rounded-lg border border-border bg-surface p-5 shadow-card sm:p-6"
      >
        <Field id={`${id}-k`} label={t('kind')}>
          <select
            id={`${id}-k`}
            className={inputClass}
            value={kind}
            onChange={(e) => setKind(e.target.value as 'e2b' | 'cioms')}
          >
            <option value="e2b">{t('kinds.e2b')}</option>
            <option value="cioms">{t('kinds.cioms')}</option>
          </select>
        </Field>
        <Field id={`${id}-f`} label={t('fileId')} hint={t('fileHint')}>
          <input
            id={`${id}-f`}
            aria-describedby={`${id}-f-hint`}
            className={inputClass}
            value={fileId}
            onChange={(e) => setFileId(e.target.value)}
            required
          />
        </Field>
        <Field id={`${id}-p`} label={t('partnerId')}>
          <input
            id={`${id}-p`}
            className={inputClass}
            value={partnerId}
            onChange={(e) => setPartnerId(e.target.value)}
            required={kind === 'e2b'}
          />
        </Field>
        {kind === 'cioms' ? (
          <Field id={`${id}-r`} label={t('externalRef')}>
            <input
              id={`${id}-r`}
              className={inputClass}
              value={externalRef}
              onChange={(e) => setExternalRef(e.target.value)}
            />
          </Field>
        ) : null}
        <Button type="submit" disabled={busy}>
          {t('import')}
        </Button>
        {error ? <ErrorText error={error} /> : null}
      </form>
      {created ? (
        <p role="status" data-testid="import-created" className="mt-4">
          {t('created', { number: created })}
        </p>
      ) : null}
      {report ? (
        <section aria-labelledby={`${id}-rep`} className="mt-4" data-testid="import-report">
          <h2 id={`${id}-rep`} className="font-display text-xl font-semibold text-primary-strong">
            {t('report')}
          </h2>
          <p>
            {t('summary', {
              format: report.format,
              messages: report.messageCount,
              intakes: report.intakes.length,
            })}
          </p>
          <ul>
            {report.intakes.map((i) => (
              <li key={i.id}>
                <span className="font-mono">{i.intakeNumber}</span>
              </li>
            ))}
          </ul>
          {report.issues.length > 0 ? (
            <ul aria-label={t('issues')}>
              {report.issues.map((i, n) => (
                <li key={`${i.ruleId}-${n}`}>
                  <Badge tone={i.severity === 'error' ? 'danger' : 'warning'}>{i.severity}</Badge>{' '}
                  <span className="font-mono">{i.ruleId}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="mt-2">
            <Link href="/pv/intake" className="font-semibold text-primary-strong underline">
              {t('toIntake')}
            </Link>
          </p>
        </section>
      ) : null}
    </PvPage>
  );
}
