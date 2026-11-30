'use client';

import { documentViewSchema, m0Api } from '@biovigil/contracts';
import {
  Button,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { z } from 'zod';
import { Link } from '../../../../../../i18n/navigation';
import { ErrorAlert, Loading, useApi } from '../../../documents/_components/common';
import { fieldClass, labelClass } from '../../../documents/_components/form';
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
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground">{t('intro')}</p>
      </div>
      <p role="status" className="text-sm text-success empty:hidden">
        {notice}
      </p>
      {error ? <ErrorAlert error={error} /> : null}
      <div className="grid max-w-xl gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-lang`} className={labelClass}>
            {t('language')}
          </label>
          <select
            id={`${id}-lang`}
            className={fieldClass}
            value={language}
            onChange={(e) => setLanguage(e.target.value === 'en' ? 'en' : 'fr')}
          >
            <option value="fr">{t('languages.fr')}</option>
            <option value="en">{t('languages.en')}</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-class`} className={labelClass}>
            {t('classification')}
          </label>
          <input
            id={`${id}-class`}
            className={fieldClass}
            value={classification}
            onChange={(e) => setClassification(e.target.value)}
          />
        </div>
      </div>
      {catalogue.loading && !catalogue.data ? <Loading /> : null}
      {catalogue.error ? <ErrorAlert error={catalogue.error} /> : null}
      {catalogue.data ? (
        <Table data-testid="template-catalogue">
          <TableCaption>{t('caption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('code')}</TableHead>
              <TableHead scope="col">{t('name')}</TableHead>
              <TableHead scope="col">{t('plan')}</TableHead>
              <TableHead scope="col">{t('action')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {catalogue.data.map((c) => (
              <TableRow key={c.code}>
                <TableCell>{c.code}</TableCell>
                <TableCell>{locale === 'en' ? c.titleEn : c.titleFr}</TableCell>
                <TableCell>
                  {c.signaturePlan.length === 0
                    ? t('generated')
                    : c.signaturePlan
                        .map((s) =>
                          s.role
                            ? t('stepWithRole', {
                                meaning: tMeaning(s.meaning as never),
                                role: s.role,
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
                    {t('create')}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
      <section aria-labelledby={`${id}-existing`} className="flex flex-col gap-2">
        <h2 id={`${id}-existing`} className="text-lg font-semibold">
          {t('existing')}
        </h2>
        {existing.data && existing.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('none')}</p>
        ) : null}
        <ul className="flex flex-col gap-1 text-sm" data-testid="templates">
          {(existing.data ?? []).map((d) => (
            <li key={d.documentId}>
              <Link href={`/documents/${d.documentId}`} className="text-primary-strong underline">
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
