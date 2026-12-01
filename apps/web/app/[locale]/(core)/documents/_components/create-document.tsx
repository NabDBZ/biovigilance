'use client';

import {
  CONFIDENTIALITIES,
  DOCUMENT_CREATE_LANGUAGES,
  DOCUMENT_TYPES,
  type Confidentiality,
  type CreateDocumentInput,
  type DocumentCreateLanguage,
  type DocumentType,
  type UUID,
} from '@biovigil/contracts';
import { Button, buttonClasses } from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';
import { Link, useRouter } from '../../../../../i18n/navigation';
import { ROLES } from '../../_shell/roles';
import { documentsApi } from '../_lib/api-client';
import { ErrorAlert, useApi } from './common';
import { fieldClass, hintClass, labelClass } from './form';

/** Significations proposées dans un plan de signature de document. */
const PLAN_MEANINGS = ['reviewed', 'approved'] as const;
type PlanMeaning = (typeof PLAN_MEANINGS)[number];

interface PlanRow {
  key: number;
  meaning: PlanMeaning;
  role: string;
}

/** Plan par défaut : revue par l'AQ, approbation par le responsable de la pharmacovigilance. */
const DEFAULT_PLAN: PlanRow[] = [
  { key: 1, meaning: 'reviewed', role: 'qa' },
  { key: 2, meaning: 'approved', role: 'pv_head' },
];

const CREATABLE_TYPES = DOCUMENT_TYPES.filter((t) => t !== 'template');

