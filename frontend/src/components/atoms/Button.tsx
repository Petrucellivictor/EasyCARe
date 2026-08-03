import type { ComponentPropsWithoutRef, ElementType } from 'react';

type ButtonVariant = 'primary' | 'accent' | 'outline' | 'ghost';

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-primary text-white hover:bg-primary-dark shadow-sm hover:shadow-md focus-visible:outline-primary',
  accent:
    'bg-accent text-white hover:bg-accent-dark shadow-sm hover:shadow-md focus-visible:outline-accent',
  outline:
    'border border-white/40 text-white hover:bg-white/10 focus-visible:outline-white',
  ghost: 'text-primary hover:bg-primary-light focus-visible:outline-primary',
};

interface ButtonOwnProps {
  variant?: ButtonVariant;
  className?: string;
}

type ButtonProps<T extends ElementType> = ButtonOwnProps & {
  as?: T;
} & Omit<ComponentPropsWithoutRef<T>, keyof ButtonOwnProps | 'as'>;

export function Button<T extends ElementType = 'button'>({
  as,
  variant = 'primary',
  className = '',
  ...props
}: ButtonProps<T>) {
  const Component = as ?? 'button';

  return (
    <Component
      className={`inline-flex min-h-touch items-center justify-center gap-2 rounded-lg px-6 text-body font-semibold transition-all duration-200 ease-out hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${variantClasses[variant]} ${className}`}
      {...props}
    />
  );
}
