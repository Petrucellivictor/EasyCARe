import 'dotenv/config';
import runner from 'node-pg-migrate';

const target = process.argv[2] ?? 'up';
const useTestDb = process.argv.includes('--test');

const rawUrl = process.env.DATABASE_URL;
if (!rawUrl) {
  console.error('DATABASE_URL não definida (crie backend/.env a partir de backend/.env.example).');
  process.exit(1);
}

const databaseUrl = useTestDb ? rawUrl.replace(/\/[^/]+$/, '/easycare_test') : rawUrl;

await runner({
  databaseUrl,
  dir: 'src/migrations',
  migrationsTable: 'pgmigrations',
  direction: target === 'down' ? 'down' : 'up',
  count: target === 'down' ? 1 : Infinity,
  log: (message) => console.log(message),
});
