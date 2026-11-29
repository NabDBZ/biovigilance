'use client';

import { buttonClasses } from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, usePathname } from '../../../../i18n/navigation';
import { isRole } from './roles';
import { loginUrl, useSession } from './session';

/**
 * Menu de l'utilisateur connecté (bouton de divulgation, WAI-ARIA « disclosure ») : nom et rôles
 * lus par `GET /me`, profil, préférences, déconnexion. Sans session : lien de connexion OIDC.
 */
export function UserMenu() {
  const t = useTranslations('core.userMenu');
  const tRoles = useTranslations('core.roles');
  const { state, signOut } = useSession();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const panelId = useId();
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

  if (state.status === 'loading') {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t('loading')}
      </p>
    );
  }
  if (state.status !== 'ready') {
    return (
      <div className="flex items-center gap-2">
        {state.status === 'error' ? (
          <p role="status" className="text-sm text-danger">
            {t('sessionError')}
          </p>
        ) : null}
        <a href={loginUrl(pathname)} className={buttonClasses('secondary', 'sm')}>
          {t('signIn')}
        </a>
      </div>
    );
  }

  const name = state.me.displayName;
  const roles = state.me.roles.filter(isRole).map((role) => tRoles(role));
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
        <p className="text-sm text-muted-foreground">{state.me.email}</p>
        <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t('rolesLabel')}
        </p>
        {roles.length > 0 ? (
          <ul className="mt-1 text-sm">
            {roles.map((role) => (
              <li key={role}>{role}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm">{t('noRole')}</p>
        )}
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
              onClick={() => {
                setOpen(false);
                void signOut();
              }}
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
