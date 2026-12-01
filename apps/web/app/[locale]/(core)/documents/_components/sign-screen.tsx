'use client';

import { Button, Card, CardContent, CardHeader, CardTitle } from '@biovigil/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Link, useRouter } from '../../../../../i18n/navigation';
import { documentsApi, findVersion } from '../_lib/api-client';
import { canSignStep, nextPendingStep, shortHash } from '../_lib/progress';
import { saveSignContext } from '../_lib/sign-context';
import { ErrorAlert, Loading, useApi, useDateTime } from './common';
import { fieldClass, hintClass, labelClass } from './form';

/**
 * Écran E9 « Signature » (manifestation, REQ-M0-031 ; réauthentification, REQ-M0-032) :
 * signification et énoncé, nom imprimé, cible et son hachage (calculé par le serveur au défi),
 * déclaration ; redirection vers l'IdP (`prompt=login` + MFA), puis retour sur
 * `/documents/sign/callback`. Refus avec motif.
 */
export function SignScreen({ documentId, versionId }: { documentId: string; versionId?: string }) {
  const t = useTranslations('core.documents');
  const locale = useLocale();
  const format = useDateTime();
  const id = useId();
  const router = useRouter();
  const doc = useApi(() => documentsApi.getDocument(documentId), [documentId]);
  const me = useApi(() => documentsApi.me(), []);
  const version = doc.data
    ? versionId
      ? findVersion(doc.data, versionId)
      : doc.data.currentVersion
    : undefined;
  const step = version ? nextPendingStep(version) : undefined;
  const signable = version?.status === 'in_review' && canSignStep(me.data, step);
  const challenge = useApi(
    () =>
      signable && version && step
        ? documentsApi.createSignatureChallenge({
            target: { kind: 'document_version', documentVersionId: version.id },
            meaning: step.meaning,
          })
        : Promise.resolve(undefined),
    [signable, version?.id, step?.meaning],
  );
  const [reason, setReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [rejectError, setRejectError] = useState<unknown>();
  const canReject =
    version?.status === 'in_review' &&
    (me.data?.permissions ?? []).includes('core.document.review');

  if (doc.error || me.error) return <ErrorAlert error={doc.error ?? me.error} />;
  if (!doc.data || !me.data) return <Loading />;
  const d = doc.data;

  const reauthenticate = () => {
    const c = challenge.data;
    if (!c || !version) return;
    saveSignContext(
      c.challengeId,
      {
        documentId: d.id,
        versionId: version.id,
        meaning: c.meaning,
        locale,
      },
      c.reauthUrl,
    );
    window.location.assign(c.reauthUrl);
  };

  const reject = async () => {
    if (!version) return;
    setRejecting(true);
    setRejectError(undefined);
    try {
      await documentsApi.rejectVersion(version.id, reason.trim());
      router.push(`/documents/${d.id}`);
    } catch (e) {
      setRejectError(e);
      setRejecting(false);
    }
  };

  const c = challenge.data;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href={`/documents/${d.id}`} className="text-sm">
          {t('common.backToDocument')}
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">{t('sign.title')}</h1>
        <p className="text-muted-foreground">{t('sign.intro')}</p>
      </div>

      {!signable ? (
        <p className="rounded-md border border-border bg-muted px-4 py-3 text-sm">
          {t('sign.notSignable')}
        </p>
      ) : null}
      {challenge.error ? <ErrorAlert error={challenge.error} /> : null}
      {signable && challenge.loading ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t('sign.preparing')}
        </p>
      ) : null}

      {c && version ? (
        <Card aria-labelledby={`${id}-manifestation`} data-testid="signature-manifestation">
          <CardHeader>
            <CardTitle id={`${id}-manifestation`}>{t('sign.manifestation')}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <dl className="grid grid-cols-1 gap-x-4 gap-y-3 text-sm sm:grid-cols-[minmax(10rem,auto)_1fr]">
              <dt className="font-medium text-muted-foreground">{t('sign.meaning')}</dt>
              <dd data-testid="sign-meaning" data-meaning={c.meaning}>
                {t(`common.meanings.${c.meaning}`)}
              </dd>
              <dt className="font-medium text-muted-foreground">{t('sign.statement')}</dt>
              <dd data-testid="sign-statement">
                {locale === 'en' ? c.statement.en : c.statement.fr}
              </dd>
              <dt className="font-medium text-muted-foreground">{t('sign.printedName')}</dt>
              <dd data-testid="sign-printed-name">{me.data.displayName}</dd>
              <dt className="font-medium text-muted-foreground">{t('sign.target')}</dt>
              <dd data-testid="sign-target">
                {t('sign.targetValue', {
                  number: d.number,
                  version: version.version,
                  title: d.title,
                })}
              </dd>
              <dt className="font-medium text-muted-foreground">{t('sign.hash')}</dt>
              <dd className="flex flex-col gap-1">
                <code data-testid="sign-hash" className="break-all font-mono">
                  {c.targetHash}
                </code>
                <span className="text-muted-foreground">
                  {t('sign.hashShort', { hash: shortHash(c.targetHash) })}
                </span>
              </dd>
              <dt className="font-medium text-muted-foreground">{t('sign.expires')}</dt>
              <dd>{format(c.expiresAt)}</dd>
            </dl>
            <p className="rounded-md bg-muted px-4 py-3 text-sm">{t('sign.declaration')}</p>
            <div className="flex flex-col gap-2">
              <div>
                <Button onClick={reauthenticate} aria-describedby={`${id}-reauth-hint`}>
                  {t('sign.reauth')}
                </Button>
              </div>
              <p id={`${id}-reauth-hint`} className={hintClass}>
                {t('sign.reauthHint')}
              </p>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {canReject ? (
        <Card aria-labelledby={`${id}-reject`}>
          <CardHeader>
            <CardTitle id={`${id}-reject`}>{t('sign.reject.legend')}</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                void reject();
              }}
            >
              {rejectError ? <ErrorAlert error={rejectError} /> : null}
              <label htmlFor={`${id}-reason`} className={labelClass}>
                {t('sign.reject.reason')}
              </label>
              <textarea
                id={`${id}-reason`}
                className={fieldClass}
                rows={3}
                required
                aria-describedby={`${id}-reason-hint`}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <p id={`${id}-reason-hint`} className={hintClass}>
                {t('sign.reject.reasonHint')}
              </p>
              <div>
                <Button type="submit" variant="danger" disabled={rejecting || !reason.trim()}>
                  {t('sign.reject.submit')}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
