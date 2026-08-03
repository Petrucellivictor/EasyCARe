export type UserRole = 'vehicle_owner' | 'shop_staff';

export interface RegisterInput {
  email: string;
  password: string;
  role: UserRole;
  full_name: string;
  shop_name?: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface SessionResponse {
  access_token: string;
  expires_in: number;
}

export interface CurrentUser {
  id: string;
  email: string;
  role: UserRole;
  full_name: string;
}
