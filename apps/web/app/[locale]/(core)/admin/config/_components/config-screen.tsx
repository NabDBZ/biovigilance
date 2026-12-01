'use client';

import {
  Badge,
  Button,
  PageHeader,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';
import { useSession } from '../../../_shell/session';
import {
  ErrorAlert,
  Loading,
  SuccessNotice,
  useApi,
  useDateTime,
} from '../../../documents/_components/common';
import { fieldClass, labelClass } from '../../../documents/_components/form';
import { configApi, formatValue, parseValue, type ConfigChange } from '../../_lib/config-api';

function useFlagDescription() {
  const t = useTranslations();
  return (key: string) => (t.has(key as never) ? t(key as never) : key);
}

/** Formulaire de proposition (paramètre ou flag) ; aucune valeur n'est appliquée sans approbation. */
function ProposeForm({
  settingKeys,
  flagKeys,
  onDone,
}: {
  settingKeys: readonly string[];
  flagKeys: readonly string[];
  onDone: () => void;
}) {
  const t = useTranslations('core.admin.config');
  const id = useId();
  const [kind, setKind] = useState<'setting' | 'flag'>(settingKeys.length ? 'setting' : 'flag');
  const keys = kind === 'setting' ? settingKeys : flagKeys;
  const [key, setKey] = useState(keys[0] ?? '');
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(undefined);
    try {
      await configApi.propose({ target: { kind, key }, proposed: parseValue(value), reason });
      setNotice(t('proposed'));
      setValue('');
      setReason('');
      onDone();
    } catch (e) {
      setError(e);
    }
  };

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="rounded-lg border border-border bg-surface p-5 shadow-card sm:p-6"
    >
      <h2 id={`${id}-title`} className="font-display text-xl font-semibold text-primary-strong">
        {t('proposeTitle')}
      </h2>
      <p className="text-sm text-muted-foreground">{t('proposeIntro')}</p>
      <form onSubmit={(e) => void submit(e)} className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-kind`} className={labelClass}>
            {t('kind')}
          </label>
          <select
            id={`${id}-kind`}
            className={fieldClass}
            value={kind}
            onChange={(e) => {
              const k = e.target.value as 'setting' | 'flag';
              setKind(k);
              setKey((k === 'setting' ? settingKeys : flagKeys)[0] ?? '');
            }}
          >
            {settingKeys.length ? <option value="setting">{t('kinds.setting')}</option> : null}
            {flagKeys.length ? <option value="flag">{t('kinds.flag')}</option> : null}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-key`} className={labelClass}>
            {t('key')}
          </label>
          <select
            id={`${id}-key`}
            className={fieldClass}
            value={key}
            onChange={(e) => setKey(e.target.value)}
          >
            {keys.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-value`} className={labelClass}>
            {t('value')}
          </label>
          <input
            id={`${id}-value`}
            required
            className={fieldClass}
            aria-describedby={`${id}-value-hint`}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <p id={`${id}-value-hint`} className="text-sm text-muted-foreground">
            {t('valueHint')}
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-reason`} className={labelClass}>
            {t('reason')}
          </label>
          <input
            id={`${id}-reason`}
            required
            minLength={3}
            className={fieldClass}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
        <div className="sm:col-span-2">
          <Button type="submit" disabled={!key}>
            {t('submit')}
          </Button>
        </div>
      </form>
      <p role="status" className="mt-2 text-sm text-success empty:hidden">
        {notice}
      </p>
      {error ? <ErrorAlert error={error} /> : null}
    </section>
  );
}

