'use client';

/**
 * Démonstration isolée de l'intégration (IA-01 §6, lot L6) : brouillon fictif dont les appels de
 * citation ouvrent la visionneuse, panneau Sources à droite. L'écran de revue (lot L7) monte les
 * mêmes composants : `useCitationOpener()` → `Citation.configure({ onOpen })` et
 * `<AiSourcesPanel onOpenCitation />`.
 */
import { citationAttrsSchema, type EditorContentJson } from '@biovigil/documents/editor';
import { PageHeader } from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { DEMO_DOCUMENT, DEMO_IDS } from './demo-fixture';
import { AiSourcesPanel } from './sources-panel';
import { useCitationOpener, type CitationOpener } from './use-citation-opener';

function renderInline(node: EditorContentJson, key: number, opener: CitationOpener): ReactNode {
  const mark = node.marks?.find((m) => m.type === 'citation');
  const parsed = mark ? citationAttrsSchema.safeParse(mark.attrs ?? {}) : null;
  if (parsed?.success) {
    const attrs = parsed.data;
    return (
      <button
        key={key}
        type="button"
        data-citation=""
        onClick={() => opener.onOpen(attrs)}
        className="mx-0.5 inline-flex min-h-6 min-w-6 items-center rounded-sm px-1 font-semibold text-primary underline decoration-dotted underline-offset-4 hover:bg-primary-soft focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        {node.text}
      </button>
    );
  }
  return <span key={key}>{node.text}</span>;
}

/** Écran de démonstration (données fictives). */
export function AiSourcesDemo() {
  const t = useTranslations('m2.ai_draft.sources.demo');
  const opener = useCitationOpener();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('title')} description={t('description')} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <section
          aria-labelledby="ai-demo-draft"
          className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-6 shadow-card"
        >
          <h2 id="ai-demo-draft" className="font-display text-xl font-semibold text-primary-strong">
            {t('draft_heading')}
          </h2>
          <div lang="en" className="flex flex-col gap-3 text-base leading-7">
            {(DEMO_DOCUMENT.content ?? []).map((p, i) => (
              <p key={i}>{(p.content ?? []).map((n, j) => renderInline(n, j, opener))}</p>
            ))}
          </div>
        </section>
        <AiSourcesPanel
          document={DEMO_DOCUMENT}
          reportId={DEMO_IDS.report}
          onOpenCitation={opener.onOpen}
        />
      </div>
      {opener.viewer}
    </div>
  );
}
