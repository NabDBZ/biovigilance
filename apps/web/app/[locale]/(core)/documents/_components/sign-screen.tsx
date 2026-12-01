'use client';

import {
  Button,
  buttonClasses,
  Callout,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  FormField,
  ICON_PROPS,
  LoadingState,
  PageHeader,
  StepIndicator,
} from '@biovigil/ui';
import { ArrowLeft, ShieldCheck, Signature, Undo2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Link, useRouter } from '../../../../../i18n/navigation';
import { documentsApi, findVersion } from '../_lib/api-client';
import { canSignStep, nextPendingStep, shortHash } from '../_lib/progress';
import { saveSignContext } from '../_lib/sign-context';
import { ErrorAlert, Loading, useApi, useDateTime } from './common';
import { fieldClass, hintClass } from './form';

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
      <Link
        href={`/documents/${d.id}`}
        className={buttonClasses('ghost', 'sm', '-ml-3 self-start')}
      >
        <ArrowLeft {...ICON_PROPS} />
        {t('common.backToDocument')}
      </Link>
      <PageHeader title={t('sign.title')} description={t('sign.intro')} />
      <StepIndicator
        label={t('sign.steps.label')}
        steps={[
          { id: 'check', label: t('sign.steps.check') },
          { id: 'reauth', label: t('sign.steps.reauth') },
          { id: 'done', label: t('sign.steps.done') },
        ]}
        current={0}
        srCompleted={t('detail.progress.srCompleted')}
        srCurrent={t('detail.progress.srCurrent')}
      />

      {!signable ? <Callout tone="info">{t('sign.notSignable')}</Callout> : null}
      {challenge.error ? <ErrorAlert error={challenge.error} /> : null}
      {signable && challenge.loading ? (
        <LoadingState label={t('sign.preparing')} size="block" />
      ) : null}

      {c && version ? (
        <Card aria-labelledby={`${id}-manifestation`} data-testid="signature-manifestation">
          <CardHeader icon={<Signature {...ICON_PROPS} />}>
            <CardTitle id={`${id}-manifestation`}>{t('sign.manifestation')}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-[minmax(11rem,auto)_1fr] [&>dt]:text-sm [&>dt]:font-semibold [&>dd]:border-b [&>dd]:border-border [&>dd]:pb-3 sm:[&>dt]:border-b sm:[&>dt]:border-border sm:[&>dt]:pb-3">
              <dt className="text-muted-foreground">{t('sign.meaning')}</dt>
              <dd
                data-testid="sign-meaning"
                data-meaning={c.meaning}
                className="font-semibold text-primary-strong"
              >
                {t(`common.meanings.${c.meaning}`)}
              </dd>
              <dt className="text-muted-foreground">{t('sign.statement')}</dt>
              <dd data-testid="sign-statement">
                {locale === 'en' ? c.statement.en : c.statement.fr}
              </dd>
              <dt className="text-muted-foreground">{t('sign.printedName')}</dt>
              <dd data-testid="sign-printed-name">{me.data.displayName}</dd>
              <dt className="text-muted-foreground">{t('sign.target')}</dt>
              <dd data-testid="sign-target">
                {t('sign.targetValue', {
                  number: d.number,
                  version: version.version,
                  title: d.title,
                })}
              </dd>
              <dt className="text-muted-foreground">{t('sign.hash')}</dt>
              <dd className="flex flex-col gap-1">
                <code data-testid="sign-hash" className="break-all font-mono text-sm">
                  {c.targetHash}
                </code>
                <span className="text-sm text-muted-foreground">
                  {t('sign.hashShort', { hash: shortHash(c.targetHash) })}
                </span>
              </dd>
              <dt className="text-muted-foreground">{t('sign.expires')}</dt>
              <dd>{format(c.expiresAt)}</dd>
            </dl>
            <Callout tone="warning" title={t('sign.declarationTitle')}>
              {t('sign.declaration')}
            </Callout>
            <div className="flex flex-col gap-2">
              <div>
                <Button size="lg" onClick={reauthenticate} aria-describedby={`${id}-reauth-hint`}>
                  <ShieldCheck {...ICON_PROPS} />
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
          <CardHeader icon={<Undo2 {...ICON_PROPS} />}>
            <CardTitle id={`${id}-reject`}>{t('sign.reject.legend')}</CardTitle>
            <CardDescription>{t('sign.reject.intro')}</CardDescription>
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
              <FormField
                id={`${id}-reason`}
                label={t('sign.reject.reason')}
                hint={t('sign.reject.reasonHint')}
              >
                <textarea
                  id={`${id}-reason`}
                  className={fieldClass}
                  rows={3}
                  required
                  aria-describedby={`${id}-reason-hint`}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </FormField>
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
