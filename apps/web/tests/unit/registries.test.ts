import { hasMessage, locales } from '@biovigil/i18n';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  registerShellEntries,
  SHELL_NAV_ITEMS,
  SHELL_WIDGETS,
} from '../../app/[locale]/(core)/_shell/entries';
import { MODULE_CODES } from '../../app/[locale]/(core)/_shell/modules';
import { NavRegistry } from '../../app/[locale]/(core)/_shell/nav-registry';
import {
  isRole,
  PERMISSION_ROLES,
  permissionsForRoles,
  ROLES,
  type Role,
} from '../../app/[locale]/(core)/_shell/roles';
import { WidgetRegistry } from '../../app/[locale]/(core)/_shell/widget-registry';

const Noop = () => null;

describe('registre de navigation', () => {
  let nav: NavRegistry;
  beforeEach(() => {
    nav = new NavRegistry();
  });

  it('enregistre une entrée et applique les valeurs par défaut', () => {
    const item = nav.register({ module: 'm1', href: '/pv/cases', labelKey: 'm1.nav.main' });
    expect(item).toEqual({
      module: 'm1',
      href: '/pv/cases',
      labelKey: 'm1.nav.main',
      requiredPermissions: [],
      section: 'modules',
      order: 0,
    });
    expect(nav.register({ module: 'm0', href: '/', labelKey: 'core.nav.home' }).section).toBe(
      'workspace',
    );
  });

  it('refuse un doublon, un chemin préfixé par la langue ou relatif', () => {
    nav.register({ module: 'm0', href: '/tasks', labelKey: 'core.nav.tasks' });
    expect(() =>
      nav.register({ module: 'm0', href: '/tasks', labelKey: 'core.nav.tasks' }),
    ).toThrow(/déjà déclarée/);
    expect(() =>
      nav.register({ module: 'm0', href: '/fr/tasks', labelKey: 'core.nav.tasks' }),
    ).toThrow(/préfixe de langue/);
    expect(() =>
      nav.register({ module: 'm0', href: 'tasks' as `/${string}`, labelKey: 'core.nav.tasks' }),
    ).toThrow(/chemin absolu/);
  });

  it('un module ne déclare que sous son espace de noms (libellé et permission)', () => {
    expect(() => nav.register({ module: 'm2', href: '/m2', labelKey: 'm1.nav.main' })).toThrow(
      /m2 ne déclare que sous « m2\. »/,
    );
    expect(() =>
      nav.register({
        module: 'm2',
        href: '/m2',
        labelKey: 'm2.nav.main',
        requiredPermission: 'core.audit.read',
      }),
    ).toThrow(/Permission/);
  });

  it('refuse une clé i18n absente', () => {
    expect(() =>
      nav.register({
        module: 'm0',
        href: '/x',
        labelKey: 'core.nav.inexistant' as 'core.nav.home',
      }),
    ).toThrow(/absente en fr/);
  });

  it('filtre selon les permissions (« l’une de ») et trie par section, module, ordre', () => {
    nav.register({
      module: 'm1',
      href: '/pv/cases',
      labelKey: 'm1.nav.main',
      requiredPermission: 'm1.nav.view',
    });
    nav.register({ module: 'm0', href: '/', labelKey: 'core.nav.home' });
    nav.register({
      module: 'm0',
      href: '/admin/config',
      labelKey: 'core.nav.adminConfig',
      requiredPermission: ['core.settings.propose', 'core.settings.approve'],
      section: 'admin',
    });
    nav.register({ module: 'm0', href: '/tasks', labelKey: 'core.nav.tasks', order: 10 });

    expect(nav.visibleFor(new Set()).map((i) => i.href)).toEqual(['/', '/tasks']);
    expect(
      nav.visibleFor(new Set(['core.settings.approve', 'm1.nav.view'])).map((i) => i.href),
    ).toEqual(['/', '/tasks', '/pv/cases', '/admin/config']);
    expect(nav.sectionsFor(new Set(['m1.nav.view'])).map((g) => g.section)).toEqual([
      'workspace',
      'modules',
    ]);
  });
});

