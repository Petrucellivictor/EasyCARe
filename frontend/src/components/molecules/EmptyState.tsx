import type { ReactNode } from 'react';

interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-surface-alt px-6 py-16 text-center">
      <h2 className="text-h3 text-text">{title}</h2>
      {description && <p className="text-body text-text-muted">{description}</p>}
      {action}
    </div>
  );
}
