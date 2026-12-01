import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cn } from '../lib/cn.js';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'link';
export type ButtonSize = 'sm' | 'md' | 'lg';

const variants: Record<ButtonVariant, string> = {
  primary:
    'bg-primary text-primary-foreground shadow-card hover:bg-primary-hover hover:shadow-raised active:translate-y-px',
  secondary:
    'border border-border-strong bg-surface text-primary-strong hover:border-primary hover:bg-primary-soft',
  ghost: 'bg-transparent text-primary-strong hover:bg-primary-soft',
  danger:
    'bg-danger text-danger-foreground shadow-card hover:bg-danger-hover hover:shadow-raised active:translate-y-px',
  link: 'bg-transparent px-1 text-primary underline decoration-1 underline-offset-4 hover:text-primary-hover hover:decoration-2',
};

/** Toutes les tailles offrent une cible d'au moins 44 px de haut (consigne BioVigil). */
const sizes: Record<ButtonSize, string> = {
  sm: 'min-h-11 px-3 text-sm',
  md: 'min-h-11 px-5 text-base',
  lg: 'min-h-13 px-6 text-base',
};

export function buttonClasses(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  className?: string,
): string {
  return cn(
    'inline-flex items-center justify-center gap-2 rounded-md font-semibold no-underline transition-[background-color,box-shadow,border-color,color,transform] duration-150 ease-out',
    '[&_svg]:size-5 [&_svg]:shrink-0',
    'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus',
    'disabled:cursor-not-allowed disabled:opacity-55 disabled:shadow-none',
    variants[variant],
    sizes[size],
    variant === 'link' && 'min-h-11',
    className,
  );
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

/** Bouton accessible : `type="button"` par défaut, focus visible, cible ≥ 44 px. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', className, type = 'button', ...props },
  ref,
) {
  return (
    <button ref={ref} type={type} className={buttonClasses(variant, size, className)} {...props} />
  );
});
