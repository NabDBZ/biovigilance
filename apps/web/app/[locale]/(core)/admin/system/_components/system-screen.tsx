'use client';

import { Button } from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { ErrorAlert, Loading, useApi, useDateTime } from '../../../documents/_components/common';
import { configApi } from '../../_lib/config-api';

/** Écran E18 « Système » : inventaire (REQ-M0-003) et export JSON de l'inventaire. */
export function SystemScreen() {
  const t = useTranslations('core.admin.system');
  const format = useDateTime();
  const info = useApi(() => configApi.systemInfo(), []);

  const exportInventory = () => {
    if (!info.data) return;
    const blob = new Blob([JSON.stringify(info.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `biovigil-inventaire-${info.data.application.version}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground">{t('intro')}</p>
      </div>
      {info.loading && !info.data ? <Loading /> : null}
      {info.error ? <ErrorAlert error={info.error} /> : null}
      {info.data ? (
        <>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="font-medium">{t('version')}</dt>
              <dd data-testid="system-version">
                <code>{info.data.application.version}</code>
                {info.data.application.commitSha ? (
                  <>
                    {' '}
                    <code>{info.data.application.commitSha}</code>
                  </>
                ) : null}
              </dd>
            </div>
            <div>
              <dt className="font-medium">{t('validatedRelease')}</dt>
              <dd>{info.data.validatedRelease ?? t('notValidated')}</dd>
            </div>
            <div>
              <dt className="font-medium">{t('contracts')}</dt>
              <dd>
                <code>{info.data.contractsVersion}</code>
              </dd>
            </div>
            <div>
              <dt className="font-medium">{t('region')}</dt>
              <dd>
                <code>{info.data.dataRegion}</code>
              </dd>
            </div>
            <div>
              <dt className="font-medium">{t('configHash')}</dt>
              <dd>
                <code className="break-all">{info.data.configHash}</code>
              </dd>
            </div>
            <div>
              <dt className="font-medium">{t('lastRestoreTest')}</dt>
              <dd>
                {info.data.lastRestoreTestAt
                  ? format(info.data.lastRestoreTestAt)
                  : t('noRestoreTest')}
              </dd>
            </div>
          </dl>
          <section aria-labelledby="components-title">
            <h2 id="components-title" className="text-lg font-semibold">
              {t('components')}
            </h2>
            <ul className="mt-2 grid grid-cols-1 gap-1 text-sm sm:grid-cols-2">
              {info.data.components.map((c) => (
                <li key={c.name}>
                  <code>{c.name}</code> <code>{c.version}</code>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="migrations-title">
            <h2 id="migrations-title" className="text-lg font-semibold">
              {t('migrations', { count: info.data.migrations.length })}
            </h2>
            <ol className="mt-2 list-decimal pl-6 text-sm" data-testid="system-migrations">
              {info.data.migrations.map((m) => (
                <li key={m}>
                  <code>{m}</code>
                </li>
              ))}
            </ol>
          </section>
          <div>
            <Button variant="secondary" onClick={exportInventory}>
              {t('export')}
            </Button>
          </div>
        </>
      ) : null}
    </div>
  );
}
