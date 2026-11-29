'use client';

import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { ErrorAlert, Loading, useApi, useDateTime } from '../../documents/_components/common';
import { fieldClass } from '../../documents/_components/form';
import { workApi, type NotificationPreference } from '../../tasks/_lib/work-api';

/** Gabarits de notification de M0 proposés dans les préférences (M0-47). */
const CORE_TEMPLATES = ['core.deadline_reminder', 'core.deadline_escalated', 'core.daily_digest'];

function templateKey(code: string): string {
  return code.replace(/[^a-z0-9]+/g, '_');
}

function Inbox() {
  const t = useTranslations('core.work.notifications');
  const format = useDateTime();
  const inbox = useApi(() => workApi.inbox(), []);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState<unknown>();
  const items = inbox.data?.items ?? [];
  const unread = items.filter((n) => !n.readAt).map((n) => n.id);

  const mark = async (ids: string[]) => {
    setError(undefined);
    try {
      await workApi.markRead(ids);
      setNotice(t('allRead'));
      inbox.reload();
    } catch (e) {
      setError(e);
    }
  };

  return (
    <section aria-labelledby="inbox-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="inbox-title" className="text-lg font-semibold">
          {t('inbox')}
        </h2>
        <Button
          variant="secondary"
          size="sm"
          disabled={unread.length === 0}
          onClick={() => void mark(unread)}
        >
          {t('markAllRead')}
        </Button>
      </div>
      <p role="status" className="text-sm text-success empty:hidden">
        {notice}
      </p>
      {error ? <ErrorAlert error={error} /> : null}
      {inbox.loading && !inbox.data ? <Loading /> : null}
      {inbox.error ? <ErrorAlert error={inbox.error} /> : null}
      {inbox.data ? (
        items.length === 0 ? (
          <p className="rounded-md border border-dashed border-border-strong bg-muted px-4 py-6 text-center">
            {t('empty')}
          </p>
        ) : (
          <Table>
            <TableCaption>{t('caption', { count: items.length })}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t('receivedAt')}</TableHead>
                <TableHead scope="col">{t('message')}</TableHead>
                <TableHead scope="col">{t('state')}</TableHead>
                <TableHead scope="col">
                  <span className="sr-only">{t('markRead')}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((n) => (
                <TableRow key={n.id} data-testid="notification-row">
                  <TableCell>{format(n.createdAt)}</TableCell>
                  <TableCell>
                    <span className={n.readAt ? '' : 'font-semibold'}>
                      {t.has(`templates.${templateKey(n.template)}` as never)
                        ? t(`templates.${templateKey(n.template)}` as never)
                        : n.template}
                    </span>
                    <span className="block text-xs text-muted-foreground">{n.rendered}</span>
                  </TableCell>
                  <TableCell>{n.readAt ? t('read') : t('unread')}</TableCell>
                  <TableCell>
                    {n.readAt ? null : (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={t('markReadLabel', { date: format(n.createdAt) })}
                        onClick={() => void mark([n.id])}
                      >
                        {t('markRead')}
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )
      ) : null}
    </section>
  );
}

function Preferences() {
  const t = useTranslations('core.work.notifications');
  const id = useId();
  const prefs = useApi(() => workApi.preferences(), []);
  const [items, setItems] = useState<NotificationPreference[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState<unknown>();

  useEffect(() => {
    if (!prefs.data) return;
    const saved = new Map(prefs.data.items.map((p) => [p.templateCode, p]));
    const codes = [...new Set([...CORE_TEMPLATES, ...saved.keys()])];
    setItems(
      codes.map(
        (code) =>
          saved.get(code) ?? { templateCode: code, emailEnabled: false, digest: 'immediate' },
      ),
    );
  }, [prefs.data]);

  const save = async () => {
    setError(undefined);
    try {
      // Courriel désactivé (QO-52, valeur prudente) : jamais activé depuis l'interface.
      await workApi.savePreferences(items.map((p) => ({ ...p, emailEnabled: false })));
      setNotice(t('saved'));
    } catch (e) {
      setError(e);
    }
  };

  return (
    <Card aria-labelledby={`${id}-title`}>
      <CardHeader>
        <CardTitle id={`${id}-title`}>{t('preferences')}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p id={`${id}-email`} className="rounded-md bg-warning-soft p-2 text-sm text-warning">
          {t('emailDisabled')}
        </p>
        {prefs.loading && !prefs.data ? <Loading /> : null}
        {prefs.error ? <ErrorAlert error={prefs.error} /> : null}
        {prefs.data && prefs.data.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('noPreferences')}</p>
        ) : null}
        {items.length > 0 ? (
          <Table>
            <TableCaption className="sr-only">{t('preferences')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t('template')}</TableHead>
                <TableHead scope="col">{t('digest')}</TableHead>
                <TableHead scope="col">{t('email')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((p, index) => {
                const key = `templates.${templateKey(p.templateCode)}` as never;
                const label = t.has(key) ? t(key) : p.templateCode;
                return (
                  <TableRow key={p.templateCode}>
                    <TableCell>{label}</TableCell>
                    <TableCell>
                      <select
                        aria-label={`${t('digest')} : ${label}`}
                        className={fieldClass}
                        value={p.digest}
                        onChange={(e) =>
                          setItems((all) =>
                            all.map((x, i) =>
                              i === index
                                ? { ...x, digest: e.target.value as 'immediate' | 'daily' }
                                : x,
                            ),
                          )
                        }
                      >
                        <option value="immediate">{t('digestImmediate')}</option>
                        <option value="daily">{t('digestDaily')}</option>
                      </select>
                    </TableCell>
                    <TableCell>
                      <input
                        type="checkbox"
                        checked={false}
                        disabled
                        aria-label={`${t('email')} : ${label}`}
                        aria-describedby={`${id}-email`}
                        className="size-5"
                        readOnly
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : null}
        <div>
          <Button onClick={() => void save()} disabled={items.length === 0}>
            {t('save')}
          </Button>
        </div>
        <p role="status" className="text-sm text-success empty:hidden">
          {notice}
        </p>
        {error ? <ErrorAlert error={error} /> : null}
      </CardContent>
    </Card>
  );
}

/** Écran E19 « Notifications » : boîte de réception et préférences. */
export function NotificationsScreen() {
  const t = useTranslations('core.work.notifications');
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground">{t('intro')}</p>
      </div>
      <Inbox />
      <Preferences />
    </div>
  );
}
