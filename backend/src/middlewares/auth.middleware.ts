import type { NextFunction, Request, Response } from 'express';
import { verifyAccessToken } from '../config/jwt.js';
import { ApiError } from '../types/api.types.js';

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    throw new ApiError(401, 'UNAUTHENTICATED', 'Token de acesso ausente.');
  }

  const token = header.slice('Bearer '.length);

  try {
    req.user = verifyAccessToken(token);
  } catch {
    throw new ApiError(401, 'UNAUTHENTICATED', 'Token de acesso inválido ou expirado.');
  }

  next();
}
