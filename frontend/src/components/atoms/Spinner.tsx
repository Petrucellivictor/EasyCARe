interface SpinnerProps {
  label?: string;
}

export function Spinner({ label = 'Carregando…' }: SpinnerProps) {
  return (
    <div role="status" aria-live="polite" className="flex items-center gap-2 text-text-muted">
      <span
        className="h-4 w-4 animate-spin rounded-full border-2 border-border border-t-primary"
        aria-hidden="true"
      />
      <span className="text-caption">{label}</span>
    </div>
  );
}
