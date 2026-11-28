'use client';

import { buttonClasses } from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { Link } from '../../../../i18n/navigation';

export interface UserMenuProps {
  /** Nom affiché, déjà traduit. */
  name: string;
  /** Libellés traduits des rôles de l'utilisateur. */
  roles: string[];
}

/**
 * Menu utilisateur FACTICE (bouton de divulgation, WAI-ARIA « disclosure ») : profil, préférences,
 * déconnexion. Les actions réelles arrivent avec la session OIDC (lot M0-11).
 */
export function UserMenu({ name, roles }: UserMenuProps) {
  const t = useTranslations('core.userMenu');
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const noticeId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className={buttonClasses('ghost', 'md', 'gap-2 px-2')}
      >
        <span
          aria-hidden="true"
          className="inline-flex size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground"
        >
          {initials}
        </span>
        <span className="sr-only">{t('button', { name })}</span>
        <span aria-hidden="true" className="hidden text-sm font-medium sm:inline">
          {name}
        </span>
      </button>
      <div
        id={panelId}
        hidden={!open}
        className="absolute right-0 z-40 mt-2 w-72 rounded-lg border border-border bg-surface p-4 shadow-lg"
      >
        <p className="font-semibold">{name}</p>
        <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t('rolesLabel')}
        </p>
        <ul className="mt-1 text-sm">
          {roles.map((role) => (
            <li key={role}>{role}</li>
          ))}
        </ul>
        <p id={noticeId} className="mt-3 rounded-md bg-warning-soft p-2 text-xs text-warning">
          {t('demoNotice')}
        </p>
        <ul className="mt-3 flex flex-col gap-1 border-t border-border pt-3 text-sm">
          <li>
            <Link href="/profile" className="block rounded-md px-2 py-1.5 hover:bg-muted">
              {t('profile')}
            </Link>
          </li>
          <li>
            <Link href="/notifications" className="block rounded-md px-2 py-1.5 hover:bg-muted">
              {t('preferences')}
            </Link>
          </li>
          <li>
            <button
              type="button"
              disabled
              aria-describedby={noticeId}
              className={buttonClasses('secondary', 'sm', 'mt-1 w-full')}
            >
              {t('signOut')}
            </button>
          </li>
        </ul>
      </div>
    </div>
  );
}
