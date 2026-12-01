import { hasMessage, locales, type MessageKey } from '@biovigil/i18n';
import type { ComponentType } from 'react';
import { assertOwnedKey, moduleOrder, type ModuleCode } from './modules';

/** Largeur d'un widget dans la grille de l'accueil. */
export type WidgetSize = 'full' | 'half';

/** Props reçues par tout widget d'accueil. */
export interface WidgetProps {
  /** Instant de référence du rendu (pour les comptes à rebours stables côté serveur). */
  now: Date;
}

/** Widget d'accueil déclaré par un module (préfigure `DashboardWidgetDef`, M0 §7.1.2 ; écran E2). */
export interface WidgetDef {
  /** Identifiant unique, préfixé par l'espace de noms du module (ex. `core.today`, `m1.overdue`). */
  id: string;
  module: ModuleCode;
  /** Titre i18n, dans l'espace de noms du module. */
  titleKey: MessageKey;
  /** Permission exigée ; un tableau signifie « l'une de ». Absente : visible pour toute session. */
  requiredPermission?: string | readonly string[];
  size?: WidgetSize;
  order?: number;
  component: ComponentType<WidgetProps>;
}

export interface Widget extends Omit<WidgetDef, 'requiredPermission' | 'size' | 'order'> {
  requiredPermissions: readonly string[];
  size: WidgetSize;
  order: number;
}

export class WidgetRegistry {
  private readonly widgets = new Map<string, Widget>();

  register(def: WidgetDef): Widget {
    if (this.widgets.has(def.id)) throw new Error(`Widget « ${def.id} » : déjà déclaré`);
    assertOwnedKey(def.module, def.id, 'Widget');
    assertOwnedKey(def.module, def.titleKey, 'Titre de widget');
    for (const locale of locales) {
      if (!hasMessage(locale, def.titleKey)) {
        throw new Error(`Widget « ${def.id} » : clé « ${def.titleKey} » absente en ${locale}`);
      }
    }
    const requiredPermissions =
      def.requiredPermission === undefined
        ? []
        : typeof def.requiredPermission === 'string'
          ? [def.requiredPermission]
          : def.requiredPermission;
    for (const permission of requiredPermissions) {
      assertOwnedKey(def.module, permission, 'Permission de widget');
    }
    const widget: Widget = {
      id: def.id,
      module: def.module,
      titleKey: def.titleKey,
      component: def.component,
      requiredPermissions,
      size: def.size ?? 'half',
      order: def.order ?? 0,
    };
    this.widgets.set(def.id, widget);
    return widget;
  }

  /** Tous les widgets, triés par module puis ordre. */
  all(): Widget[] {
    return [...this.widgets.values()].sort(
      (a, b) =>
        moduleOrder(a.module) - moduleOrder(b.module) ||
        a.order - b.order ||
        a.id.localeCompare(b.id),
    );
  }

  visibleFor(permissions: ReadonlySet<string>): Widget[] {
    return this.all().filter(
      (widget) =>
        widget.requiredPermissions.length === 0 ||
        widget.requiredPermissions.some((permission) => permissions.has(permission)),
    );
  }

  clear(): void {
    this.widgets.clear();
  }
}

/** Registre partagé de l'accueil. */
export const widgetRegistry = new WidgetRegistry();

export function registerWidget(def: WidgetDef): Widget {
  return widgetRegistry.register(def);
}
