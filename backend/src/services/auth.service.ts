import bcrypt from 'bcrypt';
import { pool, withTransaction } from '../config/db.js';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../config/jwt.js';
import { createUser, findUserByEmail, findUserById } from '../repositories/user.repository.js';
import { createVehicleOwner, findVehicleOwnerByUserId } from '../repositories/vehicleOwner.repository.js';
import { createRepairShop } from '../repositories/repairShop.repository.js';
import { createShopStaff, findShopStaffByUserId } from '../repositories/shopStaff.repository.js';
import { ApiError } from '../types/api.types.js';
import type { AuthSession, LoginInput, RegisterInput, UserRole } from '../types/auth.types.js';

const BCRYPT_ROUNDS = 12;

export async function register(input: RegisterInput): Promise<AuthSession> {
  const existing = await findUserByEmail(pool, input.email);
  if (existing) {
    throw new ApiError(409, 'EMAIL_ALREADY_EXISTS', 'Este e-mail já está cadastrado.');
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

  const user = await withTransaction(async (client) => {
    const createdUser = await createUser(client, {
      email: input.email,
      passwordHash,
      role: input.role,
    });

    if (input.role === 'vehicle_owner') {
      await createVehicleOwner(client, { userId: createdUser.id, fullName: input.full_name });
      return createdUser;
    }

    if (!input.shop_name) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'shop_name é obrigatório para cadastro de oficina.');
    }

    const shop = await createRepairShop(client, { name: input.shop_name });
    await createShopStaff(client, {
      userId: createdUser.id,
      repairShopId: shop.id,
      fullName: input.full_name,
      role: 'owner',
    });
    return createdUser;
  });

  return issueSession(user.id, user.role, input.full_name);
}

export async function login(input: LoginInput): Promise<AuthSession> {
  const user = await findUserByEmail(pool, input.email);
  if (!user) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'E-mail ou senha incorretos.');
  }

  const passwordMatches = await bcrypt.compare(input.password, user.password_hash);
  if (!passwordMatches) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'E-mail ou senha incorretos.');
  }

  const fullName = await getFullNameForUser(user.id, user.role);
  return issueSession(user.id, user.role, fullName);
}

export async function refresh(refreshToken: string): Promise<AuthSession> {
  let payload;
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch {
    throw new ApiError(401, 'UNAUTHENTICATED', 'Sessão expirada, faça login novamente.');
  }

  const user = await findUserById(pool, payload.sub);
  if (!user) {
    throw new ApiError(401, 'UNAUTHENTICATED', 'Sessão expirada, faça login novamente.');
  }

  const fullName = await getFullNameForUser(user.id, user.role);
  return issueSession(user.id, user.role, fullName);
}

export interface CurrentUser {
  id: string;
  email: string;
  role: UserRole;
  full_name: string;
}

export async function getCurrentUser(userId: string): Promise<CurrentUser> {
  const user = await findUserById(pool, userId);
  if (!user) {
    throw new ApiError(401, 'UNAUTHENTICATED', 'Sessão expirada, faça login novamente.');
  }

  const fullName = await getFullNameForUser(user.id, user.role);
  return { id: user.id, email: user.email, role: user.role, full_name: fullName };
}

async function getFullNameForUser(userId: string, role: UserRole): Promise<string> {
  if (role === 'vehicle_owner') {
    const owner = await findVehicleOwnerByUserId(pool, userId);
    return owner?.full_name ?? '';
  }

  const staff = await findShopStaffByUserId(pool, userId);
  return staff?.full_name ?? '';
}

function issueSession(userId: string, role: UserRole, fullName: string): AuthSession {
  const { token: accessToken, expiresIn } = signAccessToken({ sub: userId, role, fullName });
  const refreshToken = signRefreshToken(userId);
  return { accessToken, refreshToken, expiresIn };
}
