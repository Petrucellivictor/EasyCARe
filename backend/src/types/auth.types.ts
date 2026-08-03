import { z } from 'zod';

export const userRoleSchema = z.enum(['vehicle_owner', 'shop_staff']);
export type UserRole = z.infer<typeof userRoleSchema>;

export const shopStaffRoleSchema = z.enum(['owner', 'attendant', 'mechanic']);
export type ShopStaffRole = z.infer<typeof shopStaffRoleSchema>;

export const registerSchema = z
  .object({
    email: z.string().email('E-mail inválido'),
    password: z.string().min(8, 'A senha deve ter ao menos 8 caracteres'),
    role: userRoleSchema,
    full_name: z.string().min(1, 'Nome é obrigatório'),
    shop_name: z.string().min(1).optional(),
  })
  .refine((data) => data.role !== 'shop_staff' || Boolean(data.shop_name), {
    message: 'shop_name é obrigatório para cadastro de oficina',
    path: ['shop_name'],
  });
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().email('E-mail inválido'),
  password: z.string().min(1, 'Senha é obrigatória'),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const refreshCookieSchema = z.object({
  refresh_token: z.string(),
});

export const accessTokenPayloadSchema = z.object({
  sub: z.string().uuid(),
  role: userRoleSchema,
  fullName: z.string(),
});
export type AccessTokenPayload = z.infer<typeof accessTokenPayloadSchema>;

export const refreshTokenPayloadSchema = z.object({
  sub: z.string().uuid(),
});
export type RefreshTokenPayload = z.infer<typeof refreshTokenPayloadSchema>;

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}
