import { navRegistry, type NavItemDef, type NavRegistry } from './nav-registry';
import {
  DeadlinesWidget,
  NotificationsWidget,
  QaIndicatorsWidget,
  RecentDocumentsWidget,
  ToSignWidget,
} from '../_widgets/widgets';
import { TodayQueue } from './today-queue';
import { widgetRegistry, type WidgetDef, type WidgetRegistry } from './widget-registry';

/**
 * Entrées de navigation de la coquille (M0) et entrée principale de chaque module M1 à M8.
 * Les modules ajouteront leurs propres entrées (et remplaceront leur permission provisoire
 * `<m>.nav.view`) via leur manifeste ; les routes cibles sont celles de leurs specs.
 */
export const SHELL_NAV_ITEMS: readonly NavItemDef[] = [
  { module: 'm0', href: '/', labelKey: 'core.nav.home', order: 0 },
  {
    module: 'm0',
    href: '/tasks',
    labelKey: 'core.nav.tasks',
    requiredPermission: 'core.task.read',
    order: 10,
  },
  {
    module: 'm0',
    href: '/deadlines',
    labelKey: 'core.nav.deadlines',
    requiredPermission: 'core.deadline.read',
    order: 20,
  },
  {
    module: 'm0',
    href: '/documents',
    labelKey: 'core.nav.documents',
    requiredPermission: 'core.document.read',
    order: 30,
  },
  {
    module: 'm0',
    href: '/search',
    labelKey: 'core.nav.search',
    requiredPermission: 'core.search.use:all',
    order: 40,
  },
  {
    module: 'm0',
    href: '/imports',
    labelKey: 'core.nav.imports',
    requiredPermission: 'core.import.review',
    order: 45,
  },
  {
    module: 'm0',
    href: '/referentials',
    labelKey: 'core.nav.referentials',
    requiredPermission: 'core.referential.read',
    order: 50,
  },
  // Page « Confidentialité » (E20) : ouverte à toute personne connectée.
  { module: 'm0', href: '/privacy', labelKey: 'core.nav.privacy', order: 90 },
  // Entrée principale de chaque module : permission réelle de l'API lue par son écran principal
  // (INT-FINAL ; remplace les permissions provisoires `<m>.nav.view`).
  { module: 'm1', href: '/pv/cases', labelKey: 'm1.nav.main', requiredPermission: 'm1.case.read' },
  { module: 'm2', href: '/m2', labelKey: 'm2.nav.main', requiredPermission: 'm2.dashboard.read' },
  { module: 'm3', href: '/m3', labelKey: 'm3.nav.main', requiredPermission: 'm3.source.read' },
  { module: 'm4', href: '/m4', labelKey: 'm4.nav.main', requiredPermission: 'm4.dashboard.read' },
  {
    module: 'm5',
    href: '/registration',
    labelKey: 'm5.nav.main',
    requiredPermission: 'm5.dashboard.read',
  },
  {
    module: 'm7',
    href: '/quality',
    labelKey: 'm7.nav.main',
    requiredPermission: 'm7.validation.read',
  },
  {
    module: 'm6',
    href: '/submissions',
    labelKey: 'm6.nav.main',
    requiredPermission: 'm6.dashboard.read',
  },
  {
    module: 'm8',
    href: '/stats',
    labelKey: 'm8.nav.main',
    requiredPermission: 'm8.dashboard.read',
  },
  {
    module: 'm0',
    href: '/audit',
    labelKey: 'core.nav.audit',
    requiredPermission: 'core.audit.read:all',
    section: 'admin',
    order: 10,
  },
  {
    module: 'm0',
    href: '/inspection',
    labelKey: 'core.nav.inspection',
    requiredPermission: ['core.inspection.manage', 'core.audit.export'],
    section: 'admin',
    order: 15,
  },
  {
    module: 'm0',
    href: '/admin/users',
    labelKey: 'core.nav.adminUsers',
    requiredPermission: 'core.user.manage',
    section: 'admin',
    order: 20,
  },
  {
    module: 'm0',
    href: '/admin/config',
    labelKey: 'core.nav.adminConfig',
    requiredPermission: [
      'core.settings.propose',
      'core.settings.approve',
      'core.flags.propose',
      'core.flags.approve',
    ],
    section: 'admin',
    order: 30,
  },
  {
    module: 'm0',
    href: '/admin/templates',
    labelKey: 'core.nav.adminTemplates',
    requiredPermission: 'core.template.manage',
    section: 'admin',
    order: 33,
  },
  {
    module: 'm0',
    href: '/admin/retention',
    labelKey: 'core.nav.adminRetention',
    requiredPermission: ['core.disposal.request', 'core.legal_hold.manage'],
    section: 'admin',
    order: 35,
  },
  {
    module: 'm0',
    href: '/admin/system',
    labelKey: 'core.nav.adminSystem',
    requiredPermission: 'core.system.info',
    section: 'admin',
    order: 40,
  },
];

export const SHELL_WIDGETS: readonly WidgetDef[] = [
  {
    id: 'core.today',
    module: 'm0',
    titleKey: 'core.widgets.today.title',
    requiredPermission: 'core.task.read',
    size: 'full',
    order: 0,
    component: TodayQueue,
  },
  {
    id: 'core.qa',
    module: 'm0',
    titleKey: 'core.widgets.qa.title',
    requiredPermission: 'core.qa.dashboard',
    size: 'full',
    order: 5,
    component: QaIndicatorsWidget,
  },
  {
    id: 'core.deadlines',
    module: 'm0',
    titleKey: 'core.widgets.deadlines.title',
    requiredPermission: 'core.deadline.read',
    order: 10,
    component: DeadlinesWidget,
  },
  {
    id: 'core.toSign',
    module: 'm0',
    titleKey: 'core.widgets.toSign.title',
    requiredPermission: 'core.document.read',
    order: 20,
    component: ToSignWidget,
  },
  {
    id: 'core.notifications',
    module: 'm0',
    titleKey: 'core.widgets.notifications.title',
    order: 30,
    component: NotificationsWidget,
  },
  {
    id: 'core.recent',
    module: 'm0',
    titleKey: 'core.widgets.recent.title',
    requiredPermission: 'core.document.read',
    order: 40,
    component: RecentDocumentsWidget,
  },
];

export function registerShellEntries(nav: NavRegistry, widgets: WidgetRegistry): void {
  for (const item of SHELL_NAV_ITEMS) nav.register(item);
  for (const widget of SHELL_WIDGETS) widgets.register(widget);
}

let registered = false;

/** Enregistre une seule fois les entrées de la coquille dans les registres partagés. */
export function ensureShellEntries(): void {
  if (registered) return;
  registerShellEntries(navRegistry, widgetRegistry);
  registered = true;
}
