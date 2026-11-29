'use client';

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
import { useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { useSession } from '../../_shell/session';
import { ErrorAlert, Loading, useApi } from '../../documents/_components/common';
import {
  CREATABLE_KINDS,
  REFERENTIAL_FIELDS,
  REFERENTIAL_KINDS,
  dataToForm,
  formToData,
  maskPii,
  referentialsApi,
  titleOf,
  type ReferentialKind,
} from '../_lib/referentials-api';
import { FieldInputs, useValueLabel } from './fields';

/** Écran E13 « Référentiels » : liste d'un type, création des types simples. */
export function ReferentialsScreen({ kind }: { kind: ReferentialKind }) {
  const t = useTranslations('core.referentials');
  const id = useId();
  const valueLabel = useValueLabel();
  const { state } = useSession();
  const canWrite = state.status === 'ready' && state.permissions.has('core.referential.write');
  const list = useApi(() => referentialsApi.list(kind), [kind]);
  const fields = REFERENTIAL_FIELDS[kind];
  const listed = fields.filter((f) => f.type !== 'ref').slice(0, 4);
  const [values, setValues] = useState<Record<string, string>>(() => dataToForm(fields));
  const [notice, setNotice] = useState('');
  const [error, setError] = useState<unknown>();
  const creatable = canWrite && CREATABLE_KINDS.includes(kind);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setError(undefined);
    try {
      const data: Record<string, unknown> = formToData(fields, values);
      if (kind === 'product') data.substanceIds = [];
      await referentialsApi.create(kind, data);
      setNotice(t('created'));
      setValues(dataToForm(fields));
      list.reload();
    } catch (err) {
      setError(err);
    }
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground">{t('intro')}</p>
      </div>
      <nav aria-label={t('kindsLabel')}>
        <ul className="flex flex-wrap gap-2">
          {REFERENTIAL_KINDS.map((k) => (
            <li key={k}>
              <Link
                href={`/referentials/${k}`}
                aria-current={k === kind ? 'page' : undefined}
                className={
                  k === kind
                    ? 'inline-block rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground'
                    : 'inline-block rounded-md border border-border-strong px-3 py-2 text-sm font-medium text-foreground hover:bg-muted'
                }
              >
                {t(`kinds.${k}`)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <p role="status" className="text-sm text-success empty:hidden">
        {notice}
      </p>
      {error ? <ErrorAlert error={error} /> : null}
      <section aria-labelledby={`${id}-list`} className="flex flex-col gap-2">
        <h2 id={`${id}-list`} className="text-lg font-semibold">
          {t(`kinds.${kind}`)}
        </h2>
        {list.loading && !list.data ? <Loading /> : null}
        {list.error ? <ErrorAlert error={list.error} /> : null}
        {list.data && list.data.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('empty')}</p>
        ) : null}
        {list.data && list.data.items.length > 0 ? (
          <Table data-testid="referential-list">
            <TableCaption>{t('caption', { count: list.data.items.length })}</TableCaption>
            <TableHeader>
              <TableRow>
                {listed.map((f) => (
                  <TableHead key={f.key} scope="col">
                    {t(`fields.${f.key}` as never)}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.data.items.map((item) => {
                const row = item as Record<string, unknown>;
                return (
                  <TableRow key={String(row.id)} data-testid="referential-row">
                    {listed.map((f, i) => {
                      const raw = row[f.key];
                      const text =
                        raw === undefined || raw === null
                          ? '—'
                          : f.pii && typeof raw === 'string'
                            ? maskPii(raw)
                            : valueLabel(f, raw);
                      return (
                        <TableCell key={f.key}>
                          {i === 0 ? (
                            <Link
                              href={`/referentials/${kind}/${String(row.id)}`}
                              className="font-medium text-primary-strong underline"
                            >
                              {f.pii ? text : titleOf(kind, row) || text}
                            </Link>
                          ) : (
                            text
                          )}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : null}
      </section>
      {creatable ? (
        <section aria-labelledby={`${id}-create`} className="rounded-lg border border-border p-4">
          <h2 id={`${id}-create`} className="text-lg font-semibold">
            {t('createTitle', { kind: t(`kinds.${kind}`) })}
          </h2>
          <form onSubmit={create} className="mt-3 flex flex-col gap-3">
            <FieldInputs
              idPrefix={`${id}-new`}
              fields={fields.filter((f) => !f.readOnly)}
              values={values}
              onChange={(k, v) => setValues((s) => ({ ...s, [k]: v }))}
            />
            <div>
              <Button type="submit" data-testid="referential-create">
                {t('create')}
              </Button>
            </div>
          </form>
        </section>
      ) : null}
    </div>
  );
}
