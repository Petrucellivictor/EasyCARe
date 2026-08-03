import { ApiRequestError, type ApiErrorBody, type ApiSuccess } from '../types/api.types';
import type { SessionResponse } from '../types/auth.types';

const API_BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api/v1';

let accessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  return (
    typeof value === 'object' &&
    value !== null &&
    'error' in value &&
    typeof value.error === 'object'
  );
}

async function parseJson(response: Response): Promise<unknown> {
  const text = await response.text();
  return text ? (JSON.parse(text) as unknown) : null;
}

export async function tryRefresh(): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });

    if (!response.ok) return false;

    const body = (await parseJson(response)) as ApiSuccess<SessionResponse> | null;
    if (!body) return false;

    setAccessToken(body.data.access_token);
    return true;
  } catch {
    return false;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  allowRetry?: boolean;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, allowRetry = true } = options;
  const isAuthEndpoint = path.startsWith('/auth/');

  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    credentials: 'include',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const parsed = await parseJson(response);

  if (!response.ok) {
    if (response.status === 401 && allowRetry && !isAuthEndpoint) {
      const refreshed = await tryRefresh();
      if (refreshed) {
        return request<T>(path, { ...options, allowRetry: false });
      }
    }

    if (isApiErrorBody(parsed)) {
      throw new ApiRequestError(response.status, parsed.error.code, parsed.error.message);
    }
    throw new ApiRequestError(response.status, 'UNKNOWN_ERROR', 'Erro inesperado na requisição.');
  }

  return (parsed as ApiSuccess<T>).data;
}

export function apiGet<T>(path: string): Promise<T> {
  return request<T>(path);
}

export function apiPost<T>(path: string, body?: unknown): Promise<T> {
  return request<T>(path, { method: 'POST', body });
}

export function apiPatch<T>(path: string, body?: unknown): Promise<T> {
  return request<T>(path, { method: 'PATCH', body });
}
