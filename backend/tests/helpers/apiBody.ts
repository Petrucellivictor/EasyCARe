import type { Response as SupertestResponse } from 'supertest';

export function body<T>(response: SupertestResponse): T {
  return response.body as T;
}

export interface ApiSuccessBody<T> {
  data: T;
}

export interface ApiErrorBody {
  error: { code: string; message: string };
}
