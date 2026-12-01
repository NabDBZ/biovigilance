'use client';

/**
 * Doublons (lot M1-18, REQ-M1-016) : candidats avec score et règles déclenchées (aucune PII),
 * comparaison côte à côte des deux cas et décision. Une fusion exige deux personnes distinctes dont
 * un médecin évaluateur : la première approbation laisse le candidat « en attente de seconde
 * approbation ».
 */
import {
  Badge,
  Button,
  EmptyState,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { useId, useState, type FormEvent } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { m1Api, type DuplicateView } from '../_lib/api-client';
import { ErrorText, Field, PvPage, Status, inputClass, useApi, useM1T } from './common';

function Decision({ d, onDone }: { d: DuplicateView; onDone: () => void }) {
  const t = useM1T('m1.duplicates');
  const id = useId();
  const [decision, setDecision] = useState<'duplicate' | 'not_duplicate' | 'followup_of'>(
    'duplicate',
  );
  const [master, setMaster] = useState<string>(d.caseBId);
  const [rationale, setRationale] = useState('');
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await m1Api.decideDuplicate(d.id, {
        decision,
        rationale,
        ...(decision === 'not_duplicate' ? {} : { masterCaseId: master }),
      });
      onDone();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={(e) => void submit(e)} className="mt-3 max-w-xl rounded border p-3">
      <h2 className="mb-2 font-semibold">{t('decide')}</h2>
      <Field id={`${id}-d`} label={t('decision')}>
        <select
          id={`${id}-d`}
          className={inputClass}
          value={decision}
          onChange={(e) => setDecision(e.target.value as typeof decision)}
        >
          <option value="duplicate">{t('decisions.duplicate')}</option>
          <option value="followup_of">{t('decisions.followup_of')}</option>
          <option value="not_duplicate">{t('decisions.not_duplicate')}</option>
        </select>
      </Field>
      {decision !== 'not_duplicate' ? (
        <Field id={`${id}-m`} label={t('master')}>
          <select
            id={`${id}-m`}
            className={inputClass}
            value={master}
            onChange={(e) => setMaster(e.target.value)}
          >
            <option value={d.caseBId}>{t('existingCase')}</option>
            {d.caseAId ? <option value={d.caseAId}>{t('newCase')}</option> : null}
          </select>
        </Field>
      ) : null}
      <Field id={`${id}-r`} label={t('rationale')}>
        <textarea
          id={`${id}-r`}
          className={inputClass}
          rows={2}
          value={rationale}
          onChange={(e) => setRationale(e.target.value)}
          required
        />
      </Field>
      <Button type="submit" disabled={busy}>
        {t('submit')}
      </Button>
      {error ? <ErrorText error={error} /> : null}
    </form>
  );
}

/** Écran des doublons. */
export function DuplicatesScreen() {
  const t = useM1T('m1.duplicates');
  const list = useApi(() => m1Api.duplicates(), []);
  const [open, setOpen] = useState<string>();
  return (
    <PvPage title={t('title')} description={t('intro')}>
      <Status loading={list.loading && !list.data} error={list.error} />
      {list.data ? (
        list.data.items.length === 0 ? (
          <EmptyState headingLevel={2} illustration="done" title={t('empty')} />
        ) : (
          <Table>
            <TableCaption>{t('caption')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>{t('score')}</TableHead>
                <TableHead>{t('rules')}</TableHead>
                <TableHead>{t('state')}</TableHead>
                <TableHead>{t('compare')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.data.items.map((d) => (
                <TableRow key={d.id} data-testid="duplicate-row">
                  <TableCell>{d.score}</TableCell>
                  <TableCell>
                    {d.ruleHits.map((r) => t(`ruleNames.${r}`)).join(', ') || t('none')}
                  </TableCell>
                  <TableCell>
                    <Badge tone={d.decision === 'pending' ? 'warning' : 'neutral'}>
                      {t(`decisions.${d.decision}`)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-3">
                      {d.caseAId ? (
                        <Link
                          href={`/pv/cases/${d.caseAId}`}
                          className="font-semibold text-primary-strong underline"
                        >
                          {t('newCase')}
                        </Link>
                      ) : (
                        <span>{t('intake')}</span>
                      )}
                      <Link
                        href={`/pv/cases/${d.caseBId}`}
                        className="font-semibold text-primary-strong underline"
                      >
                        {t('existingCase')}
                      </Link>
                      {d.decision === 'pending' ? (
                        <Button
                          variant="secondary"
                          aria-expanded={open === d.id}
                          onClick={() => setOpen(open === d.id ? undefined : d.id)}
                        >
                          {t('decide')}
                        </Button>
                      ) : null}
                    </div>
                    {open === d.id ? (
                      <Decision
                        d={d}
                        onDone={() => {
                          setOpen(undefined);
                          list.reload();
                        }}
                      />
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )
      ) : null}
    </PvPage>
  );
}
