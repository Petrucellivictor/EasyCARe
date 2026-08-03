import type { Request, Response } from 'express';
import * as vehicleService from '../services/vehicle.service.js';
import type { ApiSuccess } from '../types/api.types.js';
import { ApiError } from '../types/api.types.js';
import { createVehicleSchema, updateVehicleSchema } from '../types/vehicle.types.js';
import type { VehicleRow } from '../repositories/vehicle.repository.js';

function requireUser(req: Request) {
  if (!req.user) {
    throw new ApiError(401, 'UNAUTHENTICATED', 'Token de acesso ausente.');
  }
  return req.user;
}

export async function createHandler(
  req: Request,
  res: Response<ApiSuccess<VehicleRow>>,
): Promise<void> {
  const user = requireUser(req);
  const input = createVehicleSchema.parse(req.body);
  const vehicle = await vehicleService.createVehicle(user, input);
  res.status(201).json({ data: vehicle });
}

export async function listHandler(
  req: Request,
  res: Response<ApiSuccess<VehicleRow[]>>,
): Promise<void> {
  const user = requireUser(req);
  const vehicles = await vehicleService.listVehicles(user);
  res.json({ data: vehicles });
}

export async function getHandler(
  req: Request,
  res: Response<ApiSuccess<VehicleRow>>,
): Promise<void> {
  const user = requireUser(req);
  const vehicle = await vehicleService.getVehicle(user, req.params.id ?? '');
  res.json({ data: vehicle });
}

export async function updateHandler(
  req: Request,
  res: Response<ApiSuccess<VehicleRow>>,
): Promise<void> {
  const user = requireUser(req);
  const input = updateVehicleSchema.parse(req.body);
  const vehicle = await vehicleService.updateVehicle(user, req.params.id ?? '', input);
  res.json({ data: vehicle });
}
