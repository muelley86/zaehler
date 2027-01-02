import type { ButtonHTMLAttributes, ReactNode } from 'react';

import { cx } from './cx';

type Variant = 'filled' | 'tinted' | 'plain' | 'destructive' | 'danger' | 'bordered';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> {
  variant?: Variant;
  size?: Size;
  fullWidth?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  className?: string;
}

const baseClasses =
  'inline-flex items-center justify-center gap-2 rounded-pill font-semibold transition-[background-color,filter,opacity,scale] duration-150 enabled:active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-40 select-none';

const sizeClasses: Record<Size, string> = {
  sm: 'h-10 px-3.5 text-body-sm md:h-8 md:px-3 md:text-caption',
  md: 'h-11 px-4 text-body md:h-10',
  lg: 'h-13 px-5 text-headline',
};

const variantClasses: Record<Variant, string> = {
  /** Die eine Hauptaktion — nur sie ist gelb. */
  filled: 'text-on-action bg-action hover:brightness-95',
  tinted: 'text-label bg-fill hover:bg-fill-strong',
  plain: 'text-primary-deep hover:bg-fill',
  destructive: 'text-white bg-danger-fill hover:brightness-110',
  /** Führt erst zur Rückfrage; `destructive` ist der Knopf, der wirklich löscht. */
  danger: 'text-danger bg-fill hover:bg-danger/10',
  bordered: 'text-label bg-fill border-hairline border-border-strong hover:bg-fill-strong',
};

export function Button({
  variant = 'tinted',
  size = 'md',
  fullWidth = false,
  leftIcon,
  rightIcon,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        baseClasses,
        sizeClasses[size],
        variantClasses[variant],
        fullWidth && 'w-full',
        className,
      )}
      {...rest}
    >
      {leftIcon}
      {children}
      {rightIcon}
    </button>
  );
}
