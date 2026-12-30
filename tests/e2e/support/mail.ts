import { expect } from "@playwright/test";
import { required } from "./env";

/** Código de 6 dígitos do e-mail de confirmação de identidade. */
export async function codeFromEmail(to: string): Promise<string> {
  let code = "";
  await expect(async () => {
    const list = (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json()) as { messages: Summary[] };
    expect(list.messages.length, `e-mail para ${to}`).toBeGreaterThan(0);
    const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${list.messages[0].ID}`)).json()) as { Text: string };
    code = /\b(\d{6})\b/.exec(msg.Text)?.[1] ?? "";
    expect(code).not.toBe("");
  }).toPass({ timeout: 15_000 });
  return code;
}

const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
interface Summary { ID: string }

/**
 * Espera o e-mail chegar no Mailpit e devolve o link de ação.
 * O link que já aponta para /auth/confirm é aberto no endereço dos testes, porque
 * o modelo pode usar a Site URL do config.toml, que é a porta 3000.
 */
export async function linkFromEmail(to: string, subject: RegExp): Promise<string> {
  let link = "";
  await expect(async () => {
    const list = (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json()) as { messages: (Summary & { Subject: string })[] };
    const found = list.messages.find((m) => subject.test(m.Subject));
    expect(found, `e-mail para ${to}`).toBeTruthy();
    const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${found!.ID}`)).json()) as { HTML: string };
    link = /href="([^"]*(?:\/auth\/confirm|\/verify)[^"]*)"/.exec(msg.HTML)?.[1]?.replace(/&amp;/g, "&") ?? "";
    expect(link, "link de confirmação no e-mail").not.toBe("");
  }).toPass({ timeout: 15_000 });
  const url = new URL(link);
  return url.pathname === "/auth/confirm" ? new URL(url.pathname + url.search, required("NEXT_PUBLIC_APP_URL")).toString() : link;
}
