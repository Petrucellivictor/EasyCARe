import { Router } from 'express';
import {
  loginHandler,
  logoutHandler,
  meHandler,
  refreshHandler,
  registerHandler,
} from '../controllers/auth.controller.js';
import { asyncHandler } from '../middlewares/asyncHandler.js';
import { requireAuth } from '../middlewares/auth.middleware.js';

export const authRouter = Router();

authRouter.post('/auth/register', asyncHandler(registerHandler));
authRouter.post('/auth/login', asyncHandler(loginHandler));
authRouter.post('/auth/refresh', asyncHandler(refreshHandler));
authRouter.post('/auth/logout', logoutHandler);
authRouter.get('/auth/me', requireAuth, asyncHandler(meHandler));
