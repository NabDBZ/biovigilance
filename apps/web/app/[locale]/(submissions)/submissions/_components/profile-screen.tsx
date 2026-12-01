'use client';

import {
  Button,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { useSession } from '../../../(core)/_shell/session';
import { m6Api } from '../../_lib/api-client';
import {
  PROFILE_MANAGE_PERMISSION,
  UNCONFIGURED_PROFILE,
  isProfileNotConfigured,
} from '../../_lib/profile';
import {
  DateTime,
  ErrorAlert,
  Loading,
  M6Nav,
  Notice,
  PageHeader,
  fieldClass,
  labelClass,
  useApi,
  useAuthorityLabel,
} from '../../_components/common';

/** Écran « Profil et contacts » : numéro de compagnie REP, contacts masqués selon le rôle. */
export function ProfileScreen() {
  const t = useTranslations('m6.profile');
  const tc = useTranslations('m6.common');
  const authority = useAuthorityLabel();
  const uid = useId();
  const profile = useApi(() => m6Api.profile(), []);
  const [companyId, setCompanyId] = useState('');
  const [reason, setReason] = useState('');
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<unknown>();
  const { state } = useSession();
  const canManage = state.status === 'ready' && state.permissions.has(PROFILE_MANAGE_PERMISSION);
  if (profile.loading) return <Loading />;
  // Profil absent : état « non configuré » (invitation à le compléter si l'utilisateur le peut).
  const notConfigured = isProfileNotConfigured(profile.error);
  if (!notConfigured && (profile.error || !profile.data)) {
    return <ErrorAlert error={profile.error} />;
  }
  const p = profile.data ?? UNCONFIGURED_PROFILE;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(undefined);
    setSaved(false);
    try {
      await m6Api.updateProfile({ hcCompanyId: companyId.trim(), reason: reason.trim() });
      setSaved(true);
      setReason('');
      profile.reload();
    } catch (err) {
      setError(err);
    }
  };
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('title')} intro={t('intro')} />
      <M6Nav current="profile" />
      {notConfigured ? (
        <Notice>{t(canManage ? 'notConfiguredManage' : 'notConfigured')}</Notice>
      ) : null}
      <section aria-labelledby={`${uid}-id`} className="flex flex-col gap-2">
        <h2 id={`${uid}-id`} className="font-display text-xl font-semibold text-primary-strong">
          {t('companyId')}
        </h2>
        <p data-testid="company-id">{p.hcCompanyId ?? t('notSet')}</p>
        <p className="text-sm">
          {t('repCoLastSent')} : <DateTime iso={p.repCoLastSentAt} />
        </p>
        <form onSubmit={submit} className="flex max-w-md flex-col gap-3" aria-label={t('edit')}>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${uid}-cid`} className={labelClass}>
              {t('companyIdInput')}
            </label>
            <input
              id={`${uid}-cid`}
              className={fieldClass}
              value={companyId}
              onChange={(e) => setCompanyId(e.target.value)}
              required
              maxLength={50}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${uid}-reason`} className={labelClass}>
              {tc('reason')}
            </label>
            <input
              id={`${uid}-reason`}
              className={fieldClass}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
            />
          </div>
          <Button type="submit" variant="secondary">
            {tc('save')}
          </Button>
        </form>
        {saved ? <Notice>{tc('saved')}</Notice> : null}
        {error ? <ErrorAlert error={error} /> : null}
      </section>
      <section aria-labelledby={`${uid}-contacts`} className="flex flex-col gap-2">
        <h2
          id={`${uid}-contacts`}
          className="font-display text-xl font-semibold text-primary-strong"
        >
          {t('contacts')}
        </h2>
        <Table data-testid="contacts">
          <TableCaption>{t('contactsCaption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('colName')}</TableHead>
              <TableHead scope="col">{t('colRole')}</TableHead>
              <TableHead scope="col">{t('colAuthority')}</TableHead>
              <TableHead scope="col">{t('colEmail')}</TableHead>
              <TableHead scope="col">{t('colPhone')}</TableHead>
              <TableHead scope="col">{t('colFax')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {p.contacts.map((c) => (
              <TableRow key={c.id}>
                <TableCell>{c.masked ? tc('masked') : c.fullName}</TableCell>
                <TableCell>{t(`roles.${c.role}`)}</TableCell>
                <TableCell>{c.authority ? authority(c.authority) : t('allAuthorities')}</TableCell>
                <TableCell>{c.masked ? tc('masked') : c.email}</TableCell>
                <TableCell>{c.masked ? tc('masked') : (c.phone ?? '—')}</TableCell>
                <TableCell>{c.masked ? tc('masked') : (c.fax ?? '—')}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
    </div>
  );
}