describe('registre de widgets', () => {
  it('enregistre, valide et filtre', () => {
    const widgets = new WidgetRegistry();
    widgets.register({
      id: 'core.today',
      module: 'm0',
      titleKey: 'core.widgets.today.title',
      requiredPermission: 'core.task.read',
      component: Noop,
    });
    widgets.register({
      id: 'm1.overdue',
      module: 'm1',
      titleKey: 'm1.module.name',
      order: 1,
      component: Noop,
    });

    expect(() =>
      widgets.register({
        id: 'core.today',
        module: 'm0',
        titleKey: 'core.widgets.today.title',
        component: Noop,
      }),
    ).toThrow(/déjà déclaré/);
    expect(() =>
      widgets.register({ id: 'core.x', module: 'm1', titleKey: 'm1.module.name', component: Noop }),
    ).toThrow(/Widget/);

    expect(widgets.visibleFor(new Set()).map((w) => w.id)).toEqual(['m1.overdue']);
    expect(widgets.visibleFor(new Set(['core.task.read'])).map((w) => w.id)).toEqual([
      'core.today',
      'm1.overdue',
    ]);
    expect(widgets.all()[0]).toMatchObject({ size: 'half', order: 0 });
  });
});

describe('entrées de la coquille', () => {
  const nav = new NavRegistry();
  const widgets = new WidgetRegistry();
  registerShellEntries(nav, widgets);

  it('déclare une entrée par module M0 à M8, avec des libellés FR et EN', () => {
    const modules = new Set(nav.all().map((item) => item.module));
    expect([...modules].sort()).toEqual([...MODULE_CODES].sort());
    for (const item of SHELL_NAV_ITEMS) {
      for (const locale of locales) expect(hasMessage(locale, item.labelKey)).toBe(true);
    }
  });

  it('chaque permission exigée est connue de la table des rôles', () => {
    for (const item of [...SHELL_NAV_ITEMS, ...SHELL_WIDGETS]) {
      const perms =
        item.requiredPermission === undefined
          ? []
          : typeof item.requiredPermission === 'string'
            ? [item.requiredPermission]
            : item.requiredPermission;
      for (const permission of perms)
        expect(PERMISSION_ROLES[permission], permission).toBeDefined();
    }
  });

  it('enregistre le widget « À faire aujourd’hui » visible par tous les rôles', () => {
    for (const role of ROLES) {
      expect(widgets.visibleFor(permissionsForRoles([role])).map((w) => w.id)).toContain(
        'core.today',
      );
    }
  });

  const visible = (role: Role) => nav.visibleFor(permissionsForRoles([role])).map((i) => i.href);

  it('filtre la navigation selon le rôle (matrice 04 §5.2, provisoire)', () => {
    // L'employé ne voit aucun dossier réglementé : accueil, file de travail, qualité (M7).
    expect(visible('employee')).toEqual(['/', '/tasks', '/quality']);
    // La direction lit les modules et les statistiques, sans administration ni audit.
    expect(visible('executive_reader')).toContain('/statistics');
    expect(visible('executive_reader')).not.toContain('/audit');
    expect(visible('executive_reader')).not.toContain('/documents');
    // Seul l'admin système gère les utilisateurs.
    for (const role of ROLES) {
      expect(visible(role).includes('/admin/users'), role).toBe(role === 'admin_system');
    }
    // L'inspecteur lit la piste d'audit mais n'administre pas la configuration.
    expect(visible('read_only_auditor')).toContain('/audit');
    expect(visible('read_only_auditor')).not.toContain('/admin/config');
    // Le responsable PV voit tous les modules M1 à M8.
    expect(visible('pv_head')).toEqual(
      expect.arrayContaining([
        '/pv/cases',
        '/m2',
        '/m3',
        '/m4',
        '/registration',
        '/submissions',
        '/quality',
        '/statistics',
      ]),
    );
  });

  it('table des rôles : 11 rôles, union des permissions', () => {
    expect(ROLES).toHaveLength(11);
    expect(isRole('qa')).toBe(true);
    expect(isRole('superuser')).toBe(false);
    expect(permissionsForRoles([])).toEqual(new Set());
    const union = permissionsForRoles(['employee', 'admin_system']);
    expect(union.has('core.user.manage')).toBe(true);
    expect(union.has('m7.nav.view')).toBe(true);
  });
});
