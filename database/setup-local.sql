-- Setup do banco de desenvolvimento local do EasyCARe.
-- Rode este script como superusuário (ex: `psql -U postgres -f database/setup-local.sql`
-- ou copie/cole no pgAdmin). Troque 'uma_senha_forte_aqui' por uma senha sua.

CREATE ROLE easycare_app WITH LOGIN PASSWORD 'uma_senha_forte_aqui';

CREATE DATABASE easycare_dev OWNER easycare_app;
CREATE DATABASE easycare_test OWNER easycare_app;

-- Depois, preencha backend/.env (a partir de backend/.env.example) com:
-- DATABASE_URL=postgresql://easycare_app:uma_senha_forte_aqui@localhost:5432/easycare_dev
