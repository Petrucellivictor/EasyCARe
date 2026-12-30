import { dbErrorMessage } from "@/lib/validation";

/** Erros do convite viajam na URL como código: o endereço nunca carrega o texto que a página mostra. */
const CODES: Record<string, string> = {
  "nao-encontrado": "INVITE_NOT_FOUND", usado: "INVITE_USED", expirado: "INVITE_EXPIRED",
  "outro-email": "INVITE_EMAIL_MISMATCH", "limite-de-pessoas": "PLAN_MEMBER_LIMIT",
};
export function inviteErrorCode(dbMessage: string | undefined): string {
  return Object.entries(CODES).find(([, db]) => dbMessage?.includes(db))?.[0] ?? "falha";
}
export function inviteErrorText(code: string | undefined): string | null {
  if (!code) return null;
  return Object.hasOwn(CODES, code) ? dbErrorMessage(CODES[code]) : "Não foi possível aceitar o convite. Tente de novo.";
}
