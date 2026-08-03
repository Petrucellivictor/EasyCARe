import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <main className="mx-auto flex max-w-container flex-col items-center gap-4 p-6 text-center">
      <h1 className="text-h1">Página não encontrada</h1>
      <p className="text-body text-text-muted">O endereço acessado não existe.</p>
      <Link to="/" className="text-body text-primary underline">
        Voltar ao início
      </Link>
    </main>
  );
}
