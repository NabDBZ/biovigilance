import { hasMessage, locales, type MessageKey } from '@biovigil/i18n';
import { assertOwnedKey, moduleOrder, type ModuleCode } from './modules';

export type NavSection = 'workspace' | 'modules' | 'admin';
export const NAV_SECTIONS: readonly NavSection[] = ['workspace', 'modules', 'admin'];

/** Entrée de navigation déclarée par un module (préfigure `NavEntryDef` du manifeste, M0 §7.1.2). */
export interface NavItemDef {
  module: ModuleCode;
  /** Chemin sans préfixe de langue (ex. `/tasks`) ; la langue est ajoutée par le lien. */
  href: `/${string}`;
  /** Clé i18n complète, dans l'espace de noms du module (ex. `m1.nav.main`). */
  labelKey: MessageKey;
  /**
   * Permission exigée ; un tableau signifie « l'une de ». Absente : visible pour toute session.
   * Doit appartenir à l'espace de noms du module (`core.*` pour M0, `m1.*` pour M1…).
   */
  requiredPermission?: string | readonly string[];
  /** Section de la barre latérale ; par défaut `workspace` pour M0, `modules` sinon. */
  section?: NavSection;
  /** Ordre dans le module (croissant). */
  order?: number;
}

export interface NavItem {
  module: ModuleCode;
  href: `/${string}`;
  labelKey: MessageKey;
  requiredPermissions: readonly string[];
  section: NavSection;
  order: number;
}

function toArray(value: string | readonly string[] | undefined): readonly string[] {
  if (value === undefined) return [];
  return typeof value === 'string' ? [value] : value;
}

export class NavRegistry {
  private readonly items = new Map<string, NavItem>();

  register(def: NavItemDef): NavItem {
    if (!def.href.startsWith('/') || /^\/(fr|en)(\/|$)/.test(def.href)) {
      throw new Error(`Navigation « ${def.href} » : chemin absolu sans préfixe de langue attendu`);
    }
    if (this.items.has(def.href)) {
      throw new Error(`Navigation « ${def.href} » : déjà déclarée`);
    }
    assertOwnedKey(def.module, def.labelKey, 'Libellé de navigation');
    for (const locale of locales) {
      if (!hasMessage(locale, def.labelKey)) {
        throw new Error(
          `Navigation « ${def.href} » : clé « ${def.labelKey} » absente en ${locale}`,
        );
      }
    }
    const requiredPermissions = toArray(def.requiredPermission);
    for (const permission of requiredPermissions) {
      assertOwnedKey(def.module, permission, 'Permission de navigation');
    }
    const item: NavItem = {
      module: def.module,
      href: def.href,
      labelKey: def.labelKey,
      requiredPermissions,
      section: def.section ?? (def.module === 'm0' ? 'workspace' : 'modules'),
      order: def.order ?? 0,
    };
    this.items.set(def.href, item);
    return item;
  }

  /** Toutes les entrées, triées par section, module puis ordre. */
  all(): NavItem[] {
    return [...this.items.values()].sort(
      (a, b) =>
        NAV_SECTIONS.indexOf(a.section) - NAV_SECTIONS.indexOf(b.section) ||
        moduleOrder(a.module) - moduleOrder(b.module) ||
        a.order - b.order ||
        a.href.localeCompare(b.href),
    );
  }

  /** Entrées visibles pour un ensemble de permissions. */
  visibleFor(permissions: ReadonlySet<string>): NavItem[] {
    return this.all().filter(
      (item) =>
        item.requiredPermissions.length === 0 ||
        item.requiredPermissions.some((permission) => permissions.has(permission)),
    );
  }

  /** Toutes les entrées regroupées par section (filtrage côté client par la session). */
  sections(): { section: NavSection; items: NavItem[] }[] {
    return this.sectionsFor(null);
  }

  /** Entrées visibles regroupées par section (sections vides omises). */
  sectionsFor(
    permissions: ReadonlySet<string> | null,
  ): { section: NavSection; items: NavItem[] }[] {
    const visible = permissions ? this.visibleFor(permissions) : this.all();
    return NAV_SECTIONS.map((section) => ({
      section,
      items: visible.filter((item) => item.section === section),
    })).filter((group) => group.items.length > 0);
  }

  clear(): void {
    this.items.clear();
  }
}

/** Registre partagé de la coquille. */
export const navRegistry = new NavRegistry();

export function registerNavItem(def: NavItemDef): NavItem {
  return navRegistry.register(def);
}
