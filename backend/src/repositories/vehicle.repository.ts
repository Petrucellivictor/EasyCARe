import { query, type Queryable } from '../config/db.js';
import type { CreateVehicleInput, UpdateVehicleInput } from '../types/vehicle.types.js';

export interface VehicleRow {
  id: string;
  vehicle_owner_id: string;
  vehicle_type: string;
  brand: string;
  model: string;
  year: number;
  fuel_type: string;
  transmission_type: string;
  engine: string | null;
  current_km: number;
  avg_weekly_km: number | null;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
}

export async function createVehicle(
  db: Queryable,
  vehicleOwnerId: string,
  input: CreateVehicleInput,
): Promise<VehicleRow> {
  const rows = await query<VehicleRow>(
    db,
    `INSERT INTO vehicles
       (vehicle_owner_id, vehicle_type, brand, model, year, fuel_type, transmission_type, engine, current_km, avg_weekly_km)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING *`,
    [
      vehicleOwnerId,
      input.vehicle_type,
      input.brand,
      input.model,
      input.year,
      input.fuel_type,
      input.transmission_type,
      input.engine ?? null,
      input.current_km,
      input.avg_weekly_km ?? null,
    ],
  );
  const vehicle = rows[0];
  if (!vehicle) throw new Error('Falha ao criar veículo.');
  return vehicle;
}

export async function findVehiclesByOwnerId(db: Queryable, vehicleOwnerId: string): Promise<VehicleRow[]> {
  return query<VehicleRow>(
    db,
    'SELECT * FROM vehicles WHERE vehicle_owner_id = $1 AND deleted_at IS NULL ORDER BY created_at DESC',
    [vehicleOwnerId],
  );
}

export async function findVehicleById(db: Queryable, id: string): Promise<VehicleRow | undefined> {
  const rows = await query<VehicleRow>(
    db,
    'SELECT * FROM vehicles WHERE id = $1 AND deleted_at IS NULL',
    [id],
  );
  return rows[0];
}

export async function updateVehicle(
  db: Queryable,
  id: string,
  input: UpdateVehicleInput,
): Promise<VehicleRow | undefined> {
  const entries = Object.entries(input).filter(([, value]) => value !== undefined);
  if (entries.length === 0) {
    return findVehicleById(db, id);
  }

  const setClauses = entries.map(([key], index) => `${key} = $${index + 2}`);
  const values = entries.map(([, value]) => value);

  const rows = await query<VehicleRow>(
    db,
    `UPDATE vehicles SET ${setClauses.join(', ')} WHERE id = $1 AND deleted_at IS NULL RETURNING *`,
    [id, ...values],
  );
  return rows[0];
}
