import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../components/atoms/Button';
import { Input } from '../components/atoms/Input';
import { Logo } from '../components/atoms/Logo';
import { FormField } from '../components/molecules/FormField';
import { useAuth } from '../contexts/AuthContext';
import { ApiRequestError } from '../types/api.types';

const ERROR_MESSAGES: Record<string, string> = {
  INVALID_CREDENTIALS: 'E-mail ou senha incorretos.',
};

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const user = await login({ email, password });
      void navigate(user.role === 'vehicle_owner' ? '/veiculos' : '/');
    } catch (err) {
      setError(
        err instanceof ApiRequestError
          ? ERROR_MESSAGES[err.code] ?? err.message
          : 'Não foi possível entrar. Tente novamente.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface-alt px-6 py-12">
      <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-8 shadow-sm">
        <Link to="/" className="mb-6 flex justify-center">
          <Logo className="h-12" />
        </Link>
        <h1 className="text-h2 text-center text-text">Entrar</h1>
        <p className="text-body mt-1 text-center text-text-muted">
          Acesse o histórico do seu veículo ou o painel da sua oficina.
        </p>

        <form
          onSubmit={(event) => {
            void handleSubmit(event);
          }}
          className="mt-6 flex flex-col gap-5"
        >
          <FormField label="E-mail" htmlFor="email">
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </FormField>

          <FormField label="Senha" htmlFor="password">
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </FormField>

          {error && (
            <p role="alert" className="text-body rounded-lg bg-danger/10 px-4 py-3 text-danger">
              {error}
            </p>
          )}

          <Button type="submit" variant="primary" disabled={isSubmitting} className="w-full">
            {isSubmitting ? 'Entrando…' : 'Entrar'}
          </Button>
        </form>

        <p className="text-body mt-6 text-center text-text-muted">
          Ainda não tem conta?{' '}
          <Link to="/cadastro" className="font-semibold text-primary">
            Cadastre-se
          </Link>
        </p>
      </div>
    </main>
  );
}
