import { query, type Queryable } from '../config/db.js';

export interface RepairShopRow {
  id: string;
  name: string;
  created_at: Date;
  updated_at: Date;
}

export async function createRepairShop(db: Queryable, input: { name: string }): Promise<RepairShopRow> {
  const rows = await query<RepairShopRow>(
    db,
    'INSERT INTO repair_shops (name) VALUES ($1) RETURNING *',
    [input.name],
  );
  const shop = rows[0];
  if (!shop) throw new Error('Falha ao criar oficina.');
  return shop;
}
