'use client';

import {
  DOCUMENT_CREATE_LANGUAGES,
  DOCUMENT_TYPES,
  DOCUMENT_VERSION_STATUSES,
  type DocumentType,
  type DocumentVersionStatus,
  type EntityRef,
  type UUID,
} from '@biovigil/contracts';
import {
  Button,
  buttonClasses,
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
import { FilePlus2, FileText, RotateCcw, Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useMemo, useState } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { documentsApi } from '../_lib/api-client';
import { EMPTY_FILTERS, filterDocuments, type LibraryFilters } from '../_lib/progress';
import { ErrorAlert, Loading, useApi, VersionStatusBadge } from './common';
import { fieldClass } from './form';

/** Écran E5 « Bibliothèque documentaire » : filtres, recherche, liste, création. */
export function Library() {
  const t = useTranslations('core.documents');
  const id = useId();
  const [filters, setFilters] = useState<LibraryFilters>(EMPTY_FILTERS);
  const set = <K extends keyof LibraryFilters>(key: K, value: LibraryFilters[K]) =>
    setFilters((f) => ({
      ...f,
      [key]: value,
      // Un DIN appartient à un produit : changer de produit réinitialise le DIN.
      ...(key === 'productId' ? { presentationId: '' } : {}),
    }));

  const products = useApi(() => documentsApi.listProducts(), []);
  // Filtres serveur (contrat `documentsQuerySchema`) : type, statut, une entité rattachée.
  const entity: EntityRef | undefined = filters.presentationId
    ? { module: 'm0', type: 'presentation', id: filters.presentationId as UUID }
    : filters.productId
      ? { module: 'm0', type: 'product', id: filters.productId as UUID }
      : undefined;
  const docs = useApi(
    () =>
      documentsApi.listDocuments({
        ...(filters.type ? { types: [filters.type] } : {}),
        ...(filters.status ? { status: [filters.status] } : {}),
        ...(entity ? { entity } : {}),
        limit: 100,
      }),
    [filters.type, filters.status, entity?.type, entity?.id],
  );
  const shown = useMemo(
    () => filterDocuments(docs.data?.items ?? [], filters),
    [docs.data, filters],
  );
  const productList = products.data?.items ?? [];
  const presentations = productList.find((p) => p.id === filters.productId)?.presentations ?? [];

  const filtered = JSON.stringify(filters) !== JSON.stringify(EMPTY_FILTERS);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <PageHeader
        title={t('library.title')}
        description={t('library.intro')}
        actions={
          <Link href="/documents/new" className={buttonClasses('primary', 'lg')}>
            <FilePlus2 {...ICON_PROPS} />
            {t('library.newDocument')}
          </Link>
        }
      />

      <form
        role="search"
        aria-label={t('library.filters.legend')}
        onSubmit={(e) => e.preventDefault()}
      >
        <FilterBar
          label={t('library.filters.legend')}
          summary={
            <span data-testid="library-count">{t('library.results', { count: shown.length })}</span>
          }
          actions={
            <Button variant="ghost" onClick={() => setFilters(EMPTY_FILTERS)}>
              <RotateCcw {...ICON_PROPS} />
              {t('library.filters.reset')}
            </Button>
          }
        >
          <FormField
            id={`${id}-q`}
            label={t('library.filters.search')}
            className="!max-w-none basis-full"
          >
            <span className="relative flex items-center">
              <Search
                {...ICON_PROPS}
                className="pointer-events-none absolute left-3 size-5 text-muted-foreground"
              />
              <input
                id={`${id}-q`}
                type="search"
                className={`${fieldClass} pl-10`}
                placeholder={t('library.filters.searchPlaceholder')}
                value={filters.q}
                onChange={(e) => set('q', e.target.value)}
              />
            </span>
          </FormField>
          <FilterSelect
            id={`${id}-type`}
            label={t('library.filters.type')}
            value={filters.type}
            onChange={(v) => set('type', v as DocumentType | '')}
            options={DOCUMENT_TYPES.map((v) => ({ value: v, label: t(`common.types.${v}`) }))}
            allLabel={t('library.filters.all')}
          />
          <FilterSelect
            id={`${id}-status`}
            label={t('library.filters.status')}
            value={filters.status}
            onChange={(v) => set('status', v as DocumentVersionStatus | '')}
            options={DOCUMENT_VERSION_STATUSES.map((v) => ({
              value: v,
              label: t(`versionStatus.${v}`),
            }))}
            allLabel={t('library.filters.all')}
          />
          <FilterSelect
            id={`${id}-language`}
            label={t('library.filters.language')}
            value={filters.language}
            onChange={(v) => set('language', v)}
            options={DOCUMENT_CREATE_LANGUAGES.map((v) => ({
              value: v,
              label: t(`common.languages.${v}`),
            }))}
            allLabel={t('library.filters.all')}
          />
          <FilterSelect
            id={`${id}-product`}
            label={t('library.filters.product')}
            value={filters.productId}
            onChange={(v) => set('productId', v)}
            options={productList.map((p) => ({ value: p.id, label: p.brandName }))}
            allLabel={t('library.filters.all')}
          />
          <FilterSelect
            id={`${id}-din`}
            label={t('library.filters.din')}
            hint={filters.productId ? undefined : t('library.filters.dinHint')}
            value={filters.presentationId}
            onChange={(v) => set('presentationId', v)}
            options={presentations
              .filter((p) => p.din)
              .map((p) => ({
                value: p.id,
                label: t('library.dinOption', { din: p.din ?? '', strength: p.strength }),
              }))}
            allLabel={t('library.filters.all')}
            disabled={!filters.productId}
          />
        </FilterBar>
      </form>

      {products.error ? <ErrorAlert error={products.error} /> : null}
      {docs.error ? (
        <ErrorAlert error={docs.error}>
          <Button variant="secondary" size="sm" className="mt-2" onClick={docs.reload}>
            {t('common.retry')}
          </Button>
        </ErrorAlert>
      ) : null}

      <section aria-label={t('library.resultsLabel')} className="flex flex-col gap-3">
        {docs.loading && !docs.data ? <Loading /> : null}
        {docs.data && shown.length === 0 ? (
          <EmptyState
            illustration={filtered ? 'search' : 'folder'}
            headingLevel={2}
            title={t('library.empty')}
            description={filtered ? t('library.emptyFilteredHint') : t('library.emptyHint')}
            action={
              filtered ? (
                <Button variant="secondary" onClick={() => setFilters(EMPTY_FILTERS)}>
                  <RotateCcw {...ICON_PROPS} />
                  {t('library.filters.reset')}
                </Button>
              ) : (
                <Link href="/documents/new" className={buttonClasses('secondary')}>
                  <FilePlus2 {...ICON_PROPS} />
                  {t('library.newDocument')}
                </Link>
              )
            }
          />
        ) : null}
        {shown.length > 0 ? (
          <Table>
            <TableCaption>{t('library.table.caption')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>{t('library.table.title')}</TableHead>
                <TableHead>{t('library.table.number')}</TableHead>
                <TableHead>{t('library.table.type')}</TableHead>
                <TableHead>{t('library.table.status')}</TableHead>
                <TableHead>{t('library.table.version')}</TableHead>
                <TableHead>{t('library.table.language')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((doc) => (
                <TableRow key={doc.id} data-document-number={doc.number}>
                  <TableCell>
                    <Link
                      href={`/documents/${doc.id}`}
                      className="inline-flex items-center gap-2 font-semibold text-primary-strong underline decoration-primary/30 underline-offset-4 hover:decoration-2"
                    >
                      <FileText {...ICON_PROPS} className="size-5 shrink-0 text-primary" />
                      {doc.title}
                    </Link>
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-sm">
                    {doc.number}
                  </TableCell>
                  <TableCell>{t(`common.types.${doc.type}`)}</TableCell>
                  <TableCell>
                    <VersionStatusBadge status={doc.currentVersion.status} />
                  </TableCell>
                  <TableCell className="tabular-nums">{doc.currentVersion.version}</TableCell>
                  <TableCell>{languageLabel(t, doc.language)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </section>
    </div>
  );
}

type T = ReturnType<typeof useTranslations<'core.documents'>>;

/** Libellé d'une langue de document (`fr`, `en`, `bilingual`), ou le code s'il est inconnu. */
export function languageLabel(t: T, language: string): string {
  return (DOCUMENT_CREATE_LANGUAGES as readonly string[]).includes(language)
    ? t(`common.languages.${language as (typeof DOCUMENT_CREATE_LANGUAGES)[number]}`)
    : language;
}

function FilterSelect({
  id,
  label,
  hint,
  value,
  onChange,
  options,
  allLabel,
  disabled,
}: {
  id: string;
  label: string;
  hint?: string | undefined;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  allLabel: string;
  disabled?: boolean;
}) {
  return (
    <FormField id={id} label={label} hint={hint}>
      <select
        id={id}
        className={fieldClass}
        value={value}
        disabled={disabled}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </FormField>
  );
}
