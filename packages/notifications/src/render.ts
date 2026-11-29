/**
 * Validation des paramètres et rendu des gabarits (REQ-M0-060, REQ-M0-063 : aucune PII dans une
 * notification).
 *
 * - Les paramètres doivent correspondre **exactement** à la déclaration du gabarit (aucun
 *   paramètre absent ou en trop) et au type déclaré ; chaque valeur est un `SafeParam` strict :
 *   référence `BIO-…`, instant ISO, entier positif ou clé i18n **existante en FR et en EN**.
 *   Tout texte libre est donc refusé. Les erreurs ne citent que des noms et des codes, jamais
 *   la valeur refusée.
 * - Le rendu substitue `{nom}` dans les messages i18n : date en heure de l'Est
 *   (America/Toronto, `fr-CA`/`en-CA`), clé i18n traduite, compte, référence.
 *
 * @packageDocumentation
 */
import { getMessages, hasMessage } from '@biovigil/i18n';
import {
  BiovigilError,
  SafeParam,
  type Locale,
  type NotificationTemplateDef,
  type SafeParamValue,
} from '@biovigil/contracts';

/** Paramètres d'une notification. */
export type NotificationParams = Record<string, SafeParamValue>;

/** Valide les paramètres d'un gabarit ; renvoie une copie normalisée. */
export function validateParams(
  template: NotificationTemplateDef,
  params: unknown,
): NotificationParams {
  if (!params || typeof params !== 'object' || Array.isArray(params)) {
    throw new BiovigilError('VALIDATION', 'errors.notifications.invalid_params', {
      template: template.code,
    });
  }
  const given = params as Record<string, unknown>;
  const declared = Object.keys(template.params);
  const extra = Object.keys(given).filter((k) => !declared.includes(k));
  const missing = declared.filter((k) => !(k in given));
  if (extra.length || missing.length) {
    throw new BiovigilError('VALIDATION', 'errors.notifications.param_names', {
      template: template.code,
      extra: extra.map((k) => k.slice(0, 40)),
      missing,
    });
  }
  const out: NotificationParams = {};
  for (const name of declared) {
    const parsed = SafeParam.safeParse(given[name]);
    if (!parsed.success || parsed.data.kind !== template.params[name]) {
      throw new BiovigilError('VALIDATION', 'errors.notifications.unsafe_param', {
        template: template.code,
        param: name,
        expected: template.params[name] as string,
      });
    }
    const v = parsed.data;
    if (v.kind === 'enum' && (!hasMessage('fr', v.value) || !hasMessage('en', v.value))) {
      throw new BiovigilError('VALIDATION', 'errors.notifications.unknown_i18n_key', {
        template: template.code,
        param: name,
      });
    }
    out[name] = v;
  }
  return out;
}

/** Message i18n d'une clé complète (`core.x.y`). */
export function message(locale: Locale, key: string): string {
  let node: unknown = getMessages(locale);
  for (const part of key.split('.')) {
    node = (node as Record<string, unknown> | undefined)?.[part];
  }
  if (typeof node !== 'string') {
    throw new BiovigilError('VALIDATION', 'errors.notifications.missing_message', { key });
  }
  return node;
}

/** Date affichée en heure de l'Est. */
export function formatDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === 'fr' ? 'fr-CA' : 'en-CA', {
    timeZone: 'America/Toronto',
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(new Date(iso));
}

function valueOf(p: SafeParamValue, locale: Locale): string {
  switch (p.kind) {
    case 'ref':
      return p.value;
    case 'date':
      return formatDate(p.value, locale);
    case 'count':
      return String(p.value);
    case 'enum':
      return message(locale, p.value);
  }
}

/** Substitue `{nom}` par les paramètres rendus. */
export function interpolate(text: string, params: NotificationParams, locale: Locale): string {
  return text.replace(/\{(\w+)\}/g, (all, name: string) => {
    const p = params[name];
    return p ? valueOf(p, locale) : all;
  });
}

/** Rendu d'un gabarit. */
export function renderTemplate(
  template: NotificationTemplateDef,
  params: NotificationParams,
  locale: Locale,
): { subject: string; body: string } {
  return {
    subject: interpolate(message(locale, template.subjectKey), params, locale),
    body: interpolate(message(locale, template.bodyKey), params, locale),
  };
}
