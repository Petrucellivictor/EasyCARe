import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['./tests/setupEnv.ts'],
    // Todos os testes de integração compartilham o mesmo banco real (easycare_test) e cada
    // arquivo trunca as tabelas no beforeEach — rodar arquivos em paralelo causa
    // truncamento cruzado entre eles. Mantido sequencial até haver isolamento por schema/transação.
    fileParallelism: false,
  },
});
