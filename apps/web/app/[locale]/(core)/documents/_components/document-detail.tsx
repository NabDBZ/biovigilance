'use client';

import type { AuditAction, SignatureMeaning } from '@biovigil/contracts';
import {
  Badge,
  Button,
  buttonClasses,
  Callout,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DescriptionList,
  EmptyState,
  ICON_PROPS,
  PageHeader,
  StepIndicator,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import {
  ArrowLeft,
  Download,
  FileArchive,
  FileClock,
  History,
  Info,
  Link2,
  ListOrdered,
  Lock,
  PencilLine,
  Eye,
  Signature,
  Layers,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Link } from '../../../../../i18n/navigation';
import {
  documentsApi,
  type AuditEventView,
  type DocumentView,
  type ProductView,
  type VersionView,
} from '../_lib/api-client';
import {
  canSignStep,
  isEditable,
  isLocked,
  nextPendingStep,
  progressOf,
  shortHash,
} from '../_lib/progress';
import {
  DeadlineCountdown,
  ErrorAlert,
  Loading,
  useApi,
  useDateTime,
  VersionStatusBadge,
} from './common';
import { languageLabel } from './library';

/** Écran E6 « Fiche document » : progression, métadonnées, versions, signatures, rendus, audit. */
export function DocumentDetail({ documentId }: { documentId: string }) {
  const t = useTranslations('core.documents');
  const doc = useApi(() => documentsApi.getDocument(documentId), [documentId]);
  const me = useApi(() => documentsApi.me(), []);
  const deadlines = useApi(() => documentsApi.listOpenDeadlines(), [documentId]);
  const products = useApi(() => documentsApi.listProducts(), []);

  if (doc.error) {
    return (
      <div className="mx-auto flex max-w-6xl flex-col gap-4">
        <ErrorAlert error={doc.error} />
        <Link href="/documents">{t('common.backToLibrary')}</Link>
      </div>
    );
  }
  if (!doc.data) return <Loading />;
  const d = doc.data;
  const version = d.currentVersion;
  const progress = progressOf(version, deadlines.data?.items ?? []);
  const signable = progress.next.kind === 'sign' && canSignStep(me.data, progress.step);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6" data-document-id={d.id}>
      <Link href="/documents" className={buttonClasses('ghost', 'sm', '-ml-3 self-start')}>
        <ArrowLeft {...ICON_PROPS} />
        {t('common.backToLibrary')}
      </Link>
      <PageHeader
        eyebrow={t(`common.types.${d.type}`)}
        title={t('detail.title', { number: d.number, title: d.title })}
        description={
          <span className="flex flex-wrap items-center gap-3 text-base">
            <VersionStatusBadge status={version.status} />
            <span>{t('edit.metadata', { number: d.number, version: version.version })}</span>
          </span>
        }
        actions={
          <>
            <Link
              href={`/documents/${d.id}/edit`}
              className={buttonClasses(
                signable || !isEditable(version) ? 'secondary' : 'primary',
                'lg',
              )}
            >
              {isEditable(version) ? <PencilLine {...ICON_PROPS} /> : <Eye {...ICON_PROPS} />}
              {isEditable(version) ? t('detail.actions.edit') : t('detail.actions.view')}
            </Link>
            {signable && progress.next.kind === 'sign' ? (
              <Link
                href={`/documents/${d.id}/sign?version=${version.id}`}
                className={buttonClasses('primary', 'lg')}
              >
                <Signature {...ICON_PROPS} />
                {t('detail.actions.sign', {
                  meaning: t(`common.meanings.${progress.next.meaning}`),
                })}
              </Link>
            ) : null}
          </>
        }
      />

      {isLocked(version) ? <LockedNotice version={version} /> : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ProgressCard doc={d} progress={progress} />
        <MetadataCard doc={d} />
      </div>
      <VersionsCard doc={d} />
      <PlanCard version={version} />
      <SignaturesCard version={version} />
      <RenditionsCard version={d.effectiveVersion ?? version} current={version} />
      <LinksCard doc={d} products={products.data?.items ?? []} />
      <AuditCard doc={d} />
    </div>
  );
}

/** Bandeau d'une version signée et verrouillée (REQ-M0-027). */
export function LockedNotice({ version }: { version: VersionView }) {
  const t = useTranslations('core.documents.detail');
  const format = useDateTime();
  return (
    <Callout tone="success" data-testid="locked-notice" icon={<Lock {...ICON_PROPS} />}>
      {t('locked', { version: version.version, date: format(version.lockedAt) })}
    </Callout>
  );
}

function Dl({
  rows,
  columns = 1,
}: {
  rows: { label: string; value: ReactNode; testId?: string }[];
  columns?: 1 | 2;
}) {
  return (
    <DescriptionList
      columns={columns}
      items={rows.map((r) => ({
        term: r.label,
        description: r.value,
        ...(r.testId ? { testId: r.testId } : {}),
      }))}
    />
  );
}

/** Avancement de la version : rédaction, étapes du plan de signature, verrouillage. */
function VersionSteps({ version }: { version: VersionView }) {
  const t = useTranslations('core.documents');
  const plan = [...version.steps].sort((a, b) => a.order - b.order);
  const steps = [
    { id: 'draft', label: t('detail.progress.steps.draft') },
    ...plan.map((s) => ({ id: `step-${s.order}`, label: t(`common.meanings.${s.meaning}`) })),
    { id: 'locked', label: t('detail.progress.steps.locked') },
  ];
  const pending = nextPendingStep(version);
  const current = isLocked(version)
    ? steps.length
    : version.status === 'draft'
      ? 0
      : pending
        ? 1 + plan.indexOf(pending)
        : steps.length - 1;
  return (
    <StepIndicator
      label={t('detail.progress.stepsLabel')}
      steps={steps}
      current={current}
      srCompleted={t('detail.progress.srCompleted')}
      srCurrent={t('detail.progress.srCurrent')}
      className="mb-5 border-b border-border pb-5"
    />
  );
}

function ProgressCard({
  doc,
  progress,
}: {
  doc: DocumentView;
  progress: ReturnType<typeof progressOf>;
}) {
  const t = useTranslations('core.documents');
  const tRoles = useTranslations('core.roles');
  const format = useDateTime();
  const r = progress.responsible;
  const responsible =
    r.kind === 'role'
      ? roleLabel(tRoles, r.role)
      : r.kind === 'user'
        ? t('detail.progress.responsibleUser')
        : r.kind === 'authors'
          ? t('detail.progress.responsibleAuthors')
          : r.kind === 'system'
            ? t('detail.progress.responsibleSystem')
            : t('common.none');
  const next =
    progress.next.kind === 'sign'
      ? t('detail.progress.next.sign', { meaning: t(`common.meanings.${progress.next.meaning}`) })
      : t(`detail.progress.next.${progress.next.kind}`);
  return (
    <Card aria-labelledby={`progress-${doc.id}`} data-testid="progress-card">
      <CardHeader icon={<FileClock {...ICON_PROPS} />}>
        <CardTitle id={`progress-${doc.id}`}>{t('detail.progress.title')}</CardTitle>
      </CardHeader>
      <CardContent>
        <VersionSteps version={doc.currentVersion} />
        <Dl
          rows={[
            {
              label: t('detail.progress.status'),
              value: <VersionStatusBadge status={progress.status} />,
            },
            {
              label: t('detail.progress.deadline'),
              testId: 'progress-deadline',
              value: progress.deadline ? (
                <span className="flex flex-wrap items-center gap-2">
                  <DeadlineCountdown dueAt={progress.deadline.dueAt} />
                  <span className="text-sm text-muted-foreground">
                    {format(progress.deadline.dueAt)}
                  </span>
                </span>
              ) : (
                t('detail.progress.noDeadline')
              ),
            },
            {
              label: t('detail.progress.responsible'),
              value: responsible,
              testId: 'progress-responsible',
            },
            { label: t('detail.progress.nextAction'), value: next, testId: 'progress-next' },
          ]}
        />
      </CardContent>
    </Card>
  );
}

type RolesT = ReturnType<typeof useTranslations<'core.roles'>>;

function roleLabel(tRoles: RolesT, role: string): string {
  return tRoles.has(role as never) ? tRoles(role as never) : role;
}

function MetadataCard({ doc }: { doc: DocumentView }) {
  const t = useTranslations('core.documents');
  const format = useDateTime();
  return (
    <Card aria-labelledby={`metadata-${doc.id}`}>
      <CardHeader icon={<Info {...ICON_PROPS} />}>
        <CardTitle id={`metadata-${doc.id}`}>{t('detail.metadata.title')}</CardTitle>
      </CardHeader>
      <CardContent>
        <Dl
          rows={[
            { label: t('detail.metadata.number'), value: doc.number },
            { label: t('detail.metadata.type'), value: t(`common.types.${doc.type}`) },
            { label: t('detail.metadata.language'), value: languageLabel(t, doc.language) },
            {
              label: t('detail.metadata.confidentiality'),
              value: t(`common.confidentialities.${doc.confidentiality}`),
            },
            { label: t('detail.metadata.classification'), value: doc.classificationCode },
            { label: t('detail.metadata.retention'), value: doc.retentionClass },
            {
              label: t('detail.metadata.retentionUntil'),
              value: format(doc.retentionUntil),
            },
            {
              label: t('detail.metadata.legalHold'),
              value: doc.legalHold ? t('detail.metadata.yes') : t('detail.metadata.no'),
            },
          ]}
          columns={2}
        />
      </CardContent>
    </Card>
  );
}

function VersionsCard({ doc }: { doc: DocumentView }) {
  const t = useTranslations('core.documents');
  const format = useDateTime();
  const rows: { v: VersionView; role: string }[] = [];
  const effective = doc.effectiveVersion;
  if (effective && effective.id === doc.currentVersion.id) {
    rows.push({ v: effective, role: t('detail.versions.currentAndEffective') });
  } else {
    rows.push({ v: doc.currentVersion, role: t('detail.versions.current') });
    if (effective) rows.push({ v: effective, role: t('detail.versions.effective') });
  }
  return (
    <Card aria-labelledby={`versions-${doc.id}`}>
      <CardHeader icon={<Layers {...ICON_PROPS} />}>
        <CardTitle id={`versions-${doc.id}`}>{t('detail.versions.title')}</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableCaption>{t('detail.versions.caption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>{t('detail.versions.version')}</TableHead>
              <TableHead>{t('detail.versions.role')}</TableHead>
              <TableHead>{t('detail.versions.status')}</TableHead>
              <TableHead>{t('detail.versions.hash')}</TableHead>
              <TableHead>{t('detail.versions.lockedAt')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(({ v, role }) => (
              <TableRow key={v.id} data-version={v.version}>
                <TableCell>{v.version}</TableCell>
                <TableCell>{role}</TableCell>
                <TableCell>
                  <VersionStatusBadge status={v.status} />
                </TableCell>
                <TableCell className="font-mono" title={v.hashSha256}>
                  {v.hashSha256 ? shortHash(v.hashSha256) : t('common.none')}
                </TableCell>
                <TableCell>{format(v.lockedAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function PlanCard({ version }: { version: VersionView }) {
  const t = useTranslations('core.documents');
  const tRoles = useTranslations('core.roles');
  const steps = [...version.steps].sort((a, b) => a.order - b.order);
  return (
    <Card aria-labelledby={`plan-${version.id}`}>
      <CardHeader icon={<ListOrdered {...ICON_PROPS} />}>
        <CardTitle id={`plan-${version.id}`}>{t('detail.plan.title')}</CardTitle>
      </CardHeader>
      <CardContent>
        {steps.length === 0 ? (
          <EmptyState size="compact" headingLevel={3} title={t('detail.plan.empty')} />
        ) : (
          <PlanTable version={version} steps={steps} tRoles={tRoles} />
        )}
      </CardContent>
    </Card>
  );
}

/** Tableau du plan de signature d'une version (fiche et dialogue de soumission). */
export function PlanTable({
  version,
  steps,
  tRoles,
}: {
  version: VersionView;
  steps: VersionView['steps'];
  tRoles: RolesT;
}) {
  const t = useTranslations('core.documents');
  return (
    <Table data-testid="signature-plan">
      <TableCaption>{t('detail.plan.caption', { version: version.version })}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{t('detail.plan.order')}</TableHead>
          <TableHead>{t('detail.plan.meaning')}</TableHead>
          <TableHead>{t('detail.plan.assignee')}</TableHead>
          <TableHead>{t('detail.plan.status')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {steps.map((s) => (
          <TableRow key={s.order} data-step-meaning={s.meaning} data-step-status={s.status}>
            <TableCell>{s.order}</TableCell>
            <TableCell>{t(`common.meanings.${s.meaning}`)}</TableCell>
            <TableCell>{s.assignee ? roleLabel(tRoles, s.assignee) : t('common.none')}</TableCell>
            <TableCell>
              {s.status === 'signed' || s.status === 'pending' ? (
                <Badge tone={s.status === 'signed' ? 'success' : 'warning'} icon>
                  {t(`common.stepStatus.${s.status}`)}
                </Badge>
              ) : (
                s.status
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function SignaturesCard({ version }: { version: VersionView }) {
  const t = useTranslations('core.documents');
  const format = useDateTime();
  return (
    <Card aria-labelledby={`signatures-${version.id}`}>
      <CardHeader icon={<Signature {...ICON_PROPS} />}>
        <CardTitle id={`signatures-${version.id}`}>{t('detail.signatures.title')}</CardTitle>
      </CardHeader>
      <CardContent>
        {version.signatures.length === 0 ? (
          <EmptyState size="compact" headingLevel={3} title={t('detail.signatures.empty')} />
        ) : (
          <Table data-testid="signatures">
            <TableCaption>
              {t('detail.signatures.caption', { version: version.version })}
            </TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>{t('detail.signatures.signer')}</TableHead>
                <TableHead>{t('detail.signatures.meaning')}</TableHead>
                <TableHead>{t('detail.signatures.signedAt')}</TableHead>
                <TableHead>{t('detail.signatures.hash')}</TableHead>
                <TableHead>{t('detail.signatures.state')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {version.signatures.map((s) => (
                <TableRow key={s.id} data-signature-meaning={s.meaning}>
                  <TableCell className="font-semibold">{s.signerPrintedName}</TableCell>
                  <TableCell>{t(`common.meanings.${s.meaning as SignatureMeaning}`)}</TableCell>
                  <TableCell>{format(s.signedAt)}</TableCell>
                  <TableCell className="font-mono" title={s.signedHash}>
                    {shortHash(s.signedHash)}
                  </TableCell>
                  <TableCell>
                    {s.invalidatedAt ? (
                      <Badge tone="danger" icon>
                        {t('detail.signatures.invalidated', { date: format(s.invalidatedAt) })}
                      </Badge>
                    ) : (
                      <Badge tone="success" icon>
                        {t('detail.signatures.valid')}
                      </Badge>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

async function download(fileId: string) {
  const { url } = await documentsApi.fileDownloadUrl(fileId);
  window.location.assign(url);
}

function RenditionsCard({ version, current }: { version: VersionView; current: VersionView }) {
  const t = useTranslations('core.documents.detail.renditions');
  const [busy, setBusy] = useState<'docx' | 'pdfa'>();
  const [error, setError] = useState<unknown>();
  const pdfa = version.renditions.find((r) => r.format === 'pdfa');
  const run = async (format: 'docx' | 'pdfa', fn: () => Promise<void>) => {
    setBusy(format);
    setError(undefined);
    try {
      await fn();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(undefined);
    }
  };
  return (
    <Card aria-labelledby={`renditions-${version.id}`}>
      <CardHeader icon={<FileArchive {...ICON_PROPS} />}>
        <CardTitle id={`renditions-${version.id}`}>{t('title')}</CardTitle>
        <CardDescription>{t('intro')}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {error ? <ErrorAlert error={error} /> : null}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={busy !== undefined}
            onClick={() =>
              void run('docx', async () => {
                const file = await documentsApi.exportVersion(current.id, 'docx');
                await download(file.fileId);
              })
            }
          >
            <Download {...ICON_PROPS} />
            {busy === 'docx' ? t('preparing') : t('docx')}
          </Button>
          {pdfa ? (
            <Button
              disabled={busy !== undefined}
              onClick={() => void run('pdfa', () => download(pdfa.fileId))}
            >
              <Download {...ICON_PROPS} />
              {busy === 'pdfa' ? t('preparing') : t('pdfa')}
            </Button>
          ) : null}
        </div>
        {pdfa ? (
          <p className="font-mono text-sm" data-testid="pdfa-rendition">
            {t('fileHash', {
              format: 'PDF/A',
              conformance: pdfa.conformance ?? pdfa.format,
              hash: shortHash(pdfa.sha256),
            })}
          </p>
        ) : (
          <p className="text-muted-foreground">{t('pdfaPending')}</p>
        )}
      </CardContent>
    </Card>
  );
}

function LinksCard({ doc, products }: { doc: DocumentView; products: readonly ProductView[] }) {
  const t = useTranslations('core.documents');
  const label = (entity: DocumentView['links'][number]['entity']) => {
    if (entity.module === 'm0' && entity.type === 'product') {
      const p = products.find((x) => x.id === entity.id);
      if (p) return t('detail.links.product', { name: p.brandName });
    }
    if (entity.module === 'm0' && entity.type === 'presentation') {
      const p = products.flatMap((x) => x.presentations).find((x) => x.id === entity.id);
      if (p?.din) return t('detail.links.presentation', { din: p.din, strength: p.strength });
    }
    return t('detail.links.other', { module: entity.module, type: entity.type });
  };
  const roleText = (role: string) =>
    role === 'subject' || role === 'evidence' || role === 'reference'
      ? t(`detail.links.roles.${role}`)
      : role;
  return (
    <Card aria-labelledby={`links-${doc.id}`}>
      <CardHeader icon={<Link2 {...ICON_PROPS} />}>
        <CardTitle id={`links-${doc.id}`}>{t('detail.links.title')}</CardTitle>
      </CardHeader>
      <CardContent>
        {doc.links.length === 0 ? (
          <EmptyState size="compact" headingLevel={3} title={t('detail.links.empty')} />
        ) : (
          <Table>
            <TableCaption>{t('detail.links.caption')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>{t('detail.links.entity')}</TableHead>
                <TableHead>{t('detail.links.role')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {doc.links.map((l) => (
                <TableRow key={`${l.entity.type}:${l.entity.id}`}>
                  <TableCell>{label(l.entity)}</TableCell>
                  <TableCell>{roleText(l.role)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function AuditCard({ doc }: { doc: DocumentView }) {
  const t = useTranslations('core.documents.detail.audit');
  const format = useDateTime();
  const versions = [doc.currentVersion, ...(doc.effectiveVersion ? [doc.effectiveVersion] : [])];
  const versionIds = [...new Set(versions.map((v) => v.id))];
  const signatureIds = [...new Set(versions.flatMap((v) => v.signatures.map((s) => s.id)))];
  const history = useApi(async () => {
    // Historique du document, de ses versions et des signatures apposées (REQ-M0-021).
    const entities = [
      { type: 'document', id: doc.id },
      ...versionIds.map((id) => ({ type: 'document_version', id })),
      ...signatureIds.map((id) => ({ type: 'signature', id })),
    ];
    const lists = await Promise.all(
      entities.map((e) => documentsApi.entityAuditHistory({ module: 'm0', ...e })),
    );
    const byId = new Map<string, AuditEventView>();
    for (const e of lists.flat()) byId.set(e.id, e);
    return [...byId.values()].sort((a, b) => Number(BigInt(a.seq) - BigInt(b.seq)));
  }, [doc.id, versionIds.join(), signatureIds.join(), doc.currentVersion.status]);
  return (
    <Card aria-labelledby={`audit-${doc.id}`}>
      <CardHeader icon={<History {...ICON_PROPS} />}>
        <CardTitle id={`audit-${doc.id}`}>{t('title')}</CardTitle>
      </CardHeader>
      <CardContent>
        {history.error ? <ErrorAlert error={history.error} /> : null}
        {history.loading && !history.data ? <Loading /> : null}
        {history.data && history.data.length === 0 ? (
          <EmptyState size="compact" headingLevel={3} title={t('empty')} />
        ) : null}
        {history.data && history.data.length > 0 ? (
          <Table data-testid="audit-history">
            <TableCaption>{t('caption')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>{t('at')}</TableHead>
                <TableHead>{t('actor')}</TableHead>
                <TableHead>{t('action')}</TableHead>
                <TableHead>{t('detail')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {history.data.map((e) => (
                <TableRow key={e.id} data-audit-action={e.action}>
                  <TableCell className="whitespace-nowrap">{format(e.at)}</TableCell>
                  <TableCell>{e.actor.displayName}</TableCell>
                  <TableCell>{t(`actions.${e.action as AuditAction}`)}</TableCell>
                  <TableCell>{e.reason ?? t('changes', { count: e.changes.length })}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </CardContent>
    </Card>
  );
}
