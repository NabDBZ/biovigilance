'use client';

import type { Editor } from '@tiptap/core';
import {
  forwardRef,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  TOOLBAR_COMMANDS,
  TOOLBAR_GROUPS,
  TOOLBAR_SHORTCUTS,
  type EditorLabels,
  type ToolbarCommand,
  type ToolbarGroupId,
} from './labels.js';

interface CommandDef {
  /** Commande à bascule : son état est exposé par `aria-pressed`. */
  toggle?: (editor: Editor) => boolean;
  can: (editor: Editor) => boolean;
  run: (editor: Editor) => void;
}

const chain = (editor: Editor) => editor.chain().focus();

/** Définition des commandes (extensions MIT seulement). */
export const COMMANDS: Record<ToolbarCommand, CommandDef> = {
  bold: {
    toggle: (e) => e.isActive('bold'),
    can: (e) => e.can().toggleBold(),
    run: (e) => chain(e).toggleBold().run(),
  },
  italic: {
    toggle: (e) => e.isActive('italic'),
    can: (e) => e.can().toggleItalic(),
    run: (e) => chain(e).toggleItalic().run(),
  },
  underline: {
    toggle: (e) => e.isActive('underline'),
    can: (e) => e.can().toggleUnderline(),
    run: (e) => chain(e).toggleUnderline().run(),
  },
  strike: {
    toggle: (e) => e.isActive('strike'),
    can: (e) => e.can().toggleStrike(),
    run: (e) => chain(e).toggleStrike().run(),
  },
  paragraph: {
    toggle: (e) => e.isActive('paragraph'),
    can: (e) => e.can().setParagraph(),
    run: (e) => chain(e).setParagraph().run(),
  },
  heading1: {
    toggle: (e) => e.isActive('heading', { level: 1 }),
    can: (e) => e.can().toggleHeading({ level: 1 }),
    run: (e) => chain(e).toggleHeading({ level: 1 }).run(),
  },
  heading2: {
    toggle: (e) => e.isActive('heading', { level: 2 }),
    can: (e) => e.can().toggleHeading({ level: 2 }),
    run: (e) => chain(e).toggleHeading({ level: 2 }).run(),
  },
  heading3: {
    toggle: (e) => e.isActive('heading', { level: 3 }),
    can: (e) => e.can().toggleHeading({ level: 3 }),
    run: (e) => chain(e).toggleHeading({ level: 3 }).run(),
  },
  bulletList: {
    toggle: (e) => e.isActive('bulletList'),
    can: (e) => e.can().toggleBulletList(),
    run: (e) => chain(e).toggleBulletList().run(),
  },
  orderedList: {
    toggle: (e) => e.isActive('orderedList'),
    can: (e) => e.can().toggleOrderedList(),
    run: (e) => chain(e).toggleOrderedList().run(),
  },
  blockquote: {
    toggle: (e) => e.isActive('blockquote'),
    can: (e) => e.can().toggleBlockquote(),
    run: (e) => chain(e).toggleBlockquote().run(),
  },
  insertTable: {
    can: (e) => e.can().insertTable({ rows: 3, cols: 3, withHeaderRow: true }),
    run: (e) => chain(e).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
  },
  addRow: { can: (e) => e.can().addRowAfter(), run: (e) => chain(e).addRowAfter().run() },
  addColumn: { can: (e) => e.can().addColumnAfter(), run: (e) => chain(e).addColumnAfter().run() },
  deleteRow: { can: (e) => e.can().deleteRow(), run: (e) => chain(e).deleteRow().run() },
  deleteColumn: { can: (e) => e.can().deleteColumn(), run: (e) => chain(e).deleteColumn().run() },
  deleteTable: { can: (e) => e.can().deleteTable(), run: (e) => chain(e).deleteTable().run() },
  pageBreak: {
    can: (e) => e.can().setPageBreak(),
    run: (e) => chain(e).setPageBreak().run(),
  },
  undo: { can: (e) => e.can().undo(), run: (e) => chain(e).undo().run() },
  redo: { can: (e) => e.can().redo(), run: (e) => chain(e).redo().run() },
};

