import "server-only";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashToken } from "@/lib/tokens";
import { API_ERRORS, isApiErrorCode, type ApiErrorCode } from "./errors";
import { KEY_FORMAT, type ApiScope } from "./keys";

export { isApiErrorCode };

export function apiError(code: ApiErrorCode, details?: Record<string, unknown>, headers: Record<string, string> = {}): Response {
  const [status, message] = API_ERRORS[code];
  return Response.json({ error: { code, message, ...(details ? { details } : {}) } }, {
    status,
    headers: { "Cache-Control": "no-store", ...(status === 401 ? { "WWW-Authenticate": "Bearer" } : {}), ...(status === 429 ? { "Retry-After": String(60 - new Date().getSeconds()) } : {}), ...headers },
  });
}

export function bearer(request: Request): string {
  const m = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "");
  return m?.[1] ?? "";
}

const authSchema = z.union([
  z.object({ ok: z.literal(true), key_id: z.string(), org_id: z.string(), limit: z.number(), remaining: z.number() }),
  z.object({ ok: z.literal(false), code: z.string(), limit: z.number().optional(), remaining: z.number().optional() }),
]);
export interface ApiContext { admin: ReturnType<typeof createAdminClient>; orgId: string; keyId: string }

/**
 * Autentica a chave e executa a rota. A chave secreta do Supabase só é usada
 * depois disso, e toda consulta filtra pela conta dona da chave (ctx.orgId).
 */
export async function withApiKey(request: Request, scope: ApiScope, handler: (ctx: ApiContext) => Promise<Response>): Promise<Response> {
  try {
    const key = bearer(request);
    if (!KEY_FORMAT.api.test(key)) return apiError("invalid_key");
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("api_authenticate", { p_hash: hashToken(key), p_scope: scope });
    const auth = authSchema.safeParse(data);
    if (error || !auth.success) return apiError("internal_error");
    const a = auth.data;
    const headers: Record<string, string> = a.limit != null ? { "X-RateLimit-Limit": String(a.limit), "X-RateLimit-Remaining": String(a.remaining ?? 0) } : {};
    if (!a.ok) return apiError(isApiErrorCode(a.code) ? a.code : "internal_error", undefined, headers);
    const res = await handler({ admin, orgId: a.org_id, keyId: a.key_id });
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (e) {
    console.error("[easycare] api v1", e instanceof Error ? e.message : e);
    return apiError("internal_error");
  }
}

const MAX_BODY = 8 * 1024;
export async function readJson<T>(request: Request, schema: z.ZodType<T>): Promise<{ data: T } | { response: Response }> {
  const text = Number(request.headers.get("content-length") ?? 0) > MAX_BODY ? null : await request.text();
  if (text === null || text.length > MAX_BODY) return { response: apiError("payload_too_large") };
  let json: unknown;
  try { json = JSON.parse(text); } catch { return { response: apiError("invalid_request", { body: "JSON inválido." }) }; }
  const p = schema.safeParse(json);
  if (!p.success) return { response: apiError("invalid_request", Object.fromEntries(p.error.issues.map((i) => [i.path.join(".") || "body", i.code === "unrecognized_keys" ? `Campo não reconhecido: ${i.keys.join(", ")}.` : i.message]))) };
  return { data: p.data };
}
