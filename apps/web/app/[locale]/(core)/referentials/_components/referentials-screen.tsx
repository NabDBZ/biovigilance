'use client';

import {
  Button,
  EmptyState,
  ICON_PROPS,
  PageHeader,
  Section,
  SubNav,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import {
  Building2,
  FlaskConical,
  Handshake,
  KeyRound,
  Package,
  Pill,
  Plus,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { useSession } from '../../_shell/session';
import { ErrorAlert, Loading, SuccessNotice, useApi } from '../../documents/_components/common';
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

/** Pictogramme de chaque liste de référence (décoratif). */
const KIND_ICONS: Record<ReferentialKind, LucideIcon> = {
  product: Pill,
  presentation: Package,
  substance: FlaskConical,
  organization: Building2,
  partner: Handshake,
  person: UsersRound,
  authorization: KeyRound,
};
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
      <PageHeader title={t('title')} description={t('intro')} />
      <SubNav
        label={t('kindsLabel')}
        linkAs={Link}
        items={REFERENTIAL_KINDS.map((k) => {
          const Icon = KIND_ICONS[k];
          return {
            href: `/referentials/${k}`,
            label: t(`kinds.${k}`),
            icon: <Icon {...ICON_PROPS} />,
            current: k === kind,
          };
        })}
      />
      <SuccessNotice>{notice}</SuccessNotice>
      {error ? <ErrorAlert error={error} /> : null}
      <section aria-labelledby={`${id}-list`} className="flex flex-col gap-2">
        <h2 id={`${id}-list`} className="font-display text-xl font-semibold text-primary-strong">
          {t(`kinds.${kind}`)}
        </h2>
        {list.loading && !list.data ? <Loading /> : null}
        {list.error ? <ErrorAlert error={list.error} /> : null}
        {list.data && list.data.items.length === 0 ? (
          <EmptyState illustration="folder" title={t('empty')} description={t('emptyHint')} />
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
                              className="font-semibold text-primary-strong underline decoration-primary/30 underline-offset-4 hover:decoration-2"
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
        <Section
          id={`${id}-create`}
          title={t('createTitle', { kind: t(`kinds.${kind}`) })}
          description={t('createHint')}
          icon={<Plus {...ICON_PROPS} />}
        >
          <form onSubmit={create} className="flex flex-col gap-4">
            <FieldInputs
              idPrefix={`${id}-new`}
              fields={fields.filter((f) => !f.readOnly)}
              values={values}
              onChange={(k, v) => setValues((s) => ({ ...s, [k]: v }))}
            />
            <div>
              <Button type="submit" data-testid="referential-create">
                <Plus {...ICON_PROPS} />
                {t('create')}
              </Button>
            </div>
          </form>
        </Section>
      ) : null}
    </div>
  );
}
