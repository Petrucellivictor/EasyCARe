import { Logo } from '../../components/atoms/Logo';

export function Footer() {
  return (
    <footer className="bg-surface px-6 py-10">
      <div className="mx-auto flex max-w-container flex-col items-center justify-between gap-4 border-t border-border pt-8 sm:flex-row">
        <div className="flex items-center gap-2">
          <Logo variant="mark" className="h-8" />
          <span className="text-body font-semibold text-primary">
            Easy<span className="text-accent-dark">CARe</span>
          </span>
        </div>
        <p className="text-caption text-text-muted">
          © {new Date().getFullYear()} EasyCARe. Prontuário digital do veículo.
        </p>
      </div>
    </footer>
  );
}
