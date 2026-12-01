'use client';

import { buttonClasses } from '@biovigil/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { documentsApi, type SignatureView } from '../_lib/api-client';
import { shortHash } from '../_lib/progress';
import {
  clearSignContext,
  readSignContext,
  safeReturnTo,
  type SignContext,
} from '../_lib/sign-context';
import { ErrorAlert, useDateTime } from './common';

/** Codes de retour déjà traités (un code d'autorisation ne sert qu'une fois, même en double rendu). */
const handled = new Map<string, Promise<SignatureView>>();

function completeOnce(state: string, code: string): Promise<SignatureView> {
  const existing = handled.get(code);
  if (existing) return existing;
  const run = documentsApi
    .completeReauth(state, code)
    .then((r) => documentsApi.applySignature(r.challengeId, r.idToken));
  handled.set(code, run);
  return run;
}

type Outcome =
  | { kind: 'working' }
  | { kind: 'missing' }
  | { kind: 'done'; signature: SignatureView }
  | { kind: 'failed'; error: unknown };

/**
 * Retour de la réauthentification (`?state=<défi>&code=…`) : échange du code contre le jeton OIDC
 * frais côté serveur, puis signature (`POST /esign/signatures`) et affichage du résultat.
 */
export function SignCallback() {
  const t = useTranslations('core.documents');
  const locale = useLocale();
  const format = useDateTime();
  const params = useSearchParams();
  const state = params.get('state') ?? '';
  const code = params.get('code') ?? '';
  const [context, setContext] = useState<SignContext>();
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'working' });

  useEffect(() => {
    if (!state || !code) {
      setOutcome({ kind: 'missing' });
      return;
    }
    const ctx = readSignContext(state);
    // Signature d'un module métier : son propre retour complète la réauthentification.
    const back = ctx ? safeReturnTo(ctx.locale, ctx.returnTo) : undefined;
    if (back) {
      window.location.replace(`${back}?${new URLSearchParams({ state, code }).toString()}`);
      return;
    }
    // Retour sur la langue de départ (l'adresse de retour enregistrée auprès de l'IdP est unique).
    if (ctx && ctx.locale !== locale) {
      window.location.replace(
        `/${ctx.locale}/documents/sign/callback?${new URLSearchParams({ state, code }).toString()}`,
      );
      return;
    }
    setContext(ctx);
    let cancelled = false;
    completeOnce(state, code).then(
      (signature) => {
        clearSignContext(state);
        if (!cancelled) setOutcome({ kind: 'done', signature });
      },
      (error: unknown) => {
        if (!cancelled) setOutcome({ kind: 'failed', error });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [state, code, locale]);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <h1 className="text-2xl font-bold tracking-tight">{t('sign.callback.title')}</h1>
      {outcome.kind === 'working' ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t('sign.callback.working')}
        </p>
      ) : null}
      {outcome.kind === 'missing' ? (
        <p
          role="alert"
          className="rounded-md border border-danger bg-danger-soft px-4 py-3 text-sm"
        >
          {t('sign.callback.missing')}
        </p>
      ) : null}
      {outcome.kind === 'failed' ? (
        <ErrorAlert error={outcome.error}>
          <p className="mt-1">{t('sign.result.failed')}</p>
        </ErrorAlert>
      ) : null}
      {outcome.kind === 'done' ? (
        <div
          role="status"
          data-testid="signature-result"
          data-meaning={outcome.signature.meaning}
          className="flex flex-col gap-2 rounded-md border border-success bg-success-soft px-4 py-3 text-sm"
        >
          <p className="font-semibold">
            {t('sign.result.success', {
              meaning: t(`common.meanings.${outcome.signature.meaning}`),
            })}
          </p>
          <p>
            {t('sign.result.signedBy', {
              name: outcome.signature.signerPrintedName,
              date: format(outcome.signature.signedAt),
            })}
          </p>
          <p className="font-mono">
            {t('sign.result.hash', { hash: shortHash(outcome.signature.signedHash) })}
          </p>
        </div>
      ) : null}
      <div>
        {context ? (
          <Link href={`/documents/${context.documentId}`} className={buttonClasses('secondary')}>
            {t('common.backToDocument')}
          </Link>
        ) : (
          <Link href="/documents" className={buttonClasses('secondary')}>
            {t('common.backToLibrary')}
          </Link>
        )}
      </div>
    </div>
  );
}
