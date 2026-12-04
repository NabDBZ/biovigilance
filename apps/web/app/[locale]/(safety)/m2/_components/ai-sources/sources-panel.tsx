'use client';

/**
 * Panneau Sources (IA-01 §6, lot L6) : liste des sources citées dans le brouillon, regroupées
 * (Littérature, Monographie, Santé Canada, Données internes), avec le nombre de citations par
 * source et par groupe. Chaque citation est un bouton qui ouvre la visionneuse.
 */
import type { EditorContentJson } from '@biovigil/documents/editor';
import { listCitations, type CitationAttrs } from '@biovigil/documents/editor';
import { Badge, EmptyState, ICON_PROPS } from '@biovigil/ui';
import { BookOpen, Database, FileText, Landmark, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useState } from 'react';
import { loadPassageDetail, type PassageLoader } from './api';
import { excerpt, groupCitations, shortHash, type CitedSource, type SourceGroupKey } from './model';

/** Propriétés du panneau Sources. */
export interface AiSourcesPanelProps {
  /** Contenu TipTap du rapport (les marques `citation` y sont lues). */
  document: EditorContentJson;
  /** Rapport M2 affiché (identifiants des éléments et attribut `data-report-id`). */
  reportId: string;
  /** Ouvre la visionneuse sur une citation (par ex. `onOpen` de {@link useCitationOpener}). */
  onOpenCitation: (citation: CitationAttrs) => void;
  /** Lecture du détail d'un passage (titres des sources ; défaut : API de M2, avec cache). */
  loadPassage?: PassageLoader;
  /** Niveau du titre du panneau (défaut 2). */
  headingLevel?: 2 | 3;
  className?: string;
}

const GROUP_ICONS: Record<SourceGroupKey, LucideIcon> = {
  literature: BookOpen,
  monograph: FileText,
  health_canada: Landmark,
  internal: Database,
};

type TitleState = { status: 'loading' } | { status: 'ready'; title: string } | { status: 'error' };

/** Titres des sources, lus par le premier passage cité de chacune (requêtes en cache). */
function useSourceTitles(sources: readonly CitedSource[], loadPassage: PassageLoader) {
  const [titles, setTitles] = useState<ReadonlyMap<string, TitleState>>(new Map());
  const wanted = sources
    .filter((s) => s.firstPassageId !== null)
    .map((s) => `${s.key}=${s.firstPassageId}`)
    .join('|');
  useEffect(() => {
    let cancelled = false;
    const pairs = wanted ? wanted.split('|').map((p) => p.split('=') as [string, string]) : [];
    for (const [key, passageId] of pairs) {
      loadPassage(passageId).then(
        (d) =>
          !cancelled &&
          setTitles((m) => new Map(m).set(key, { status: 'ready', title: d.document.title })),
        () => !cancelled && setTitles((m) => new Map(m).set(key, { status: 'error' })),
      );
    }
    return () => {
      cancelled = true;
    };
  }, [wanted, loadPassage]);
  return titles;
}

/** Panneau Sources. */
export function AiSourcesPanel({
  document,
  reportId,
  onOpenCitation,
  loadPassage = loadPassageDetail,
  headingLevel = 2,
  className,
}: AiSourcesPanelProps) {
  const t = useTranslations('m2.ai_draft.sources.panel');
  const baseId = useId();
  const groups = useMemo(() => groupCitations(listCitations(document)), [document]);
  const allSources = useMemo(() => groups.flatMap((g) => g.sources), [groups]);
  const titles = useSourceTitles(allSources, loadPassage);
  const total = groups.reduce((n, g) => n + g.count, 0);
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const GroupHeading = headingLevel === 2 ? 'h3' : 'h4';
  const titleId = `${baseId}-title`;

  const sourceTitle = (source: CitedSource): string => {
    if (source.sourceType === 'snapshot_aggregate') {
      return t('snapshot_title', { hash: shortHash(source.snapshotSha256 ?? '') });
    }
    const state = titles.get(source.key);
    if (state?.status === 'ready') return state.title;
    if (state?.status === 'error') return t('source_unavailable');
    return t('source_loading');
  };

  return (
    <aside
      aria-labelledby={titleId}
      data-report-id={reportId}
      data-testid="ai-sources-panel"
      className={[
        'flex flex-col gap-4 rounded-lg border border-border bg-surface p-4 shadow-card',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <Heading
            id={titleId}
            className="font-display text-xl font-semibold tracking-tight text-primary-strong"
          >
            {t('title')}
          </Heading>
          <span className="text-sm text-muted-foreground">{t('total', { count: total })}</span>
        </div>
        <p className="text-sm text-muted-foreground">{t('description')}</p>
      </div>

      {groups.length === 0 ? (
        <EmptyState
          size="compact"
          illustration="search"
          headingLevel={headingLevel === 2 ? 3 : 4}
          title={t('empty_title')}
          description={t('empty_description')}
        />
      ) : (
        groups.map((group) => {
          const Icon = GROUP_ICONS[group.group];
          const groupId = `${baseId}-${group.group}`;
          return (
            <section
              key={group.group}
              aria-labelledby={groupId}
              className="flex flex-col gap-2"
              data-group={group.group}
            >
              <GroupHeading
                id={groupId}
                className="flex items-center gap-2 border-b border-border pb-1 text-base font-semibold text-foreground"
              >
                <Icon {...ICON_PROPS} className="size-5 text-primary" />
                <span className="flex-1">{t(`groups.${group.group}`)}</span>
                <Badge tone="neutral">{t('count', { count: group.count })}</Badge>
              </GroupHeading>
              <ul className="flex flex-col gap-3">
                {group.sources.map((source) => (
                  <li key={source.key} className="flex flex-col gap-1" data-source={source.key}>
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-semibold text-foreground">
                        {sourceTitle(source)}
                      </span>
                      <span
                        className="shrink-0 text-sm text-muted-foreground"
                        data-testid="source-count"
                      >
                        {t('count', { count: source.count })}
                      </span>
                    </div>
                    <ul className="flex flex-col gap-1">
                      {source.citations.map((cited, i) => (
                        <li key={`${cited.attrs.passageId ?? 'agg'}-${i}`}>
                          <button
                            type="button"
                            onClick={() => onOpenCitation(cited.attrs)}
                            className="flex min-h-11 w-full items-start gap-2 rounded-md border border-transparent px-2 py-2 text-left text-sm hover:border-border-strong hover:bg-primary-soft focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                          >
                            <span className="sr-only">{t('open_prefix')}</span>
                            <span className="shrink-0 font-mono font-semibold text-primary">
                              {cited.attrs.label}
                            </span>
                            <span className="text-foreground">
                              {excerpt(cited.attrs.quote, 90)}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </aside>
  );
}
