/** Conversa que não existe: a resposta é uma lista vazia, mas passa pela rede, pela sessão e pelo banco. */
const PROBE = "/app/chat/mensagens?c=00000000-0000-4000-8000-000000000000";

export type Reach = "ok" | "refused" | "offline";

/**
 * O servidor responde agora? Conferir antes de `router.refresh()`: sem resposta, o Next troca a atualização por uma
 * navegação e a tela vira a página de erro do navegador. `navigator.onLine` só vê a placa de rede, não a internet.
 */
export async function reach(): Promise<Reach> {
  if (!navigator.onLine) return "offline";
  try {
    const res = await fetch(PROBE, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
    return res.ok && !res.redirected ? "ok" : "refused";
  } catch { return "offline"; }
}
