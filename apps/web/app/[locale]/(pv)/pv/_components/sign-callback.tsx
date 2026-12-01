'use client';

/**
 * Retour de la réauthentification pour une signature de M1 (`?state=<défi>&code=…`) : échange
 * du code contre un jeton OIDC frais (`POST /api/v1/m0/esign/reauth/complete`), puis appel de
 * l'endpoint de signature de M1 (revue, approbation ou soumission `submitted`).
 */
import { buttonClasses } from '@biovigil/ui';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { m1Api } from '../_lib/api-client';
import { clearM1SignIntent, readM1SignIntent, type M1SignIntent } from '../_lib/sign';
import { ErrorText, PvPage, useM1T } from './common';

/** Codes déjà traités (un code d'autorisation ne sert qu'une fois, même en double rendu). */
const handled = new Map<string, Promise<void>>();

function completeOnce(state: string, code: string, intent: M1SignIntent): Promise<void> {
  const existing = handled.get(code);
  if (existing) return existing;
  const run = m1Api.completeReauth(state, code).then(async (proof) => {
    if (intent.kind === 'case') {
      await m1Api.signCase(intent.caseId, intent.versionNo, intent.meaning, proof);
    } else if (intent.kind === 'reconciliation') {
      await m1Api.signReconciliation(intent.reconciliationId, proof);
    } else if (intent.kind === 'nullify') {
      await m1Api.nullify(intent.caseId, {
        reasonCode: intent.reasonCode as never,
        reason: intent.reason,
        ...(intent.masterCaseId ? { masterCaseId: intent.masterCaseId } : {}),
        esign: proof,
      });
    } else {
      await m1Api.submitMessage(intent.messageId, proof);
    }
  });
  handled.set(code, run);
  return run;
}

type Outcome =
  | { kind: 'working' }
  | { kind: 'missing' }
  | { kind: 'done'; intent: M1SignIntent }
  | { kind: 'failed'; error: unknown };

/** Écran de retour de signature. */
export function M1SignCallback() {
  const t = useM1T('m1.sign');
  const params = useSearchParams();
  const state = params.get('state') ?? '';
  const code = params.get('code') ?? '';
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'working' });
  useEffect(() => {
    const intent = state ? readM1SignIntent(state) : undefined;
    if (!state || !code || !intent) {
      setOutcome({ kind: 'missing' });
      return;
    }
    let cancelled = false;
    completeOnce(state, code, intent).then(
      () => {
        clearM1SignIntent(state);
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
    <PvPage title={t('title')}>
      {outcome.kind === 'working' ? <p role="status">{t('working')}</p> : null}
      {outcome.kind === 'missing' ? <p role="alert">{t('missing')}</p> : null}
      {outcome.kind === 'failed' ? <ErrorText error={outcome.error} /> : null}
      {outcome.kind === 'done' ? (
        <div role="status" data-testid="sign-done">
          <p>
            {t(
              outcome.intent.kind === 'case'
                ? 'doneCase'
                : outcome.intent.kind === 'nullify'
                  ? 'doneNullify'
                  : outcome.intent.kind === 'reconciliation'
                    ? 'doneReconciliation'
                    : 'doneMessage',
            )}
          </p>
          <Link
            href={
              outcome.intent.kind === 'reconciliation'
                ? '/pv/partners'
                : `/pv/cases/${outcome.intent.caseId}`
            }
            className={buttonClasses('secondary')}
          >
            {t('back')}
          </Link>
        </div>
      ) : null}
    </PvPage>
  );
}
