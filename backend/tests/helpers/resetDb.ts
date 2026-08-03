import { pool } from '../../src/config/db.js';

export async function resetDb(): Promise<void> {
  await pool.query(
    'TRUNCATE TABLE vehicles, shop_staff, repair_shops, vehicle_owners, users RESTART IDENTITY CASCADE',
  );
}
