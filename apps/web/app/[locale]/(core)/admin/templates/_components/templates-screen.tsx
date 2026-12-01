'use client';

import { documentViewSchema, m0Api } from '@biovigil/contracts';
import {
  Button,
  EmptyState,
  FilterBar,
  FormField,
  ICON_PROPS,
  PageHeader,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { FilePlus2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { z } from 'zod';
import { Link } from '../../../../../../i18n/navigation';
import { ErrorAlert, Loading, SuccessNotice, useApi } from '../../../documents/_components/common';
import { fieldClass } from '../../../documents/_components/form';
import { request } from '../../../documents/_lib/api-client';

const catalogueSchema = z.array(
  z.object({
    code: z.string(),
    titleFr: z.string(),
    titleEn: z.string(),
    signaturePlan: z.array(
      z.object({ order: z.number(), meaning: z.string(), role: z.string().optional() }),
    ),
  }),
);

const templatesApi = {
  catalogue: async () => request('GET', '/templates/catalogue', { schema: catalogueSchema }),
  list: async () => request('GET', '/templates', { schema: z.array(m0Api.templateViewSchema) }),
  instantiate: async (code: string, language: 'fr' | 'en', classificationCode: string) =>
    request('POST', `/templates/catalogue/${encodeURIComponent(code)}`, {
      body: { language, classificationCode },
      schema: documentViewSchema,
    }),
};

/** Écran E10 « Gabarits » (`/admin/templates`) : catalogue de M0, plans de signature, gabarits. */
export function TemplatesScreen() {
  const t = useTranslations('core.templates');
  const tMeaning = useTranslations('core.templates.meanings');
  const tRoles = useTranslations('core.roles');
  const locale = useLocale();
  const id = useId();
  const catalogue = useApi(() => templatesApi.catalogue(), []);
  const existing = useApi(() => templatesApi.list(), []);
  const [language, setLanguage] = useState<'fr' | 'en'>(locale === 'en' ? 'en' : 'fr');
  const [classification, setClassification] = useState('CORE-TPL');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState<unknown>();
  const create = async (code: string) => {
    setError(undefined);
    try {
      const doc = await templatesApi.instantiate(code, language, classification);
      setNotice(t('created', { number: doc.number }));
      existing.reload();
    } catch (e) {
      setError(e);
    }
  };
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <PageHeader title={t('title')} description={t('intro')} />
      <SuccessNotice>{notice}</SuccessNotice>
      {error ? <ErrorAlert error={error} /> : null}
      <FilterBar label={t('optionsLabel')}>
        <FormField id={`${id}-lang`} label={t('language')}>
          <select
            id={`${id}-lang`}
            className={fieldClass}
            value={language}
            onChange={(e) => setLanguage(e.target.value === 'en' ? 'en' : 'fr')}
          >
            <option value="fr">{t('languages.fr')}</option>
            <option value="en">{t('languages.en')}</option>
          </select>
        </FormField>
        <FormField id={`${id}-class`} label={t('classification')}>
          <input
            id={`${id}-class`}
            className={fieldClass}
            value={classification}
            onChange={(e) => setClassification(e.target.value)}
          />
        </FormField>
      </FilterBar>
      {catalogue.loading && !catalogue.data ? <Loading /> : null}
      {catalogue.error ? <ErrorAlert error={catalogue.error} /> : null}
      {catalogue.data ? (
        <Table data-testid="template-catalogue">
          <TableCaption>{t('caption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('name')}</TableHead>
              <TableHead scope="col">{t('code')}</TableHead>
              <TableHead scope="col">{t('plan')}</TableHead>
              <TableHead scope="col">{t('action')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {catalogue.data.map((c) => (
              <TableRow key={c.code}>
                <TableCell className="font-semibold">
                  {locale === 'en' ? c.titleEn : c.titleFr}
                </TableCell>
                <TableCell className="font-mono text-sm text-muted-foreground">{c.code}</TableCell>
                <TableCell>
                  {c.signaturePlan.length === 0
                    ? t('generated')
                    : c.signaturePlan
                        .map((s) =>
                          s.role
                            ? t('stepWithRole', {
                                meaning: tMeaning(s.meaning as never),
                                role: tRoles.has(s.role as never)
                                  ? tRoles(s.role as never)
                                  : s.role,
                              })
                            : tMeaning(s.meaning as never),
                        )
                        .join(' → ')}
                </TableCell>
                <TableCell>
                  <Button
                    size="sm"
                    variant="secondary"
                    aria-label={t('createFor', { code: c.code })}
                    onClick={() => void create(c.code)}
                  >
                    <FilePlus2 {...ICON_PROPS} />
                    {t('create')}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
      <section aria-labelledby={`${id}-existing`} className="flex flex-col gap-2">
        <h2
          id={`${id}-existing`}
          className="font-display text-xl font-semibold text-primary-strong"
        >
          {t('existing')}
        </h2>
        {existing.data && existing.data.length === 0 ? (
          <EmptyState
            size="compact"
            illustration="folder"
            title={t('none')}
            description={t('noneHint')}
          />
        ) : null}
        <ul className="flex flex-col divide-y divide-border" data-testid="templates">
          {(existing.data ?? []).map((d) => (
            <li key={d.documentId} className="py-2">
              <Link
                href={`/documents/${d.documentId}`}
                className="font-mono font-semibold text-primary-strong underline"
              >
                {d.number}
              </Link>{' '}
              {t('templateLine', { title: d.title, status: d.status })}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
