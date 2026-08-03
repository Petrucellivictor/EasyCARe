import request from 'supertest';
import type { Express } from 'express';
import { body, type ApiSuccessBody } from './apiBody.js';

interface SessionData {
  access_token: string;
  expires_in: number;
}

function randomEmail(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2)}@example.com`;
}

export async function registerVehicleOwner(
  app: Express,
  overrides: Partial<{ email: string; password: string; full_name: string }> = {},
): Promise<string> {
  const response = await request(app).post('/api/v1/auth/register').send({
    email: overrides.email ?? randomEmail('owner'),
    password: overrides.password ?? 'senha-forte-123',
    role: 'vehicle_owner',
    full_name: overrides.full_name ?? 'Proprietário Teste',
  });

  return body<ApiSuccessBody<SessionData>>(response).data.access_token;
}

export async function registerShopStaff(
  app: Express,
  overrides: Partial<{ email: string; password: string; full_name: string; shop_name: string }> = {},
): Promise<string> {
  const response = await request(app).post('/api/v1/auth/register').send({
    email: overrides.email ?? randomEmail('shop'),
    password: overrides.password ?? 'senha-forte-123',
    role: 'shop_staff',
    full_name: overrides.full_name ?? 'Atendente Teste',
    shop_name: overrides.shop_name ?? 'Oficina Teste',
  });

  return body<ApiSuccessBody<SessionData>>(response).data.access_token;
}
