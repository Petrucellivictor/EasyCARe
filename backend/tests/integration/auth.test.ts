import type { Response as SupertestResponse } from 'supertest';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { pool } from '../../src/config/db.js';
import { resetDb } from '../helpers/resetDb.js';

interface SessionBody {
  data: { access_token: string; expires_in: number };
}

interface CurrentUserBody {
  data: { id: string; email: string; role: string; full_name: string };
}

interface ErrorBody {
  error: { code: string; message: string };
}

function sessionBody(response: SupertestResponse): SessionBody {
  return response.body as SessionBody;
}

function currentUserBody(response: SupertestResponse): CurrentUserBody {
  return response.body as CurrentUserBody;
}

function errorBody(response: SupertestResponse): ErrorBody {
  return response.body as ErrorBody;
}

const app = createApp();

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await pool.end();
});

describe('POST /api/v1/auth/register', () => {
  it('cadastra um proprietário e retorna sessão', async () => {
    const response = await request(app).post('/api/v1/auth/register').send({
      email: 'dona.carro@example.com',
      password: 'senha-forte-123',
      role: 'vehicle_owner',
      full_name: 'Maria Oliveira',
    });

    expect(response.status).toBe(201);
    expect(sessionBody(response).data.access_token).toBeTypeOf('string');
    expect(sessionBody(response).data.expires_in).toBe(15 * 60);
    expect(response.headers['set-cookie']?.[0]).toContain('refresh_token=');
  });

  it('cadastra uma oficina (cria repair_shop e vínculo owner)', async () => {
    const response = await request(app).post('/api/v1/auth/register').send({
      email: 'oficina@example.com',
      password: 'senha-forte-123',
      role: 'shop_staff',
      full_name: 'João Mecânico',
      shop_name: 'Oficina do João',
    });

    expect(response.status).toBe(201);
    expect(sessionBody(response).data.access_token).toBeTypeOf('string');
  });

  it('rejeita cadastro de oficina sem shop_name', async () => {
    const response = await request(app).post('/api/v1/auth/register').send({
      email: 'oficina-sem-nome@example.com',
      password: 'senha-forte-123',
      role: 'shop_staff',
      full_name: 'João Mecânico',
    });

    expect(response.status).toBe(400);
    expect(errorBody(response).error.code).toBe('VALIDATION_ERROR');
  });

  it('rejeita e-mail duplicado', async () => {
    const payload = {
      email: 'duplicado@example.com',
      password: 'senha-forte-123',
      role: 'vehicle_owner' as const,
      full_name: 'Primeiro Cadastro',
    };

    await request(app).post('/api/v1/auth/register').send(payload);
    const response = await request(app).post('/api/v1/auth/register').send(payload);

    expect(response.status).toBe(409);
    expect(errorBody(response).error.code).toBe('EMAIL_ALREADY_EXISTS');
  });
});

describe('POST /api/v1/auth/login', () => {
  const credentials = {
    email: 'login-teste@example.com',
    password: 'senha-forte-123',
  };

  beforeEach(async () => {
    await request(app)
      .post('/api/v1/auth/register')
      .send({ ...credentials, role: 'vehicle_owner', full_name: 'Usuário de Teste' });
  });

  it('autentica com credenciais corretas', async () => {
    const response = await request(app).post('/api/v1/auth/login').send(credentials);

    expect(response.status).toBe(200);
    expect(sessionBody(response).data.access_token).toBeTypeOf('string');
  });

  it('rejeita senha incorreta', async () => {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ ...credentials, password: 'senha-errada' });

    expect(response.status).toBe(401);
    expect(errorBody(response).error.code).toBe('INVALID_CREDENTIALS');
  });

  it('rejeita e-mail inexistente', async () => {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'nao-existe@example.com', password: 'qualquer-coisa' });

    expect(response.status).toBe(401);
    expect(errorBody(response).error.code).toBe('INVALID_CREDENTIALS');
  });
});

describe('GET /api/v1/auth/me', () => {
  it('rejeita requisição sem token', async () => {
    const response = await request(app).get('/api/v1/auth/me');

    expect(response.status).toBe(401);
    expect(errorBody(response).error.code).toBe('UNAUTHENTICATED');
  });

  it('retorna o usuário autenticado com token válido', async () => {
    const registerResponse = await request(app).post('/api/v1/auth/register').send({
      email: 'perfil@example.com',
      password: 'senha-forte-123',
      role: 'vehicle_owner',
      full_name: 'Perfil de Teste',
    });

    const accessToken = sessionBody(registerResponse).data.access_token;

    const response = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(response.status).toBe(200);
    expect(currentUserBody(response).data).toMatchObject({
      email: 'perfil@example.com',
      role: 'vehicle_owner',
      full_name: 'Perfil de Teste',
    });
  });
});

describe('sessão: refresh e logout', () => {
  it('renova o access token usando o cookie de refresh e o invalida no logout', async () => {
    const agent = request.agent(app);

    await agent.post('/api/v1/auth/register').send({
      email: 'sessao@example.com',
      password: 'senha-forte-123',
      role: 'vehicle_owner',
      full_name: 'Sessão de Teste',
    });

    const refreshResponse = await agent.post('/api/v1/auth/refresh').send();
    expect(refreshResponse.status).toBe(200);
    expect(sessionBody(refreshResponse).data.access_token).toBeTypeOf('string');

    const logoutResponse = await agent.post('/api/v1/auth/logout').send();
    expect(logoutResponse.status).toBe(200);

    const refreshAfterLogout = await agent.post('/api/v1/auth/refresh').send();
    expect(refreshAfterLogout.status).toBe(401);
    expect(errorBody(refreshAfterLogout).error.code).toBe('UNAUTHENTICATED');
  });
});
