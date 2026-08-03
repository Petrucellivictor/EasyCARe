import { Router } from 'express';
import {
  createHandler,
  getHandler,
  listHandler,
  updateHandler,
} from '../controllers/vehicle.controller.js';
import { asyncHandler } from '../middlewares/asyncHandler.js';
import { requireAuth } from '../middlewares/auth.middleware.js';

export const vehicleRouter = Router();

vehicleRouter.use('/vehicles', requireAuth);

vehicleRouter.post('/vehicles', asyncHandler(createHandler));
vehicleRouter.get('/vehicles', asyncHandler(listHandler));
vehicleRouter.get('/vehicles/:id', asyncHandler(getHandler));
vehicleRouter.patch('/vehicles/:id', asyncHandler(updateHandler));