/** Poignée de la barre d'outils (focus du bouton courant, Alt+F10). */
export interface ToolbarHandle {
  focus(): void;
}

/** Icônes des outils, fournies par l'application (le paquet n'impose aucune bibliothèque). */
export type ToolbarIcons = Partial<Record<ToolbarCommand, ReactNode>>;

interface ToolbarProps {
  editor: Editor;
  labels: EditorLabels['toolbar'];
  hintId: string;
  /** Avec icône : bouton iconifié, nom accessible et info-bulle visible au survol et au focus. */
  icons?: ToolbarIcons | undefined;
}

/** Raccourci lisible (« Ctrl+B ») à partir de la notation `aria-keyshortcuts`. */
const readableShortcut = (s: string) => s.replace('Control', 'Ctrl').replace('Shift', 'Maj');

/**
 * Barre d'outils accessible (motif ARIA « toolbar ») : un seul arrêt de tabulation, flèches
 * gauche/droite, Début/Fin, Échap pour revenir au texte ; `aria-pressed` pour les bascules,
 * `aria-disabled` (le bouton reste atteignable) quand la commande est impossible.
 */
export const Toolbar = forwardRef<ToolbarHandle, ToolbarProps>(function Toolbar(
  { editor, labels, hintId, icons },
  ref,
) {
  const [active, setActive] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  useImperativeHandle(ref, () => ({ focus: () => buttons.current[active]?.focus() }), [active]);

  const move = (index: number) => {
    const count = TOOLBAR_COMMANDS.length;
    const next = (index + count) % count;
    setActive(next);
    buttons.current[next]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    switch (event.key) {
      case 'ArrowRight':
        move(active + 1);
        break;
      case 'ArrowLeft':
        move(active - 1);
        break;
      case 'Home':
        move(0);
        break;
      case 'End':
        move(TOOLBAR_COMMANDS.length - 1);
        break;
      case 'Escape':
        editor.commands.focus();
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  const renderButton = (id: ToolbarCommand) => {
    const index = TOOLBAR_COMMANDS.indexOf(id);
    const def = COMMANDS[id];
    const enabled = def.can(editor);
    const pressed = def.toggle?.(editor);
    const icon = icons?.[id];
    const shortcut = TOOLBAR_SHORTCUTS[id];
    return (
      <button
        key={id}
        ref={(el) => {
          buttons.current[index] = el;
        }}
        type="button"
        data-command={id}
        className={icon ? 'bv-editor-button bv-editor-icon-button' : 'bv-editor-button'}
        tabIndex={index === active ? 0 : -1}
        aria-label={icon ? labels[id] : undefined}
        aria-keyshortcuts={shortcut}
        aria-pressed={pressed === undefined ? undefined : pressed}
        aria-disabled={enabled ? undefined : true}
        onFocus={() => setActive(index)}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          if (def.can(editor)) def.run(editor);
        }}
      >
        {icon ? (
          <>
            <span className="bv-editor-icon" aria-hidden="true">
              {icon}
            </span>
            <span className="bv-editor-tooltip" aria-hidden="true">
              {labels[id]}
              {shortcut ? (
                <span className="bv-editor-shortcut">{readableShortcut(shortcut)}</span>
              ) : null}
            </span>
          </>
        ) : (
          labels[id]
        )}
      </button>
    );
  };

  return (
    <div
      role="toolbar"
      aria-label={labels.label}
      aria-describedby={hintId}
      className="bv-editor-toolbar"
      onKeyDown={onKeyDown}
    >
      {(Object.keys(TOOLBAR_GROUPS) as ToolbarGroupId[]).map((group) => (
        <div
          key={group}
          role="group"
          aria-label={labels.groups?.[group]}
          className="bv-editor-group"
          data-group={group}
        >
          {TOOLBAR_GROUPS[group].map((id) => renderButton(id))}
        </div>
      ))}
    </div>
  );
});
