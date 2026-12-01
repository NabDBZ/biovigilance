'use client';

import { M5_DEAL_STAGES, type M5DealStage } from '@biovigil/contracts/m5';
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
import { Link } from '../../../../../i18n/navigation';
import { m5Api } from '../../_lib/api-client';
import {
  ErrorAlert,
  Loading,
  PageHeader,
  Pill,
  useApi,
  useFormatDate,
} from '../../_components/common';
import { M5Nav } from '../../_components/m5-nav';

const ORDER = M5_DEAL_STAGES.filter((s) => s !== 'abandoned');
/** Étapes qui exigent le document signé (entente ou LoA). */
const NEEDS_DOCUMENT: readonly M5DealStage[] = ['agreement_signed', 'loa_received'];

/** Étape suivante du pipeline (P3), ou `null` à la fin. */
export function nextStage(stage: M5DealStage): M5DealStage | null {
  const i = ORDER.indexOf(stage as (typeof ORDER)[number]);
  return i >= 0 && i < ORDER.length - 1 ? (ORDER[i + 1] as M5DealStage) : null;
}

/** Écran E5 « Pipeline des concédants » (kanban par étape). */
export function LicensorsBoard() {
  const t = useTranslations('m5.licensors');
  const tst = useTranslations('m5.dealStages');
  const tp = useTranslations('m5.dealProfiles');
  const fmt = useFormatDate();
  const deals = useApi(() => m5Api.deals(), []);
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('title')} intro={t('intro')} />
      <M5Nav current="licensors" />
      {deals.loading ? <Loading /> : null}
      {deals.error ? <ErrorAlert error={deals.error} /> : null}
      {deals.data ? (
        <section
          aria-label={t('boardLabel')}
          className="flex gap-3 overflow-x-auto"
          data-testid="board"
        >
          {M5_DEAL_STAGES.map((stage) => {
            const cards = (deals.data?.items ?? []).filter((d) => d.stage === stage);
            return (
              <section
                key={stage}
                aria-labelledby={`col-${stage}`}
                className="min-w-48 flex-1 rounded-md border border-border-strong p-2"
              >
                <h2 id={`col-${stage}`} className="mb-2 text-sm font-semibold">
                  {tst(stage)} ({cards.length})
                </h2>
                <ul className="flex flex-col gap-2">
                  {cards.map((d) => (
                    <li key={d.id} className="rounded-md bg-muted p-2 text-sm">
                      <Link href={`/licensors/${d.id}`} className="font-medium underline">
                        {d.candidateName}
                      </Link>
                      <p>{tp(d.profile)}</p>
                      <p>{t('priority', { value: d.priority })}</p>
                      {d.nextStep ? (
                        <p>
                          {t('nextStep')} : {d.nextStep} ({fmt(d.nextStepDueAt)})
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </section>
      ) : null}
    </div>
  );
}

/** Écran E6 « Fiche concédant » : diligence, contacts masqués, conditions financières. */
export function LicensorDetail({ id }: { id: string }) {
  const t = useTranslations('m5.licensors');
  const tc = useTranslations('m5.common2');
  const tst = useTranslations('m5.dealStages');
  const tp = useTranslations('m5.dealProfiles');
  const tds = useTranslations('m5.diligenceStatuses');
  const tdi = useTranslations('m5.diligenceItems');
  const fmt = useFormatDate();
  const uid = useId();
  const deal = useApi(() => m5Api.deal(id), [id]);
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState<string>();
  const [error, setError] = useState<unknown>();
  if (deal.loading) return <Loading />;
  if (deal.error || !deal.data) return <ErrorAlert error={deal.error} />;
  const d = deal.data;
  const next = nextStage(d.stage);
  const act = async (body: Record<string, unknown>) => {
    setError(undefined);
    try {
      await m5Api.patchDeal(id, body);
      setStatus(tc('saved'));
      deal.reload();
    } catch (e) {
      setError(e);
    }
  };
  const fin = d.financials;
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <Link href="/licensors" className="text-sm underline">
        {t('back')}
      </Link>
      <PageHeader title={d.candidateName} />
      <p>
        <Pill tone="info">{tst(d.stage)}</Pill>
      </p>
      <dl className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {(
          [
            [t('fields.profile'), tp(d.profile)],
            [t('fields.dins'), d.licensorDins.join(', ') || tc('none')],
            [t('fields.agreement'), fmt(d.agreementSignedAt)],
            [t('fields.loa'), fmt(d.loaReceivedAt)],
            [t('fields.abandonReason'), d.abandonReason ?? tc('none')],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="flex flex-col">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <Table>
        <TableCaption>{t('diligenceCaption')}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{t('item')}</TableHead>
            <TableHead scope="col">{t('fields.stage')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {d.diligence.map((i) => (
            <TableRow key={i.itemCode}>
              <TableHead scope="row">{tdi(i.itemCode as 'QA_AUDIT')}</TableHead>
              <TableCell>{tds(i.status)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Table data-testid="contacts">
        <TableCaption>{t('contactsCaption')}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{t('contactName')}</TableHead>
            <TableHead scope="col">{t('contactRole')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {d.contacts.map((c) => (
            <TableRow key={c.id}>
              <TableCell>{typeof c.fullName === 'string' ? c.fullName : tc('masked')}</TableCell>
              <TableCell>{c.roleTitle ?? tc('none')}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <section aria-labelledby={`${uid}-fin`} data-testid="financials">
        <h2 id={`${uid}-fin`} className="font-display text-xl font-semibold text-primary-strong">
          {t('financials')}
        </h2>
        {fin ? (
          <dl className="grid grid-cols-3 gap-2">
            <div>
              <dt className="text-xs text-muted-foreground">{t('supply')}</dt>
              <dd>{fin.offerSupplyPricePct ?? tc('none')}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{t('royalty')}</dt>
              <dd>{fin.offerRoyaltyPct ?? tc('none')}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{t('term')}</dt>
              <dd>{fin.offerTermYears ?? tc('none')}</dd>
            </div>
          </dl>
        ) : (
          <p>{t('financialsHidden')}</p>
        )}
      </section>
      {next && d.stage !== 'abandoned' ? (
        NEEDS_DOCUMENT.includes(next) ? (
          <p>{t('documentRequired')}</p>
        ) : (
          <div>
            <p>{t('advanceTo', { stage: tst(next) })}</p>
            <Button type="button" onClick={() => act({ stage: next })}>
              {t('advance')}
            </Button>
          </div>
        )
      ) : null}
      {d.stage !== 'abandoned' && d.stage !== 'loa_received' ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void act({ stage: 'abandoned', abandonReason: reason });
          }}
        >
          <fieldset className="flex flex-col gap-2">
            <legend className="font-medium">{t('abandonLegend')}</legend>
            <label htmlFor={`${uid}-reason`}>{tc('reason')}</label>
            <input
              id={`${uid}-reason`}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="min-h-11 rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-foreground hover:border-primary focus-visible:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            />
          </fieldset>
          <Button type="submit" variant="secondary">
            {t('abandon')}
          </Button>
        </form>
      ) : null}
      {status ? <p role="status">{status}</p> : null}
      {error ? <ErrorAlert error={error} /> : null}
    </div>
  );
}
