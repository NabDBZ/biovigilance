'use client';

import {
  Avatar,
  Badge,
  Button,
  buttonClasses,
  Callout,
  ICON_PROPS,
  PageHeader,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { m0Api, pageSchema } from '@biovigil/contracts';
import { Bot, Download, FileSpreadsheet } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import type { z } from 'zod';
import { isRole } from '../../../_shell/roles';
import { useSession } from '../../../_shell/session';
import {
  ErrorAlert,
  Loading,
  SuccessNotice,
  useApi,
  useDateTime,
} from '../../../documents/_components/common';
import { fieldClass, labelClass } from '../../../documents/_components/form';
import { apiBaseUrl, parseInput, request } from '../../../documents/_lib/api-client';

type UserView = z.infer<typeof m0Api.userViewSchema>;

const usersApi = {
  list: async () =>
    request('GET', '/users', { query: { limit: 200 }, schema: pageSchema(m0Api.userViewSchema) }),
  approveRole: async (id: string, reason: string) =>
    request('POST', `/role-assignments/${encodeURIComponent(id)}/approve`, {
      body: parseInput(m0Api.reasonBodySchema, { reason }),
      schema: m0Api.roleAssignmentViewSchema,
    }),
};

/** Courriel masqué par défaut (PII, Loi 25) : première lettre et domaine. */
export function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  return `${local.slice(0, 1)}•••@${domain}`;
}

/** Écran E15 « Utilisateurs et rôles » et rapport d'accès (REQ-M0-012). */
export function UsersScreen() {
  const t = useTranslations('core.admin.users');
  const tRoles = useTranslations('core.roles');
  const format = useDateTime();
  const id = useId();
  const { state } = useSession();
  const perms = state.status === 'ready' ? state.permissions : new Set<string>();
  const meId = state.status === 'ready' ? state.me.id : undefined;
  const canManage = perms.has('core.user.manage');
  const canReport = perms.has('core.access.report');
  const canApprove = perms.has('core.role.approve');
  const users = useApi(
    () => (canManage ? usersApi.list() : Promise.resolve(undefined)),
    [canManage],
  );
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState<unknown>();
  const roleLabel = (code: string) => (isRole(code) ? tRoles(code) : code);
  const items: UserView[] = users.data?.items ?? [];
  const pending = items.flatMap((u) =>
    u.roles.filter((r) => r.state === 'pending_approval').map((r) => ({ user: u, role: r })),
  );

  const approve = async (assignmentId: string, label: string) => {
    setError(undefined);
    try {
      await usersApi.approveRole(assignmentId, reason);
      setNotice(t('approved', { role: label }));
      setReason('');
      users.reload();
    } catch (e) {
      setError(e);
    }
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <PageHeader title={t('title')} description={t('intro')} />
      {canReport ? (
        <section
          aria-labelledby={`${id}-report`}
          className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-surface p-5 shadow-card"
        >
          <span
            aria-hidden="true"
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary-strong"
          >
            <FileSpreadsheet {...ICON_PROPS} className="size-5" />
          </span>
          <div className="flex min-w-60 flex-1 flex-col gap-1">
            <h2
              id={`${id}-report`}
              className="font-display text-xl font-semibold text-primary-strong"
            >
              {t('reportTitle')}
            </h2>
            <p className="text-sm text-muted-foreground">{t('reportIntro')}</p>
          </div>
          <a
            className={buttonClasses('secondary')}
            href={`${apiBaseUrl()}/api/v1/m0/access-report?format=csv`}
            data-testid="access-report-link"
          >
            <Download {...ICON_PROPS} />
            {t('reportCsv')}
          </a>
        </section>
      ) : null}
      {!canManage ? <Callout tone="info">{t('noAccess')}</Callout> : null}
      {users.loading && !users.data && canManage ? <Loading /> : null}
      {users.error ? <ErrorAlert error={users.error} /> : null}
      <SuccessNotice>{notice}</SuccessNotice>
      {error ? <ErrorAlert error={error} /> : null}
      {users.data && pending.length > 0 ? (
        <section aria-labelledby={`${id}-pending`} className="flex flex-col gap-2">
          <h2
            id={`${id}-pending`}
            className="font-display text-xl font-semibold text-primary-strong"
          >
            {t('pendingTitle')}
          </h2>
          {canApprove ? (
            <div className="flex max-w-xl flex-col gap-1">
              <label htmlFor={`${id}-reason`} className={labelClass}>
                {t('reason')}
              </label>
              <input
                id={`${id}-reason`}
                className={fieldClass}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          ) : null}
          <ul className="flex flex-col gap-2 text-sm">
            {pending.map(({ user, role }) => (
              <li key={role.id} className="flex flex-wrap items-center gap-2">
                <span>
                  {t('pendingItem', { user: user.displayName, role: roleLabel(role.roleCode) })}
                </span>
                {canApprove && role.requestedBy !== meId && user.id !== meId ? (
                  <Button
                    size="sm"
                    disabled={reason.trim().length < 3}
                    onClick={() => void approve(role.id, roleLabel(role.roleCode))}
                  >
                    {t('approve')}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {users.data ? (
        <Table>
          <TableCaption>{t('caption', { count: items.length })}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('name')}</TableHead>
              <TableHead scope="col">{t('email')}</TableHead>
              <TableHead scope="col">{t('status')}</TableHead>
              <TableHead scope="col">{t('roles')}</TableHead>
              <TableHead scope="col">{t('lastLogin')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((u) => (
              <TableRow key={u.id} data-testid="user-row">
                <TableCell>
                  <span className="flex items-center gap-3">
                    {u.isServiceAccount ? (
                      <span
                        aria-hidden="true"
                        className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-sunken text-muted-foreground"
                      >
                        <Bot {...ICON_PROPS} className="size-5" />
                      </span>
                    ) : (
                      <Avatar name={u.displayName} />
                    )}
                    <span className="flex flex-col">
                      <span className="font-semibold">{u.displayName}</span>
                      {u.isServiceAccount ? (
                        <span className="text-sm text-muted-foreground">{t('serviceAccount')}</span>
                      ) : null}
                    </span>
                  </span>
                </TableCell>
                <TableCell>
                  <span aria-label={t('maskedEmail')}>{maskEmail(u.email)}</span>
                </TableCell>
                <TableCell>
                  <Badge tone={u.status === 'active' ? 'success' : 'neutral'} icon>
                    {t(`statuses.${u.status}` as never)}
                  </Badge>
                </TableCell>
                <TableCell>
                  <ul className="flex flex-col gap-1">
                    {u.roles.map((r) => (
                      <li key={r.id} className="flex flex-wrap items-center gap-x-2">
                        <Badge tone={r.state === 'active' ? 'info' : 'warning'}>
                          {roleLabel(r.roleCode)}
                        </Badge>
                        <span className="text-sm text-muted-foreground">
                          {t(`roleStates.${r.state}`)}
                          {r.validTo ? ` — ${t('until', { date: format(r.validTo) })}` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                </TableCell>
                <TableCell>{u.lastLoginAt ? format(u.lastLoginAt) : t('never')}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
    </div>
  );
}
