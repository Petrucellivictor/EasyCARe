import { Router } from 'express';
import { authRouter } from './auth.route.js';
import { healthRouter } from './health.route.js';

export const apiRouter = Router();

apiRouter.use(healthRouter);
apiRouter.use(authRouter);
