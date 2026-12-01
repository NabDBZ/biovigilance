'use client';

/**
 * Situations spéciales d'un cas et alertes à M4 (lot M1-33, REQ-M1-024, REQ-M1-041) : le spécialiste
 * ajoute un indicateur (vol, détournement, contrefaçon, problème de qualité…) ; M1 signale à M4
 * (sans PII) et notifie le `qp_rsd`. L'heure de l'alerte (`m4NotifiedAt`) s'affiche par indicateur.
 */
import { SPECIAL_SITUATIONS } from '@biovigil/contracts/m1';
import { Button } from '@biovigil/ui';
import { useId, useState, type FormEvent } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { m1Api } from '../_lib/api-client';
import { DateTime, ErrorText, Field, PvPage, Status, inputClass, useApi, useM1T } from './common';

interface Flag {
  situation: string;
  m4NotifiedAt?: string;
}

/** Écran des indicateurs d'un cas. */
export function FlagsScreen({ caseId }: { caseId: string }) {
  const t = useM1T('m1.flags');
  const tm = useM1T('m1');
  const id = useId();
  const data = useApi(() => m1Api.getCase(caseId), [caseId]);
  const [situation, setSituation] = useState<string>('diversion');
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState<string>();
  const [busy, setBusy] = useState(false);
  const flags = ((data.data?.sections as { flags?: Flag[] } | undefined)?.flags ?? []) as Flag[];
  const add = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const r = await m1Api.addFlag(caseId, situation);
      setNotice(r.notified.length > 0 ? t('notified') : t('alreadyNotified'));
      data.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <PvPage title={t('title')} description={t('intro')}>
      <Status loading={data.loading && !data.data} error={data.error} />
      {data.data ? (
        flags.length === 0 ? (
          <p>{t('none')}</p>
        ) : (
          <ul className="mb-4" data-testid="flag-list">
            {flags.map((f) => (
              <li key={f.situation} data-testid="flag">
                {tm(`situations.${f.situation}`)} —{' '}
                {f.m4NotifiedAt ? (
                  <>
                    {t('m4At')} <DateTime iso={f.m4NotifiedAt} />
                  </>
                ) : (
                  t('m4Not')
                )}
              </li>
            ))}
          </ul>
        )
      ) : null}
      <form
        onSubmit={(e) => void add(e)}
        className="flex max-w-2xl flex-col rounded-lg border border-border bg-surface p-5 shadow-card sm:p-6"
      >
        <Field id={`${id}-s`} label={t('situation')}>
          <select
            id={`${id}-s`}
            className={inputClass}
            value={situation}
            onChange={(e) => setSituation(e.target.value)}
          >
            {SPECIAL_SITUATIONS.map((s) => (
              <option key={s} value={s}>
                {tm(`situations.${s}`)}
              </option>
            ))}
          </select>
        </Field>
        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            {t('add')}
          </Button>
          <Link href={`/pv/cases/${caseId}`} className="self-center underline">
            {t('back')}
          </Link>
        </div>
        {notice ? (
          <p role="status" data-testid="flag-notice" className="mt-2">
            {notice}
          </p>
        ) : null}
        {error ? <ErrorText error={error} /> : null}
      </form>
    </PvPage>
  );
}
