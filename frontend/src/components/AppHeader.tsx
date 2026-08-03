import { Link, useNavigate } from 'react-router-dom';
import { Button } from './atoms/Button';
import { Logo } from './atoms/Logo';
import { useAuth } from '../contexts/AuthContext';
import { useScrolled } from '../hooks/useScrolled';

const NAV_LINKS = [
  { href: '/#como-funciona', label: 'Como funciona' },
  { href: '/#para-oficinas', label: 'Para oficinas' },
  { href: '/#seguranca', label: 'Segurança' },
];

export function AppHeader() {
  const scrolled = useScrolled();
  const { user, isLoading, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout(): Promise<void> {
    await logout();
    void navigate('/');
  }

  return (
    <header
      className={`sticky top-0 z-50 transition-all duration-300 ${
        scrolled ? 'bg-surface/95 shadow-md backdrop-blur-sm' : 'bg-transparent'
      }`}
    >
      <div className="mx-auto flex max-w-container items-center justify-between gap-4 px-6 py-4">
        <Link to="/" className="flex items-center gap-2">
          <Logo variant="mark" className="h-10" />
          <span className="text-h3 font-bold text-primary">
            Easy<span className="text-accent-dark">CARe</span>
          </span>
        </Link>

        <nav aria-label="Navegação principal" className="hidden items-center gap-6 md:flex">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-body font-medium text-text-muted transition-colors hover:text-primary"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          {isLoading ? null : user ? (
            <>
              {user.role === 'vehicle_owner' && (
                <Button as={Link} to="/veiculos" variant="ghost" className="hidden sm:inline-flex">
                  Meus veículos
                </Button>
              )}
              <span className="hidden text-body font-medium text-text sm:inline">
                Olá, {user.full_name.split(' ')[0]}
              </span>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  void handleLogout();
                }}
              >
                Sair
              </Button>
            </>
          ) : (
            <>
              <Button as={Link} to="/entrar" variant="ghost" className="hidden sm:inline-flex">
                Entrar
              </Button>
              <Button as={Link} to="/cadastro" variant="primary">
                Comece agora
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
