import { createNavigation } from 'next-intl/navigation';
import { routing } from './routing';

/** Liens et navigation conscients de la langue : toujours les utiliser à la place de `next/link`. */
export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);
