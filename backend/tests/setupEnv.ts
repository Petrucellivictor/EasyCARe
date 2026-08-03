import dotenv from 'dotenv';
import path from 'node:path';

process.env.NODE_ENV = 'test';

dotenv.config({ path: path.resolve(import.meta.dirname, '../.env') });

if (process.env.DATABASE_URL) {
  process.env.DATABASE_URL = process.env.DATABASE_URL.replace(/\/[^/]+$/, '/easycare_test');
}
