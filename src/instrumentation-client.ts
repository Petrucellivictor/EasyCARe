import { config } from "zod/v4/core";

/**
 * Sem isto, o zod testa no navegador se pode gerar código (`new Function`). A política
 * de conteúdo bloqueia o teste e o registra como violação, embora nada quebre.
 */
config({ jitless: true });
