import { expect, type Page } from "@playwright/test";

/** Junta erros de console, exceções e respostas 5xx da própria aplicação. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(`${new URL(page.url()).pathname}: ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`${new URL(page.url()).pathname}: ${e.message}`));
  page.on("response", (r) => { if (r.status() >= 500) errors.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  return errors;
}

/** Abre a página e confirma que ela respondeu com conteúdo, sem tela de erro do Next. */
export async function openOk(page: Page, path: string) {
  const res = await page.goto(path);
  expect.soft(res?.status(), `status de ${path}`).toBeLessThan(400);
  await expect.soft(page.locator("h1").first(), `título em ${path}`).toBeVisible();
  await expect.soft(page.getByText(/Application error|This page couldn|Internal Server Error/i), `erro em ${path}`).toHaveCount(0);
}

export async function expectNoOverflow(page: Page, label = page.url()) {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect.soft(extra, `rolagem horizontal em ${label}`).toBeLessThanOrEqual(1);
}

/** PNG e PDF mínimos e válidos para envio de arquivos. */
export const PNG = { name: "foto.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") };
export const PDF = { name: "crlv.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n") };

/** Espera a página ficar interativa: o clique antes disso vira envio comum do formulário. */
export const hydrated = (page: Page) => expect.poll(() => page.evaluate(() => Object.keys(document.querySelector("main a, main button, form") ?? {}).some((k) => k.startsWith("__react")))).toBe(true);

/** Troca o tema como o seletor faz e espera as cores assentarem. Animação presa à rolagem ou sem fim não termina, então não conta. */
export async function setTheme(page: Page, theme: "light" | "dark") {
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
  await page.evaluate(async (t) => {
    document.documentElement.dataset.theme = t;
    // Cor herdada recomeça a transição nos filhos: espera até não sobrar nenhuma.
    for (let i = 0; i < 20; i++) {
      const ends = document.getAnimations().filter((a) => a.timeline === document.timeline && a.playState === "running" && a.effect?.getComputedTiming().iterations !== Infinity);
      if (!ends.length) break;
      await Promise.all(ends.map((a) => a.finished.catch(() => null)));
      await new Promise((r) => requestAnimationFrame(r));
    }
  }, theme);
}
