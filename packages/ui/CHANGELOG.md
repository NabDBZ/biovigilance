# Changelog — @biovigil/ui

## 0.1.0 — M0-10 Coquille web, i18n et UI (2026-11-28)

- Composants façon shadcn/ui (Tailwind 4, `cn` = clsx + tailwind-merge), sans aucun texte :
  les libellés sont fournis par l'appelant (clés i18n).
  - `Button` (`type="button"` par défaut, focus visible), `Card` (niveau de titre réglable),
    `Badge` (tons AA), `Table` (`scope="col"` par défaut), `SkipLink` (WCAG 2.4.1).
  - `Dialog` minimal sur `<dialog>` natif (`showModal` : piège du focus, Échap, retour du focus).
  - `Countdown` : badge d'échéance « J-n / J0 / en retard », libellé court visible et phrase complète
    pour les lecteurs d'écran, `<time dateTime>` ; jours civils en heure de l'Est ; une échéance
    dépassée est « en retard » même le jour même (prudent). Affichage seulement : l'échéance vient
    de `@biovigil/deadlines`.
  - `StatusBadge` : états génériques de dossier (`draft` … `overdue`) associés à un ton.
- Thème accessible `@biovigil/ui/theme.css` (jetons `@theme`, contrastes AA vérifiés, focus visible,
  `prefers-reduced-motion`).
- Règle « aucun texte en dur » appliquée à `src/**/*.tsx` ; tests Vitest (rendu serveur).
