import type { ReactNode } from 'react';

/**
 * Mise en page racine : les balises `<html lang>` et `<body>` sont rendues par
 * `app/[locale]/layout.tsx`, seul endroit où la langue de la page est connue (WCAG 3.1.1).
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return children;
}
