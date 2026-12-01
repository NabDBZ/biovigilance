'use client';

import { ICON_PROPS } from '@biovigil/ui';
import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link, useRouter } from '../../../../i18n/navigation';

/**
 * Barre de recherche globale de l'en-tête (E12) : raccourci ⌘K (macOS) ou Ctrl+K, qui place le
 * focus dans le champ ; la validation ouvre `/search?q=…`. Sur petit écran : bouton vers `/search`.
 */
export function GlobalSearch() {
  const t = useTranslations('core.search.global');
  const router = useRouter();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const text = q.trim();
    router.push(text ? `/search?q=${encodeURIComponent(text)}` : '/search');
  };
  return (
    <>
      <Link
        href="/search"
        className="inline-flex size-11 items-center justify-center rounded-md text-primary-strong hover:bg-primary-soft sm:hidden"
      >
        <Search {...ICON_PROPS} className="size-5" />
        <span className="sr-only">{t('label')}</span>
      </Link>
      <form
        role="search"
        aria-label={t('label')}
        onSubmit={submit}
        className="relative hidden w-full max-w-md sm:block"
      >
        <label htmlFor={`${id}-q`} className="sr-only">
          {t('label')}
        </label>
        <Search
          {...ICON_PROPS}
          className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground"
        />
        <input
          ref={input}
          id={`${id}-q`}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('placeholder')}
          aria-keyshortcuts="Control+K Meta+K"
          className="min-h-11 w-full rounded-full border border-border-strong bg-canvas py-2 pr-4 pl-11 text-base text-foreground placeholder:text-muted-foreground hover:border-primary focus-visible:border-primary focus-visible:bg-surface focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
          data-testid="global-search"
        />
      </form>
    </>
  );
}
