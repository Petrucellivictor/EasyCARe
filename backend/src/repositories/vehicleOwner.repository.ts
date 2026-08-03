import { query, type Queryable } from '../config/db.js';

export interface VehicleOwnerRow {
  id: string;
  user_id: string;
  full_name: string;
  created_at: Date;
  updated_at: Date;
}

export async function createVehicleOwner(
  db: Queryable,
  input: { userId: string; fullName: string },
): Promise<VehicleOwnerRow> {
  const rows = await query<VehicleOwnerRow>(
    db,
    'INSERT INTO vehicle_owners (user_id, full_name) VALUES ($1, $2) RETURNING *',
    [input.userId, input.fullName],
  );
  const owner = rows[0];
  if (!owner) throw new Error('Falha ao criar proprietário.');
  return owner;
}

export async function findVehicleOwnerByUserId(
  db: Queryable,
  userId: string,
): Promise<VehicleOwnerRow | undefined> {
  const rows = await query<VehicleOwnerRow>(db, 'SELECT * FROM vehicle_owners WHERE user_id = $1', [
    userId,
  ]);
  return rows[0];
}