function Changes({
  changes,
  canApprove,
  meId,
  onChanged,
}: {
  changes: readonly ConfigChange[];
  canApprove: boolean;
  meId: string | undefined;
  onChanged: () => void;
}) {
  const t = useTranslations('core.admin.config');
  const format = useDateTime();
  const id = useId();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState('');

  const act = async (change: ConfigChange, action: 'approve' | 'reject') => {
    setError(undefined);
    try {
      await (action === 'approve'
        ? configApi.approve(change.id, reason)
        : configApi.reject(change.id, reason));
      setNotice(t(action === 'approve' ? 'approved' : 'rejected', { key: change.target.key }));
      setReason('');
      onChanged();
    } catch (e) {
      setError(e);
    }
  };

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-3">
      <h2 id={`${id}-title`} className="font-display text-xl font-semibold text-primary-strong">
        {t('changesTitle')}
      </h2>
      {canApprove ? (
        <div className="flex max-w-xl flex-col gap-1">
          <label htmlFor={`${id}-reason`} className={labelClass}>
            {t('decisionReason')}
          </label>
          <input
            id={`${id}-reason`}
            className={fieldClass}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      ) : null}
      <SuccessNotice>{notice}</SuccessNotice>
      {error ? <ErrorAlert error={error} /> : null}
      {changes.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('noChanges')}</p>
      ) : (
        <Table>
          <TableCaption>{t('changesCaption', { count: changes.length })}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('createdAt')}</TableHead>
              <TableHead scope="col">{t('key')}</TableHead>
              <TableHead scope="col">{t('current')}</TableHead>
              <TableHead scope="col">{t('value')}</TableHead>
              <TableHead scope="col">{t('reason')}</TableHead>
              <TableHead scope="col">{t('status')}</TableHead>
              <TableHead scope="col">{t('actions')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {changes.map((c) => {
              const own = c.proposedBy === meId;
              return (
                <TableRow key={c.id} data-testid="config-change-row" data-key={c.target.key}>
                  <TableCell>{format(c.createdAt)}</TableCell>
                  <TableCell>
                    <code>{c.target.key}</code>
                    <span className="block text-xs text-muted-foreground">
                      {t(`kinds.${c.target.kind}`)}
                    </span>
                  </TableCell>
                  <TableCell>
                    <code>{c.current === undefined ? '—' : formatValue(c.current)}</code>
                  </TableCell>
                  <TableCell>
                    <code>{formatValue(c.proposed)}</code>
                  </TableCell>
                  <TableCell>{c.reason}</TableCell>
                  <TableCell>
                    <Badge
                      tone={
                        c.status === 'proposed'
                          ? 'warning'
                          : c.status === 'rejected'
                            ? 'danger'
                            : c.status === 'applied' || c.status === 'approved'
                              ? 'success'
                              : 'neutral'
                      }
                      icon
                    >
                      {t(`statuses.${c.status}`)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {c.status === 'proposed' && canApprove ? (
                      own ? (
                        <span className="text-sm text-muted-foreground">{t('ownRequest')}</span>
                      ) : (
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            disabled={reason.trim().length < 3}
                            aria-label={t('approveLabel', { key: c.target.key })}
                            onClick={() => void act(c, 'approve')}
                          >
                            {t('approve')}
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={reason.trim().length < 3}
                            aria-label={t('rejectLabel', { key: c.target.key })}
                            onClick={() => void act(c, 'reject')}
                          >
                            {t('reject')}
                          </Button>
                        </div>
                      )
                    ) : null}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </section>
  );
}

/** Écran E16 « Paramètres et flags » (REQ-M0-005 : proposer, approuver par une seconde personne). */
export function ConfigScreen() {
  const t = useTranslations('core.admin.config');
  const tm = useTranslations('core.work.modules');
  const describe = useFlagDescription();
  const { state } = useSession();
  const perms = state.status === 'ready' ? state.permissions : new Set<string>();
  const meId = state.status === 'ready' ? state.me.id : undefined;
  const canProposeSettings = perms.has('core.settings.propose');
  const canProposeFlags = perms.has('core.flags.propose');
  const canApprove = perms.has('core.settings.approve') || perms.has('core.flags.approve');
  const ready = state.status === 'ready';

  const flags = useApi(() => configApi.flags(), []);
  const settings = useApi(
    () => (canProposeSettings ? configApi.settings() : Promise.resolve(undefined)),
    [canProposeSettings],
  );
  const changes = useApi(
    () =>
      ready && (canProposeSettings || canProposeFlags || canApprove)
        ? configApi.changes()
        : Promise.resolve(undefined),
    [ready, canProposeSettings, canProposeFlags, canApprove],
  );
  const reload = () => {
    changes.reload();
    flags.reload();
    settings.reload();
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <PageHeader title={t('title')} description={t('intro')} />

      {settings.data ? (
        <section aria-labelledby="settings-title" className="flex flex-col gap-2">
          <h2
            id="settings-title"
            className="font-display text-xl font-semibold text-primary-strong"
          >
            {t('settingsTitle')}
          </h2>
          <Table>
            <TableCaption className="sr-only">{t('settingsTitle')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t('key')}</TableHead>
                <TableHead scope="col">{t('value')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {Object.entries(settings.data).map(([k, v]) => (
                <TableRow key={k} data-testid="setting-row" data-key={k}>
                  <TableCell>
                    <code>{k}</code>
                  </TableCell>
                  <TableCell>
                    <code>{formatValue(v)}</code>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      ) : null}
      {settings.error ? <ErrorAlert error={settings.error} /> : null}

      <section aria-labelledby="flags-title" className="flex flex-col gap-2">
        <h2 id="flags-title" className="font-display text-xl font-semibold text-primary-strong">
          {t('flagsTitle')}
        </h2>
        <p className="text-sm text-muted-foreground">{t('flagsIntro')}</p>
        {flags.loading && !flags.data ? <Loading /> : null}
        {flags.error ? <ErrorAlert error={flags.error} /> : null}
        {flags.data ? (
          <Table>
            <TableCaption>{t('flagsCaption', { count: flags.data.length })}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t('key')}</TableHead>
                <TableHead scope="col">{t('module')}</TableHead>
                <TableHead scope="col">{t('effective')}</TableHead>
                <TableHead scope="col">{t('prudentDefault')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {flags.data.map((f) => (
                <TableRow key={f.key} data-testid="flag-row" data-key={f.key}>
                  <TableCell>
                    <code>{f.key}</code>
                    <span className="block text-xs text-muted-foreground">
                      {describe(f.descriptionKey)}
                    </span>
                  </TableCell>
                  <TableCell>{tm(f.ownerModule)}</TableCell>
                  <TableCell>
                    <Badge tone={f.enabled ? 'success' : 'neutral'} icon>
                      {f.enabled ? t('on') : t('off')}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <code>{formatValue(f.prudentDefault)}</code>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </section>

      {(canProposeSettings || canProposeFlags) &&
      flags.data &&
      (!canProposeSettings || settings.data) ? (
        <ProposeForm
          settingKeys={canProposeSettings ? Object.keys(settings.data ?? {}) : []}
          flagKeys={canProposeFlags ? (flags.data ?? []).map((f) => f.key) : []}
          onDone={reload}
        />
      ) : null}

      {changes.error ? <ErrorAlert error={changes.error} /> : null}
      {changes.data ? (
        <Changes
          changes={changes.data.items}
          canApprove={canApprove}
          meId={meId}
          onChanged={reload}
        />
      ) : null}
    </div>
  );
}
