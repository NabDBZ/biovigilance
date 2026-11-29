'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useRouter } from '../../../../i18n/navigation';

/**
 * Barre de recherche globale de l'en-tête (E12) : raccourci ⌘K (macOS) ou Ctrl+K, qui place le
 * focus dans le champ ; la validation ouvre `/search?q=…`.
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
    <form role="search" aria-label={t('label')} onSubmit={submit} className="hidden sm:block">
      <label htmlFor={`${id}-q`} className="sr-only">
        {t('label')}
      </label>
      <input
        ref={input}
        id={`${id}-q`}
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t('placeholder')}
        aria-keyshortcuts="Control+K Meta+K"
        className="min-h-10 w-56 rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-foreground focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus lg:w-72"
        data-testid="global-search"
      />
    </form>
  );
}
