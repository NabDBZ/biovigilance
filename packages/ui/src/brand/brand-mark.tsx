import type { SVGAttributes } from 'react';
import { cn } from '../lib/cn.js';

/**
 * Pictogramme « goutte vigilante » de BioVigil : une goutte (le médicament, le patient) qui
 * contient un œil concentrique (la vigilance) et un point d'ambre. Décoratif : le nom porte le sens.
 */
export function BrandMark({ className, ...props }: SVGAttributes<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 32 40"
      aria-hidden="true"
      focusable="false"
      className={cn('h-10 w-8', className)}
      {...props}
    >
      <path
        d="M16 1.5c0 0-13 14.2-13 24.1A13 13 0 0 0 29 25.6C29 15.7 16 1.5 16 1.5Z"
        fill="currentColor"
      />
      <path
        d="M16 1.5c0 0-13 14.2-13 24.1A13 13 0 0 0 16 38.6"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.18"
        strokeWidth="1.2"
      />
      <circle cx="16" cy="26" r="7.2" fill="none" stroke="#ffffff" strokeWidth="2" />
      <circle cx="16" cy="26" r="3.2" fill="#e8a25f" />
      <circle cx="17.3" cy="24.8" r="1" fill="#ffffff" />
    </svg>
  );
}

/**
 * Filigrane moléculaire : réseau hexagonal de liaisons et d'atomes, très discret, pour les
 * bandeaux d'en-tête. Décoratif, jamais derrière du texte courant.
 */
export function MoleculePattern({ className, ...props }: SVGAttributes<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 240 160"
      aria-hidden="true"
      focusable="false"
      fill="none"
      className={cn('pointer-events-none', className)}
      {...props}
    >
      <g stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
        <path d="M60 30 86 15l26 15v30L86 75 60 60Z" />
        <path d="M112 30l26-15 26 15v30l-26 15-26-15" />
        <path d="M86 75v30l26 15 26-15V75" />
        <path d="M164 60l26 15v30l-26 15-26-15" />
        <path d="M60 60 34 75v30l26 15 26-15" />
        <path d="M190 105l26 15M164 15l20-12M34 105 12 118" />
        <path d="M66 38v16M118 38v16" strokeOpacity="0.6" />
      </g>
      <g fill="currentColor">
        <circle cx="86" cy="15" r="4" />
        <circle cx="138" cy="15" r="4" />
        <circle cx="164" cy="60" r="4" />
        <circle cx="112" cy="120" r="4" />
        <circle cx="34" cy="75" r="4" />
        <circle cx="216" cy="120" r="5" />
        <circle cx="60" cy="120" r="3" />
        <circle cx="190" cy="75" r="3" />
      </g>
    </svg>
  );
}
