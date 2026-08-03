import { query, type Queryable } from '../config/db.js';
import type { ShopStaffRole } from '../types/auth.types.js';

export interface ShopStaffRow {
  id: string;
  user_id: string;
  repair_shop_id: string;
  full_name: string;
  role: ShopStaffRole;
  created_at: Date;
  updated_at: Date;
}

export async function createShopStaff(
  db: Queryable,
  input: { userId: string; repairShopId: string; fullName: string; role: ShopStaffRole },
): Promise<ShopStaffRow> {
  const rows = await query<ShopStaffRow>(
    db,
    `INSERT INTO shop_staff (user_id, repair_shop_id, full_name, role)
     VALUES ($1, $2, $3, $4) RETURNING *`,
    [input.userId, input.repairShopId, input.fullName, input.role],
  );
  const staff = rows[0];
  if (!staff) throw new Error('Falha ao criar vínculo de equipe.');
  return staff;
}

export async function findShopStaffByUserId(
  db: Queryable,
  userId: string,
): Promise<ShopStaffRow | undefined> {
  const rows = await query<ShopStaffRow>(db, 'SELECT * FROM shop_staff WHERE user_id = $1', [userId]);
  return rows[0];
}
