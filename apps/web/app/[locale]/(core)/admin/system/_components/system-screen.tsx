'use client';

import { Badge, Button, DescriptionList, ICON_PROPS, PageHeader, Section } from '@biovigil/ui';
import { Boxes, Database, Download, Server } from 'lucide-react';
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
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <PageHeader
        title={t('title')}
        description={t('intro')}
        actions={
          info.data ? (
            <Button size="lg" onClick={exportInventory}>
              <Download {...ICON_PROPS} />
              {t('export')}
            </Button>
          ) : undefined
        }
      />
      {info.loading && !info.data ? <Loading /> : null}
      {info.error ? <ErrorAlert error={info.error} /> : null}
      {info.data ? (
        <>
          <Section id="system-install" title={t('installTitle')} icon={<Server {...ICON_PROPS} />}>
            <DescriptionList
              items={[
                {
                  term: t('version'),
                  testId: 'system-version',
                  description: (
                    <span className="font-mono">
                      {info.data.application.version}
                      {info.data.application.commitSha ? ` ${info.data.application.commitSha}` : ''}
                    </span>
                  ),
                },
                {
                  term: t('validatedRelease'),
                  description: info.data.validatedRelease ? (
                    <Badge tone="success" icon>
                      {info.data.validatedRelease}
                    </Badge>
                  ) : (
                    <Badge tone="warning" icon>
                      {t('notValidated')}
                    </Badge>
                  ),
                },
                {
                  term: t('contracts'),
                  description: <span className="font-mono">{info.data.contractsVersion}</span>,
                },
                {
                  term: t('region'),
                  description: <span className="font-mono">{info.data.dataRegion}</span>,
                },
                {
                  term: t('lastRestoreTest'),
                  description: info.data.lastRestoreTestAt ? (
                    format(info.data.lastRestoreTestAt)
                  ) : (
                    <Badge tone="warning" icon>
                      {t('noRestoreTest')}
                    </Badge>
                  ),
                },
                {
                  term: t('configHash'),
                  wide: true,
                  description: (
                    <span className="font-mono text-sm break-all">{info.data.configHash}</span>
                  ),
                },
              ]}
            />
          </Section>
          <Section id="components" title={t('components')} icon={<Boxes {...ICON_PROPS} />}>
            <ul className="flex flex-wrap gap-2">
              {info.data.components.map((c) => (
                <li key={c.name}>
                  <Badge tone="neutral" className="font-mono font-normal">
                    {c.name} {c.version}
                  </Badge>
                </li>
              ))}
            </ul>
          </Section>
          <Section
            id="migrations"
            title={t('migrations', { count: info.data.migrations.length })}
            description={t('migrationsHint')}
            icon={<Database {...ICON_PROPS} />}
          >
            <details className="rounded-md border border-border bg-canvas px-4 py-2">
              <summary className="min-h-11 cursor-pointer py-2.5 font-semibold text-primary-strong">
                {t('showMigrations')}
              </summary>
              <ol
                className="mt-2 list-decimal columns-1 pl-6 font-mono text-sm lg:columns-2"
                data-testid="system-migrations"
              >
                {info.data.migrations.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ol>
            </details>
          </Section>
        </>
      ) : null}
    </div>
  );
}
