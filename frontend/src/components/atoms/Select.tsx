import type { SelectHTMLAttributes } from 'react';

type SelectProps = SelectHTMLAttributes<HTMLSelectElement>;

export function Select({ className = '', children, ...props }: SelectProps) {
  return (
    <select
      className={`min-h-touch w-full rounded-lg border border-border bg-surface px-4 text-body text-text focus:border-primary focus:outline focus:outline-2 focus:outline-primary-light ${className}`}
      {...props}
    >
      {children}
    </select>
  );
}
