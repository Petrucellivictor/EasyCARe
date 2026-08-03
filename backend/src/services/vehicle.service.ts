import { pool } from '../config/db.js';
import { findVehicleOwnerByUserId } from '../repositories/vehicleOwner.repository.js';
import {
  createVehicle as createVehicleRow,
  findVehicleById,
  findVehiclesByOwnerId,
  updateVehicle as updateVehicleRow,
  type VehicleRow,
} from '../repositories/vehicle.repository.js';
import { ApiError } from '../types/api.types.js';
import type { AccessTokenPayload } from '../types/auth.types.js';
import type { CreateVehicleInput, UpdateVehicleInput } from '../types/vehicle.types.js';

const FORBIDDEN_MESSAGE = 'Você não tem acesso a este veículo.';

async function requireVehicleOwnerId(user: AccessTokenPayload): Promise<string> {
  if (user.role !== 'vehicle_owner') {
    throw new ApiError(403, 'FORBIDDEN', 'Apenas proprietários de veículo podem realizar esta ação.');
  }

  const owner = await findVehicleOwnerByUserId(pool, user.sub);
  if (!owner) {
    throw new ApiError(403, 'FORBIDDEN', 'Apenas proprietários de veículo podem realizar esta ação.');
  }

  return owner.id;
}

export async function createVehicle(
  user: AccessTokenPayload,
  input: CreateVehicleInput,
): Promise<VehicleRow> {
  const vehicleOwnerId = await requireVehicleOwnerId(user);
  return createVehicleRow(pool, vehicleOwnerId, input);
}

export async function listVehicles(user: AccessTokenPayload): Promise<VehicleRow[]> {
  const vehicleOwnerId = await requireVehicleOwnerId(user);
  return findVehiclesByOwnerId(pool, vehicleOwnerId);
}

export async function getVehicle(user: AccessTokenPayload, vehicleId: string): Promise<VehicleRow> {
  const vehicleOwnerId = await requireVehicleOwnerId(user);
  const vehicle = await findVehicleById(pool, vehicleId);

  if (!vehicle || vehicle.vehicle_owner_id !== vehicleOwnerId) {
    throw new ApiError(403, 'FORBIDDEN', FORBIDDEN_MESSAGE);
  }

  return vehicle;
}

export async function updateVehicle(
  user: AccessTokenPayload,
  vehicleId: string,
  input: UpdateVehicleInput,
): Promise<VehicleRow> {
  await getVehicle(user, vehicleId);

  const updated = await updateVehicleRow(pool, vehicleId, input);
  if (!updated) {
    throw new ApiError(403, 'FORBIDDEN', FORBIDDEN_MESSAGE);
  }

  return updated;
}
