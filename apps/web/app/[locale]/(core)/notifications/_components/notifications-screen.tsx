'use client';

import {
  Badge,
  Button,
  Callout,
  EmptyState,
  ICON_PROPS,
  PageHeader,
  Section,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { BellRing, CheckCheck, Inbox as InboxIcon, Settings2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import {
  ErrorAlert,
  Loading,
  SuccessNotice,
  useApi,
  useDateTime,
} from '../../documents/_components/common';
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
    <Section
      id="inbox"
      variant="flush"
      title={t('inbox')}
      description={t('inboxHint')}
      icon={<InboxIcon {...ICON_PROPS} />}
      actions={
        <Button
          variant="secondary"
          size="sm"
          disabled={unread.length === 0}
          onClick={() => void mark(unread)}
        >
          <CheckCheck {...ICON_PROPS} />
          {t('markAllRead')}
        </Button>
      }
    >
      <SuccessNotice>{notice}</SuccessNotice>
      {error ? <ErrorAlert error={error} /> : null}
      {inbox.loading && !inbox.data ? <Loading /> : null}
      {inbox.error ? <ErrorAlert error={inbox.error} /> : null}
      {inbox.data ? (
        items.length === 0 ? (
          <EmptyState illustration="inbox" title={t('empty')} description={t('emptyHint')} />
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
                  <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                    {format(n.createdAt)}
                  </TableCell>
                  <TableCell>
                    <span className={n.readAt ? '' : 'font-semibold text-primary-strong'}>
                      {t.has(`templates.${templateKey(n.template)}` as never)
                        ? t(`templates.${templateKey(n.template)}` as never)
                        : n.template}
                    </span>
                    <span className="block text-sm text-muted-foreground">{n.rendered}</span>
                  </TableCell>
                  <TableCell>
                    {n.readAt ? (
                      <Badge tone="neutral">{t('read')}</Badge>
                    ) : (
                      <Badge tone="info" icon={<BellRing {...ICON_PROPS} className="size-4" />}>
                        {t('unread')}
                      </Badge>
                    )}
                  </TableCell>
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
    </Section>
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
    <Section
      id={`${id}-prefs`}
      title={t('preferences')}
      description={t('preferencesHint')}
      icon={<Settings2 {...ICON_PROPS} />}
      footer={
        <Button onClick={() => void save()} disabled={items.length === 0}>
          {t('save')}
        </Button>
      }
    >
      <Callout tone="warning" id={`${id}-email`}>
        {t('emailDisabled')}
      </Callout>
      {prefs.loading && !prefs.data ? <Loading /> : null}
      {prefs.error ? <ErrorAlert error={prefs.error} /> : null}
      {prefs.data && prefs.data.items.length === 0 ? (
        <p className="text-muted-foreground">{t('noPreferences')}</p>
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
      <SuccessNotice>{notice}</SuccessNotice>
      {error ? <ErrorAlert error={error} /> : null}
    </Section>
  );
}

/** Écran E19 « Notifications » : boîte de réception et préférences. */
export function NotificationsScreen() {
  const t = useTranslations('core.work.notifications');
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <PageHeader title={t('title')} description={t('intro')} />
      <Inbox />
      <Preferences />
    </div>
  );
}
