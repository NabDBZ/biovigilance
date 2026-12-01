import localFont from 'next/font/local';

/**
 * Polices de BioVigil, auto-hébergées (aucune requête vers un service tiers, Loi 25) à partir
 * des paquets épinglés @fontsource-variable (licence SIL OFL 1.1) :
 * - Fraunces : titres (sérif adoucie, caractère « pharmacopée ») ;
 * - Atkinson Hyperlegible Next : texte (lisibilité maximale, conçue pour la basse vision) ;
 * - Atkinson Hyperlegible Mono : numéros et codes.
 * Les variables CSS `--font-brand-*` sont lues par le thème de @biovigil/ui.
 */
export const displayFont = localFont({
  src: '../node_modules/@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2',
  variable: '--font-brand-display',
  weight: '100 900',
  display: 'swap',
  fallback: ['Georgia', 'serif'],
});

export const textFont = localFont({
  src: '../node_modules/@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2',
  variable: '--font-brand-text',
  weight: '200 800',
  display: 'swap',
  fallback: ['system-ui', 'Arial', 'sans-serif'],
});

export const monoFont = localFont({
  src: '../node_modules/@fontsource-variable/atkinson-hyperlegible-mono/files/atkinson-hyperlegible-mono-latin-wght-normal.woff2',
  variable: '--font-brand-mono',
  weight: '200 800',
  display: 'swap',
  preload: false,
  fallback: ['ui-monospace', 'monospace'],
});

export const fontVariables = `${displayFont.variable} ${textFont.variable} ${monoFont.variable}`;
