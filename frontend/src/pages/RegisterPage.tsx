import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../components/atoms/Button';
import { Input } from '../components/atoms/Input';
import { Logo } from '../components/atoms/Logo';
import { FormField } from '../components/molecules/FormField';
import { useAuth } from '../contexts/AuthContext';
import { ApiRequestError } from '../types/api.types';
import type { UserRole } from '../types/auth.types';

const ROLE_OPTIONS: { value: UserRole; label: string }[] = [
  { value: 'vehicle_owner', label: 'Proprietário de veículo' },
  { value: 'shop_staff', label: 'Oficina mecânica' },
];

const ERROR_MESSAGES: Record<string, string> = {
  EMAIL_ALREADY_EXISTS: 'Este e-mail já está cadastrado. Tente entrar em vez de cadastrar novamente.',
  VALIDATION_ERROR: 'Verifique os dados informados e tente novamente.',
};

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [role, setRole] = useState<UserRole>('vehicle_owner');
  const [fullName, setFullName] = useState('');
  const [shopName, setShopName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const user = await register({
        email,
        password,
        role,
        full_name: fullName,
        shop_name: role === 'shop_staff' ? shopName : undefined,
      });
      void navigate(user.role === 'vehicle_owner' ? '/veiculos' : '/');
    } catch (err) {
      setError(
        err instanceof ApiRequestError
          ? ERROR_MESSAGES[err.code] ?? err.message
          : 'Não foi possível concluir o cadastro. Tente novamente.',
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
        <h1 className="text-h2 text-center text-text">Criar conta</h1>
        <p className="text-body mt-1 text-center text-text-muted">
          Gratuito para proprietários de veículo.
        </p>

        <form
          onSubmit={(event) => {
            void handleSubmit(event);
          }}
          className="mt-6 flex flex-col gap-5"
        >
          <div role="radiogroup" aria-label="Tipo de conta" className="grid grid-cols-2 gap-3">
            {ROLE_OPTIONS.map((option) => (
              <label
                key={option.value}
                className={`min-h-touch cursor-pointer rounded-lg border p-3 text-center transition ${
                  role === option.value ? 'border-primary bg-primary-light' : 'border-border'
                }`}
              >
                <input
                  type="radio"
                  name="role"
                  value={option.value}
                  checked={role === option.value}
                  onChange={() => setRole(option.value)}
                  className="sr-only"
                />
                <span className="text-body font-semibold text-text">{option.label}</span>
              </label>
            ))}
          </div>

          <FormField label="Nome completo" htmlFor="full_name">
            <Input
              id="full_name"
              autoComplete="name"
              required
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
            />
          </FormField>

          {role === 'shop_staff' && (
            <FormField label="Nome da oficina" htmlFor="shop_name">
              <Input
                id="shop_name"
                required
                value={shopName}
                onChange={(event) => setShopName(event.target.value)}
              />
            </FormField>
          )}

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
              autoComplete="new-password"
              minLength={8}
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
            {isSubmitting ? 'Criando conta…' : 'Criar conta'}
          </Button>
        </form>

        <p className="text-body mt-6 text-center text-text-muted">
          Já tem uma conta?{' '}
          <Link to="/entrar" className="font-semibold text-primary">
            Entrar
          </Link>
        </p>
      </div>
    </main>
  );
}
