'use client';

/**
 * Retour de la réauthentification pour une signature de M6 (`?state=<défi>&code=…`) : échange du
 * code contre un jeton OIDC frais (`POST /api/v1/m0/esign/reauth/complete`), puis appel de
 * l'endpoint de signature de M6 (paquet `submitted` ou revue du rapprochement `reviewed`).
 */
import { buttonClasses } from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { m6Api } from '../../_lib/api-client';
import { clearM6SignIntent, readM6SignIntent, type M6SignIntent } from '../../_lib/sign';
import { ErrorAlert, Loading, Notice, PageHeader } from '../../_components/common';

/** Codes déjà traités (un code d'autorisation ne sert qu'une fois, même en double rendu). */
const handled = new Map<string, Promise<void>>();

function completeOnce(state: string, code: string, intent: M6SignIntent): Promise<void> {
  const existing = handled.get(code);
  if (existing) return existing;
  const run = m6Api.completeReauth(state, code).then(async (proof) => {
    const esign = { challengeId: proof.challengeId, idToken: proof.idToken };
    if (intent.kind === 'package') await m6Api.signPackage(intent.packageId, esign);
    else await m6Api.reviewReconciliation(intent.reconciliationId, esign);
  });
  handled.set(code, run);
  return run;
}

type Outcome =
  | { kind: 'working' }
  | { kind: 'missing' }
  | { kind: 'done'; intent: M6SignIntent }
  | { kind: 'failed'; error: unknown };

/** Écran de retour de signature. */
export function M6SignCallback() {
  const t = useTranslations('m6.packages');
  const params = useSearchParams();
  const state = params.get('state') ?? '';
  const code = params.get('code') ?? '';
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'working' });
  useEffect(() => {
    const intent = state ? readM6SignIntent(state) : undefined;
    if (!state || !code || !intent) {
      setOutcome({ kind: 'missing' });
      return;
    }
    let cancelled = false;
    completeOnce(state, code, intent).then(
      () => {
        clearM6SignIntent(state);
        if (!cancelled) setOutcome({ kind: 'done', intent });
      },
      (error: unknown) => {
        if (!cancelled) setOutcome({ kind: 'failed', error });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [state, code]);
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <PageHeader title={t('signCallbackTitle')} />
      {outcome.kind === 'working' ? <Loading /> : null}
      {outcome.kind === 'missing' ? (
        <p role="alert" className="rounded-md border border-danger bg-danger/10 p-3 text-sm">
          {t('signCallbackMissing')}
        </p>
      ) : null}
      {outcome.kind === 'failed' ? <ErrorAlert error={outcome.error} /> : null}
      {outcome.kind === 'done' ? (
        <>
          <Notice>{t('signCallbackDone')}</Notice>
          <Link
            className={buttonClasses('secondary')}
            href={
              outcome.intent.kind === 'package'
                ? `/submissions/packages/${outcome.intent.packageId}`
                : '/submissions/reconciliation'
            }
          >
            {outcome.intent.kind === 'package' ? t('backToPackage') : t('backToReconciliation')}
          </Link>
        </>
      ) : null}
    </div>
  );
}
