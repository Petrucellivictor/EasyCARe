import { Button } from '../atoms/Button';

interface ErrorStateProps {
  message?: string;
  onRetry?: () => void;
}

export function ErrorState({ message = 'Algo deu errado. Tente novamente.', onRetry }: ErrorStateProps) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-2xl border border-danger/30 bg-danger/5 px-6 py-16 text-center">
      <p className="text-body text-danger">{message}</p>
      {onRetry && (
        <Button type="button" variant="primary" onClick={onRetry}>
          Tentar novamente
        </Button>
      )}
    </div>
  );
}
