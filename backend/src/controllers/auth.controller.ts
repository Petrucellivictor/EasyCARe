import type { NextFunction, Request, Response } from 'express';
import { isProduction } from '../config/env.js';
import { REFRESH_TOKEN_TTL_MS } from '../config/jwt.js';
import * as authService from '../services/auth.service.js';
import type { ApiSuccess } from '../types/api.types.js';
import { ApiError } from '../types/api.types.js';
import { loginSchema, refreshCookieSchema, registerSchema } from '../types/auth.types.js';

const REFRESH_COOKIE_NAME = 'refresh_token';
const REFRESH_COOKIE_PATH = '/api/v1/auth';

interface SessionResponseBody {
  access_token: string;
  expires_in: number;
}

function setRefreshCookie(res: Response, token: string): void {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'strict',
    maxAge: REFRESH_TOKEN_TTL_MS,
    path: REFRESH_COOKIE_PATH,
  });
}

function toSessionBody(session: { accessToken: string; expiresIn: number }): SessionResponseBody {
  return { access_token: session.accessToken, expires_in: session.expiresIn };
}

export async function registerHandler(
  req: Request,
  res: Response<ApiSuccess<SessionResponseBody>>,
  next: NextFunction,
): Promise<void> {
  try {
    const input = registerSchema.parse(req.body);
    const session = await authService.register(input);
    setRefreshCookie(res, session.refreshToken);
    res.status(201).json({ data: toSessionBody(session) });
  } catch (error) {
    next(error);
  }
}

export async function loginHandler(
  req: Request,
  res: Response<ApiSuccess<SessionResponseBody>>,
  next: NextFunction,
): Promise<void> {
  try {
    const input = loginSchema.parse(req.body);
    const session = await authService.login(input);
    setRefreshCookie(res, session.refreshToken);
    res.json({ data: toSessionBody(session) });
  } catch (error) {
    next(error);
  }
}

export async function refreshHandler(
  req: Request,
  res: Response<ApiSuccess<SessionResponseBody>>,
  next: NextFunction,
): Promise<void> {
  try {
    const cookies = refreshCookieSchema.safeParse(req.cookies);
    if (!cookies.success) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Sessão expirada, faça login novamente.');
    }

    const session = await authService.refresh(cookies.data.refresh_token);
    setRefreshCookie(res, session.refreshToken);
    res.json({ data: toSessionBody(session) });
  } catch (error) {
    next(error);
  }
}

export function logoutHandler(_req: Request, res: Response<ApiSuccess<{ success: true }>>): void {
  res.clearCookie(REFRESH_COOKIE_NAME, { path: REFRESH_COOKIE_PATH });
  res.json({ data: { success: true } });
}

export async function meHandler(
  req: Request,
  res: Response<ApiSuccess<authService.CurrentUser>>,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Token de acesso ausente.');
    }

    const user = await authService.getCurrentUser(req.user.sub);
    res.json({ data: user });
  } catch (error) {
    next(error);
  }
}
