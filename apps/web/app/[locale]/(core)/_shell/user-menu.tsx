'use client';

import { Avatar, buttonClasses, cn, ICON_PROPS } from '@biovigil/ui';
import { BadgeCheck, Bell, ChevronDown, LogIn, LogOut, UserRound } from 'lucide-react';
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
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <span aria-hidden="true" className="size-10 animate-pulse rounded-full bg-sunken" />
        <span className="sr-only">{t('loading')}</span>
      </p>
    );
  }
  if (state.status !== 'ready') {
    return (
      <div className="flex items-center gap-2">
        {state.status === 'error' ? (
          <p role="status" className="hidden text-sm font-semibold text-danger sm:block">
            {t('sessionError')}
          </p>
        ) : null}
        <a href={loginUrl(pathname)} className={buttonClasses('primary', 'sm')}>
          <LogIn {...ICON_PROPS} />
          {t('signIn')}
        </a>
      </div>
    );
  }

  const name = state.me.displayName;
  const roles = state.me.roles.filter(isRole).map((role) => tRoles(role));
  const itemClass =
    'flex min-h-11 items-center gap-3 rounded-md px-3 text-base text-foreground no-underline hover:bg-primary-soft';

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 items-center gap-2 rounded-full py-1 pr-2 pl-1 text-foreground hover:bg-primary-soft"
      >
        <Avatar name={name} />
        <span className="sr-only">{t('button', { name })}</span>
        <span
          aria-hidden="true"
          className="hidden max-w-60 truncate text-sm font-semibold lg:inline"
        >
          {name}
        </span>
        <ChevronDown
          {...ICON_PROPS}
          className={cn('size-4 text-muted-foreground transition-transform', open && 'rotate-180')}
        />
      </button>
      <div
        id={panelId}
        hidden={!open}
        className="absolute right-0 z-40 mt-2 w-80 max-w-[calc(100vw-1.5rem)] animate-rise overflow-hidden rounded-lg border border-border bg-surface shadow-raised"
      >
        <div className="flex items-center gap-3 bg-primary-soft/60 p-4">
          <Avatar name={name} size="lg" />
          <div className="min-w-0">
            <p className="truncate font-semibold">{name}</p>
            <p className="truncate text-sm text-muted-foreground">{state.me.email}</p>
          </div>
        </div>
        <div className="p-4 pb-2">
          <p className="text-xs font-semibold tracking-[0.08em] text-muted-foreground uppercase">
            {t('roleHeading')}
          </p>
          {roles.length > 0 ? (
            <ul className="mt-2 flex flex-col gap-1.5">
              {roles.map((role) => (
                <li
                  key={role}
                  className="flex items-start gap-2 text-sm font-semibold text-primary-strong"
                >
                  <BadgeCheck {...ICON_PROPS} className="mt-0.5 size-4 shrink-0 text-primary" />
                  {role}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm">{t('noRole')}</p>
          )}
        </div>
        <ul className="flex flex-col gap-0.5 border-t border-border p-2">
          <li>
            <Link href="/profile" className={itemClass}>
              <UserRound {...ICON_PROPS} className="size-5 text-primary" />
              {t('profile')}
            </Link>
          </li>
          <li>
            <Link href="/notifications" className={itemClass}>
              <Bell {...ICON_PROPS} className="size-5 text-primary" />
              {t('preferences')}
            </Link>
          </li>
          <li className="mt-1 border-t border-border pt-2">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                void signOut();
              }}
              className={cn(itemClass, 'w-full text-left')}
            >
              <LogOut {...ICON_PROPS} className="size-5 text-primary" />
              {t('signOut')}
            </button>
          </li>
        </ul>
      </div>
    </div>
  );
}
