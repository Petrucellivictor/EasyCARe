import type { InputHTMLAttributes } from 'react';

type InputProps = InputHTMLAttributes<HTMLInputElement>;

export function Input({ className = '', ...props }: InputProps) {
  return (
    <input
      className={`min-h-touch w-full rounded-lg border border-border bg-surface px-4 text-body text-text placeholder:text-text-muted focus:border-primary focus:outline focus:outline-2 focus:outline-primary-light ${className}`}
      {...props}
    />
  );
}
