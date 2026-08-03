import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { apiGet, apiPost, setAccessToken, tryRefresh } from '../services/apiClient';
import type { CurrentUser, LoginInput, RegisterInput, SessionResponse } from '../types/auth.types';

interface AuthContextValue {
  user: CurrentUser | null;
  isLoading: boolean;
  login: (input: LoginInput) => Promise<CurrentUser>;
  register: (input: RegisterInput) => Promise<CurrentUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function loadCurrentUser(): Promise<CurrentUser> {
  return apiGet<CurrentUser>('/auth/me');
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function bootstrapSession() {
      const refreshed = await tryRefresh();
      if (!refreshed) {
        setIsLoading(false);
        return;
      }

      try {
        setUser(await loadCurrentUser());
      } catch {
        setAccessToken(null);
      } finally {
        setIsLoading(false);
      }
    }

    void bootstrapSession();
  }, []);

  const login = useCallback(async (input: LoginInput) => {
    const session = await apiPost<SessionResponse>('/auth/login', input);
    setAccessToken(session.access_token);
    const currentUser = await loadCurrentUser();
    setUser(currentUser);
    return currentUser;
  }, []);

  const register = useCallback(async (input: RegisterInput) => {
    const session = await apiPost<SessionResponse>('/auth/register', input);
    setAccessToken(session.access_token);
    const currentUser = await loadCurrentUser();
    setUser(currentUser);
    return currentUser;
  }, []);

  const logout = useCallback(async () => {
    await apiPost('/auth/logout');
    setAccessToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, isLoading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth deve ser usado dentro de um AuthProvider.');
  }
  return context;
}
