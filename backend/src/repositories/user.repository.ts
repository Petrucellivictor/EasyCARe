import { query, type Queryable } from '../config/db.js';
import type { UserRole } from '../types/auth.types.js';

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  role: UserRole;
  created_at: Date;
  updated_at: Date;
}

export async function findUserByEmail(db: Queryable, email: string): Promise<UserRow | undefined> {
  const rows = await query<UserRow>(db, 'SELECT * FROM users WHERE email = $1', [email]);
  return rows[0];
}

export async function findUserById(db: Queryable, id: string): Promise<UserRow | undefined> {
  const rows = await query<UserRow>(db, 'SELECT * FROM users WHERE id = $1', [id]);
  return rows[0];
}

export async function createUser(
  db: Queryable,
  input: { email: string; passwordHash: string; role: UserRole },
): Promise<UserRow> {
  const rows = await query<UserRow>(
    db,
    'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING *',
    [input.email, input.passwordHash, input.role],
  );
  const user = rows[0];
  if (!user) throw new Error('Falha ao criar usuário.');
  return user;
}
