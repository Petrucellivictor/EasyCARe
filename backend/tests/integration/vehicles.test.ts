import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { pool } from '../../src/config/db.js';
import { body, type ApiErrorBody, type ApiSuccessBody } from '../helpers/apiBody.js';
import { resetDb } from '../helpers/resetDb.js';
import { registerShopStaff, registerVehicleOwner } from '../helpers/registerUser.js';

interface VehicleData {
  id: string;
  vehicle_type: string;
  brand: string;
  model: string;
  year: number;
  current_km: number;
}

const app = createApp();

const validVehiclePayload = {
  vehicle_type: 'car',
  brand: 'Toyota',
  model: 'Corolla',
  year: 2022,
  fuel_type: 'flex',
  transmission_type: 'automatic',
  current_km: 15000,
};

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await pool.end();
});

describe('POST /api/v1/vehicles', () => {
  it('cadastra um veículo para o proprietário autenticado', async () => {
    const token = await registerVehicleOwner(app);

    const response = await request(app)
      .post('/api/v1/vehicles')
      .set('Authorization', `Bearer ${token}`)
      .send(validVehiclePayload);

    expect(response.status).toBe(201);
    const vehicle = body<ApiSuccessBody<VehicleData>>(response).data;
    expect(vehicle.brand).toBe('Toyota');
    expect(vehicle.current_km).toBe(15000);
  });

  it('rejeita cadastro por usuário de oficina', async () => {
    const token = await registerShopStaff(app);

    const response = await request(app)
      .post('/api/v1/vehicles')
      .set('Authorization', `Bearer ${token}`)
      .send(validVehiclePayload);

    expect(response.status).toBe(403);
    expect(body<ApiErrorBody>(response).error.code).toBe('FORBIDDEN');
  });

  it('rejeita payload sem campo obrigatório', async () => {
    const token = await registerVehicleOwner(app);
    const { brand: _brand, ...incomplete } = validVehiclePayload;

    const response = await request(app)
      .post('/api/v1/vehicles')
      .set('Authorization', `Bearer ${token}`)
      .send(incomplete);

    expect(response.status).toBe(400);
    expect(body<ApiErrorBody>(response).error.code).toBe('VALIDATION_ERROR');
  });

  it('rejeita requisição sem token', async () => {
    const response = await request(app).post('/api/v1/vehicles').send(validVehiclePayload);

    expect(response.status).toBe(401);
    expect(body<ApiErrorBody>(response).error.code).toBe('UNAUTHENTICATED');
  });
});

describe('GET /api/v1/vehicles', () => {
  it('lista apenas os veículos do proprietário autenticado', async () => {
    const tokenA = await registerVehicleOwner(app);
    const tokenB = await registerVehicleOwner(app);

    await request(app)
      .post('/api/v1/vehicles')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(validVehiclePayload);
    await request(app)
      .post('/api/v1/vehicles')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ ...validVehiclePayload, brand: 'Honda' });

    const responseA = await request(app)
      .get('/api/v1/vehicles')
      .set('Authorization', `Bearer ${tokenA}`);

    const vehiclesA = body<ApiSuccessBody<VehicleData[]>>(responseA).data;
    expect(vehiclesA).toHaveLength(1);
    expect(vehiclesA[0]?.brand).toBe('Toyota');
  });
});

describe('GET /api/v1/vehicles/:id e PATCH /api/v1/vehicles/:id', () => {
  async function createVehicleAs(token: string): Promise<VehicleData> {
    const response = await request(app)
      .post('/api/v1/vehicles')
      .set('Authorization', `Bearer ${token}`)
      .send(validVehiclePayload);
    return body<ApiSuccessBody<VehicleData>>(response).data;
  }

  it('permite que o proprietário veja e edite o próprio veículo', async () => {
    const token = await registerVehicleOwner(app);
    const vehicle = await createVehicleAs(token);

    const getResponse = await request(app)
      .get(`/api/v1/vehicles/${vehicle.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(getResponse.status).toBe(200);

    const patchResponse = await request(app)
      .patch(`/api/v1/vehicles/${vehicle.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ current_km: 20000 });

    expect(patchResponse.status).toBe(200);
    expect(body<ApiSuccessBody<VehicleData>>(patchResponse).data.current_km).toBe(20000);
  });

  it('bloqueia acesso de leitura ao veículo de outro proprietário', async () => {
    const ownerToken = await registerVehicleOwner(app);
    const otherOwnerToken = await registerVehicleOwner(app);
    const vehicle = await createVehicleAs(ownerToken);

    const response = await request(app)
      .get(`/api/v1/vehicles/${vehicle.id}`)
      .set('Authorization', `Bearer ${otherOwnerToken}`);

    expect(response.status).toBe(403);
    expect(body<ApiErrorBody>(response).error.code).toBe('FORBIDDEN');
  });

  it('bloqueia edição do veículo de outro proprietário', async () => {
    const ownerToken = await registerVehicleOwner(app);
    const otherOwnerToken = await registerVehicleOwner(app);
    const vehicle = await createVehicleAs(ownerToken);

    const response = await request(app)
      .patch(`/api/v1/vehicles/${vehicle.id}`)
      .set('Authorization', `Bearer ${otherOwnerToken}`)
      .send({ current_km: 999 });

    expect(response.status).toBe(403);
    expect(body<ApiErrorBody>(response).error.code).toBe('FORBIDDEN');
  });
});
