'use client';

/**
 * Exports (lot M1-30) : CIOMS I d'un cas (PDF/A ou DOCX, FR ou EN) et liste linéaire (CSV ou PDF/A)
 * pour les extractions du sommaire annuel et du rapport de synthèse. Chaque export est audité ; le
 * fichier est rendu par M0 documents. Aucune PII : champs à PII masqués, numéros de cas seulement.
 */
import { Button } from '@biovigil/ui';
import { useId, useState, type FormEvent } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { m1Api, type ExportResult } from '../_lib/api-client';
import { ErrorText, Field, PvPage, inputClass, useM1T } from './common';

function Result({ r }: { r: ExportResult }) {
  const t = useM1T('m1.exports');
  return (
    <section
      role="status"
      data-testid="export-result"
      className="mt-4 rounded-lg border border-success/30 border-l-4 border-l-success bg-success-soft p-4"
    >
      <h2 className="font-semibold">{t('done')}</h2>
      <dl>
        <dt>{t('format')}</dt>
        <dd>{t(`formats.${r.format}`)}</dd>
        <dt>{t('file')}</dt>
        <dd className="font-mono">{r.fileId}</dd>
        <dt>{t('sha256')}</dt>
        <dd className="break-all font-mono">{r.fileSha256}</dd>
      </dl>
    </section>
  );
}

/** Export CIOMS I d'un cas. */
export function CiomsExportScreen({ caseId }: { caseId: string }) {
  const t = useM1T('m1.exports');
  const id = useId();
  const [lang, setLang] = useState<'fr' | 'en'>('fr');
  const [format, setFormat] = useState<'pdfa' | 'docx'>('pdfa');
  const [result, setResult] = useState<ExportResult>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const run = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      setResult(await m1Api.exportCioms(caseId, lang, format));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <PvPage title={t('ciomsTitle')} description={t('ciomsIntro')}>
      <form
        onSubmit={(e) => void run(e)}
        className="flex max-w-2xl flex-col rounded-lg border border-border bg-surface p-5 shadow-card sm:p-6"
      >
        <Field id={`${id}-l`} label={t('language')}>
          <select
            id={`${id}-l`}
            className={inputClass}
            value={lang}
            onChange={(e) => setLang(e.target.value as 'fr' | 'en')}
          >
            <option value="fr">{t('languages.fr')}</option>
            <option value="en">{t('languages.en')}</option>
          </select>
        </Field>
        <Field id={`${id}-f`} label={t('format')}>
          <select
            id={`${id}-f`}
            className={inputClass}
            value={format}
            onChange={(e) => setFormat(e.target.value as 'pdfa' | 'docx')}
          >
            <option value="pdfa">{t('formats.pdfa')}</option>
            <option value="docx">{t('formats.docx')}</option>
          </select>
        </Field>
        <div className="flex gap-3">
          <Button type="submit" disabled={busy}>
            {t('export')}
          </Button>
          <Link href={`/pv/cases/${caseId}`} className="self-center underline">
            {t('back')}
          </Link>
        </div>
        {error ? <ErrorText error={error} /> : null}
      </form>
      {result ? <Result r={result} /> : null}
    </PvPage>
  );
}

/** Export d'une liste linéaire. */
export function LineListingScreen() {
  const t = useM1T('m1.exports');
  const id = useId();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [serious, setSerious] = useState('');
  const [format, setFormat] = useState<'csv' | 'pdfa'>('csv');
  const [lang, setLang] = useState<'fr' | 'en'>('fr');
  const [result, setResult] = useState<ExportResult>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const run = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      setResult(
        await m1Api.exportLineListing({
          from,
          to,
          format,
          lang,
          ...(serious ? { serious: serious as 'true' | 'false' } : {}),
        }),
      );
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <PvPage title={t('listingTitle')} description={t('listingIntro')}>
      <form
        onSubmit={(e) => void run(e)}
        className="flex max-w-2xl flex-col rounded-lg border border-border bg-surface p-5 shadow-card sm:p-6"
      >
        <Field id={`${id}-a`} label={t('from')}>
          <input
            id={`${id}-a`}
            type="date"
            className={inputClass}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            required
          />
        </Field>
        <Field id={`${id}-b`} label={t('to')}>
          <input
            id={`${id}-b`}
            type="date"
            className={inputClass}
            value={to}
            onChange={(e) => setTo(e.target.value)}
            required
          />
        </Field>
        <Field id={`${id}-s`} label={t('seriousFilter')}>
          <select
            id={`${id}-s`}
            className={inputClass}
            value={serious}
            onChange={(e) => setSerious(e.target.value)}
          >
            <option value="">{t('all')}</option>
            <option value="true">{t('serious')}</option>
            <option value="false">{t('nonSerious')}</option>
          </select>
        </Field>
        <Field id={`${id}-f`} label={t('format')}>
          <select
            id={`${id}-f`}
            className={inputClass}
            value={format}
            onChange={(e) => setFormat(e.target.value as 'csv' | 'pdfa')}
          >
            <option value="csv">{t('formats.csv')}</option>
            <option value="pdfa">{t('formats.pdfa')}</option>
          </select>
        </Field>
        <Field id={`${id}-l`} label={t('language')}>
          <select
            id={`${id}-l`}
            className={inputClass}
            value={lang}
            onChange={(e) => setLang(e.target.value as 'fr' | 'en')}
          >
            <option value="fr">{t('languages.fr')}</option>
            <option value="en">{t('languages.en')}</option>
          </select>
        </Field>
        <Button type="submit" disabled={busy}>
          {t('export')}
        </Button>
        {error ? <ErrorText error={error} /> : null}
      </form>
      {result ? <Result r={result} /> : null}
    </PvPage>
  );
}
