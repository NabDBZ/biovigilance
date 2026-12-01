'use client';

import { useTranslations } from 'next-intl';
import { fieldClass, labelClass } from '../../documents/_components/form';
import type { FieldDef } from '../_lib/referentials-api';

/** Libellé d'une valeur (énumérations traduites, booléens, sinon la valeur). */
export function useValueLabel(): (field: FieldDef, value: unknown) => string {
  const t = useTranslations('core.referentials');
  return (field, value) => {
    if (typeof value === 'boolean') return t(value ? 'yes' : 'no');
    const s = String(value);
    const key = `values.${field.key}.${s}`;
    return t.has(key as never) ? t(key as never) : s;
  };
}

/** Champs d'un formulaire de référentiel. */
export function FieldInputs({
  idPrefix,
  fields,
  values,
  onChange,
}: {
  idPrefix: string;
  fields: readonly FieldDef[];
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
}) {
  const t = useTranslations('core.referentials');
  const valueLabel = useValueLabel();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map((f) => {
        const id = `${idPrefix}-${f.key}`;
        const label = `${t(`fields.${f.key}` as never)}${f.required ? ` ${t('requiredMark')}` : ''}`;
        if (f.type === 'boolean') {
          return (
            <label key={f.key} className="flex min-h-11 items-center gap-2.5 font-semibold">
              <input
                id={id}
                type="checkbox"
                className="size-5 accent-[var(--color-primary)]"
                checked={values[f.key] === 'true'}
                onChange={(e) => onChange(f.key, e.target.checked ? 'true' : 'false')}
              />
              {label}
            </label>
          );
        }
        return (
          <div key={f.key} className="flex flex-col gap-1">
            <label htmlFor={id} className={labelClass}>
              {label}
            </label>
            {f.type === 'select' ? (
              <select
                id={id}
                className={fieldClass}
                value={values[f.key] ?? ''}
                onChange={(e) => onChange(f.key, e.target.value)}
              >
                {(f.options ?? []).map((o) => (
                  <option key={o} value={o}>
                    {valueLabel(f, o)}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id={id}
                className={fieldClass}
                type={f.type === 'date' ? 'date' : f.type === 'number' ? 'number' : 'text'}
                required={f.required}
                value={values[f.key] ?? ''}
                onChange={(e) => onChange(f.key, e.target.value)}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
