'use client';

/**
 * Annulation d'un cas (lot M1-28, REQ-M1-016, REQ-M1-040) : motif codé, cas principal pour un
 * doublon, justification ; la signature de `pv_head` passe par la réauthentification (défi calculé
 * par M1) puis `POST /cases/{id}/nullify` au retour.
 */
import { NULLIFICATION_REASON_CODES } from '@biovigil/contracts/m1';
import { Button } from '@biovigil/ui';
import { useLocale } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { m1Api } from '../_lib/api-client';
import { startM1Signature } from '../_lib/sign';
import { ErrorText, Field, PvPage, inputClass, useM1T } from './common';

/** Écran d'annulation. */
export function NullifyScreen({ caseId }: { caseId: string }) {
  const t = useM1T('m1.nullify');
  const locale = useLocale();
  const id = useId();
  const [reasonCode, setReasonCode] = useState<string>('duplicate');
  const [masterCaseId, setMasterCaseId] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const duplicate = reasonCode === 'duplicate';
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const master = duplicate ? masterCaseId.trim() : '';
      const challenge = await m1Api.nullifyChallenge(caseId, {
        reasonCode: reasonCode as never,
        ...(master ? { masterCaseId: master } : {}),
      });
      startM1Signature(
        challenge,
        {
          kind: 'nullify',
          caseId,
          reasonCode,
          reason,
          ...(master ? { masterCaseId: master } : {}),
        },
        locale,
      );
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };
  return (
    <PvPage title={t('title')} description={t('intro')}>
      <form
        onSubmit={(e) => void submit(e)}
        className="flex max-w-2xl flex-col rounded-lg border border-border bg-surface p-5 shadow-card sm:p-6"
      >
        <Field id={`${id}-code`} label={t('reasonCode')}>
          <select
            id={`${id}-code`}
            className={inputClass}
            value={reasonCode}
            onChange={(e) => setReasonCode(e.target.value)}
          >
            {NULLIFICATION_REASON_CODES.map((c) => (
              <option key={c} value={c}>
                {t(`codes.${c}`)}
              </option>
            ))}
          </select>
        </Field>
        {duplicate ? (
          <Field id={`${id}-master`} label={t('master')} hint={t('masterHint')}>
            <input
              id={`${id}-master`}
              aria-describedby={`${id}-master-hint`}
              className={inputClass}
              value={masterCaseId}
              onChange={(e) => setMasterCaseId(e.target.value)}
              required
            />
          </Field>
        ) : null}
        <Field id={`${id}-reason`} label={t('reason')}>
          <textarea
            id={`${id}-reason`}
            className={inputClass}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            required
          />
        </Field>
        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            {t('sign')}
          </Button>
          <Link href={`/pv/cases/${caseId}`} className="self-center underline">
            {t('cancel')}
          </Link>
        </div>
        {error ? <ErrorText error={error} /> : null}
      </form>
    </PvPage>
  );
}
