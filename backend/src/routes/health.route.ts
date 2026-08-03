import { Router, type Response } from 'express';
import type { ApiSuccess } from '../types/api.types.js';

export const healthRouter = Router();

interface HealthStatus {
  status: 'ok';
}

healthRouter.get('/health', (_req, res: Response<ApiSuccess<HealthStatus>>) => {
  res.json({ data: { status: 'ok' } });
});