/** Création d'un document (E5 « Créer ») : depuis un gabarit signé ou vide, avec plan de signature. */
export function CreateDocument() {
  const t = useTranslations('core.documents');
  const tRoles = useTranslations('core.roles');
  const id = useId();
  const router = useRouter();
  const templates = useApi(() => documentsApi.listTemplates(), []);
  const products = useApi(() => documentsApi.listProducts(), []);
  const signedTemplates = (templates.data ?? []).filter((tpl) => tpl.status === 'signed');

  const [source, setSource] = useState<'template' | 'blank'>('template');
  const [templateId, setTemplateId] = useState('');
  const [type, setType] = useState<DocumentType>('sop');
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState<DocumentCreateLanguage>('fr');
  const [confidentiality, setConfidentiality] = useState<Confidentiality>('internal');
  const [classification, setClassification] = useState('CORE-SOP');
  const [productId, setProductId] = useState('');
  const [plan, setPlan] = useState<PlanRow[]>(DEFAULT_PLAN);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();

  const effectiveSource = signedTemplates.length === 0 ? 'blank' : source;
  const chosenTemplate = templateId || signedTemplates[0]?.documentId || '';

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    const input: CreateDocumentInput = {
      type,
      title: title.trim(),
      module: 'm0',
      language,
      confidentiality,
      classificationCode: classification.trim(),
      source:
        effectiveSource === 'template'
          ? { kind: 'template', templateDocumentId: chosenTemplate as UUID }
          : { kind: 'blank' },
      ...(productId
        ? { links: [{ entity: { module: 'm0', type: 'product', id: productId as UUID } }] }
        : {}),
      signaturePlanOverride: plan.map((row, i) => ({
        order: i + 1,
        meaning: row.meaning,
        assigneeRole: row.role,
      })),
    };
    try {
      const doc = await documentsApi.createDocument(input);
      router.push(`/documents/${doc.id}/edit`);
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  const updateRow = (key: number, patch: Partial<PlanRow>) =>
    setPlan((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t('create.title')}</h1>
        <p className="text-muted-foreground">{t('create.intro')}</p>
      </div>
      {templates.error ? <ErrorAlert error={templates.error} /> : null}
      {error ? <ErrorAlert error={error} /> : null}
      <form
        onSubmit={(e) => void submit(e)}
        className="flex flex-col gap-5 rounded-lg border border-border bg-surface p-5"
      >
        <fieldset className="flex flex-col gap-2">
          <legend className={labelClass}>{t('create.source.legend')}</legend>
          {(['template', 'blank'] as const).map((value) => (
            <label key={value} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name={`${id}-source`}
                value={value}
                checked={effectiveSource === value}
                disabled={value === 'template' && signedTemplates.length === 0}
                onChange={() => setSource(value)}
              />
              {t(`create.source.${value}`)}
            </label>
          ))}
          {templates.data && signedTemplates.length === 0 ? (
            <p className={hintClass}>{t('create.templateNone')}</p>
          ) : null}
        </fieldset>

        {effectiveSource === 'template' && signedTemplates.length > 0 ? (
          <Field id={`${id}-template`} label={t('create.template')}>
            <select
              id={`${id}-template`}
              className={fieldClass}
              value={chosenTemplate}
              onChange={(e) => setTemplateId(e.target.value)}
            >
              {signedTemplates.map((tpl) => (
                <option key={tpl.documentId} value={tpl.documentId}>
                  {tpl.number} — {tpl.title}
                </option>
              ))}
            </select>
          </Field>
        ) : null}

        <Field id={`${id}-title`} label={t('create.docTitle')}>
          <input
            id={`${id}-title`}
            className={fieldClass}
            required
            maxLength={500}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field id={`${id}-type`} label={t('create.docType')}>
            <select
              id={`${id}-type`}
              className={fieldClass}
              value={type}
              onChange={(e) => setType(e.target.value as DocumentType)}
            >
              {CREATABLE_TYPES.map((v) => (
                <option key={v} value={v}>
                  {t(`common.types.${v}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field id={`${id}-language`} label={t('create.language')}>
            <select
              id={`${id}-language`}
              className={fieldClass}
              value={language}
              onChange={(e) => setLanguage(e.target.value as DocumentCreateLanguage)}
            >
              {DOCUMENT_CREATE_LANGUAGES.map((v) => (
                <option key={v} value={v}>
                  {t(`common.languages.${v}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field id={`${id}-confidentiality`} label={t('create.confidentiality')}>
            <select
              id={`${id}-confidentiality`}
              className={fieldClass}
              value={confidentiality}
              onChange={(e) => setConfidentiality(e.target.value as Confidentiality)}
            >
              {CONFIDENTIALITIES.map((v) => (
                <option key={v} value={v}>
                  {t(`common.confidentialities.${v}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field id={`${id}-product`} label={t('create.product')}>
            <select
              id={`${id}-product`}
              className={fieldClass}
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
            >
              <option value="">{t('create.productNone')}</option>
              {(products.data?.items ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.brandName}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field
          id={`${id}-classification`}
          label={t('create.classification')}
          hint={t('create.classificationHint')}
        >
          <input
            id={`${id}-classification`}
            className={fieldClass}
            required
            aria-describedby={`${id}-classification-hint`}
            value={classification}
            onChange={(e) => setClassification(e.target.value)}
          />
        </Field>

        <fieldset className="flex flex-col gap-3" aria-describedby={`${id}-plan-hint`}>
          <legend className={labelClass}>{t('create.plan.legend')}</legend>
          <p id={`${id}-plan-hint`} className={hintClass}>
            {t('create.plan.hint')}
          </p>
          <ol className="flex flex-col gap-3">
            {plan.map((row, index) => {
              const order = index + 1;
              return (
                <li
                  key={row.key}
                  className="grid grid-cols-1 items-end gap-3 rounded-md border border-border p-3 sm:grid-cols-[1fr_1fr_auto]"
                >
                  <Field
                    id={`${id}-plan-${row.key}-meaning`}
                    label={t('create.plan.meaning', { order })}
                  >
                    <select
                      id={`${id}-plan-${row.key}-meaning`}
                      className={fieldClass}
                      value={row.meaning}
                      onChange={(e) =>
                        updateRow(row.key, { meaning: e.target.value as PlanMeaning })
                      }
                    >
                      {PLAN_MEANINGS.map((m) => (
                        <option key={m} value={m}>
                          {t(`common.meanings.${m}`)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field id={`${id}-plan-${row.key}-role`} label={t('create.plan.role', { order })}>
                    <select
                      id={`${id}-plan-${row.key}-role`}
                      className={fieldClass}
                      value={row.role}
                      onChange={(e) => updateRow(row.key, { role: e.target.value })}
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {tRoles(r)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Button
                    variant="ghost"
                    disabled={plan.length <= 1}
                    onClick={() => setPlan((rows) => rows.filter((r) => r.key !== row.key))}
                  >
                    {t('create.plan.remove', { order })}
                  </Button>
                </li>
              );
            })}
          </ol>
          <div>
            <Button
              variant="secondary"
              onClick={() =>
                setPlan((rows) => [
                  ...rows,
                  {
                    key: Math.max(0, ...rows.map((r) => r.key)) + 1,
                    meaning: 'approved',
                    role: 'qa',
                  },
                ])
              }
            >
              {t('create.plan.add')}
            </Button>
          </div>
        </fieldset>

        <div className="flex flex-wrap justify-end gap-2">
          <Link href="/documents" className={buttonClasses('secondary')}>
            {t('create.cancel')}
          </Link>
          <Button type="submit" disabled={busy || !title.trim() || !classification.trim()}>
            {busy ? t('create.creating') : t('create.submit')}
          </Button>
        </div>
      </form>
    </div>
  );
}

function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      {children}
      {hint ? (
        <p id={`${id}-hint`} className={hintClass}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
