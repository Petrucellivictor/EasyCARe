import type { NextFunction, Request, Response } from 'express';
import { ApiError, type ApiErrorBody } from '../types/api.types.js';

export function notFoundHandler(_req: Request, res: Response<ApiErrorBody>): void {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: 'Recurso não encontrado.' },
  });
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response<ApiErrorBody>,
  _next: NextFunction,
): void {
  if (err instanceof ApiError) {
    res.status(err.statusCode).json({
      error: { code: err.code, message: err.message, details: err.details },
    });
    return;
  }

  console.error(err);
  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Erro interno do servidor.' },
  });
}
