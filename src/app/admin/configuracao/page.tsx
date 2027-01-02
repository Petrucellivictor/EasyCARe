import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth";
import { Card, Notice, PageHeader } from "@/components/ui/primitives";
import { nowMs, plural } from "@/lib/format";
import { readLastRun } from "@/lib/job-runs";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkEnv, checkRemote, STATUS_TEXT, type CheckStatus } from "@/lib/setup/checks.mjs";

export const metadata: Metadata = { title: "Configuração" };

const TONE: Record<CheckStatus, string> = { ok: "text-status-ok-ink", warn: "text-status-soon-ink", fail: "text-status-overdue-ink", off: "text-slate-600" };

/** O mesmo que `npm run verificar`, com as variáveis do servidor no ar. Mostra situação, nunca o valor de uma chave. */
export default async function AdminSetup() {
  await requireStaff(["super_admin"]);
  // Só as que o app usa: o ambiente do servidor não vai inteiro para a verificação.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(NEXT_PUBLIC_|SUPABASE_SECRET_KEY$|CRON_SECRET$|DATA_ENCRYPTION_KEY$|RESEND_|EMAIL_FROM$|VAPID_|ASAAS_|ANTHROPIC_API_KEY$)/.test(k)));
  const production = process.env.VERCEL_ENV ? process.env.VERCEL_ENV === "production" : !/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(env.NEXT_PUBLIC_APP_URL ?? "http://localhost");
  const items = [...checkEnv(env, { production }), ...(await checkRemote(env, { production })), await readLastRun(createAdminClient, nowMs())];
  const fails = items.filter((i) => i.status === "fail").length;
  return (
    <>
      <PageHeader title="Configuração" description="O que está pronto e o que falta neste servidor. Nenhuma chave aparece aqui. O passo a passo está em docs/PUBLICAR.md." />
      <div className="mb-5">{fails > 0
        ? <Notice tone="error"><span className="num">{fails}</span> {plural(fails, "item precisa", "itens precisam")} de correção.</Notice>
        : <Notice tone="success">Nada obrigatório faltando.</Notice>}</div>
      <Card className="divide-y divide-slate-200">
        {[...new Set(items.map((i) => i.group))].map((g) => (
          <section key={g} className="p-5 sm:px-6">
            <h2 className="mb-1 text-[22px] font-bold">{g}</h2>
            <ul className="divide-y divide-slate-200 text-[15px]">
              {items.filter((i) => i.group === g).map((i) => (
                <li key={i.label} className="grid gap-1 py-3 sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-4">
                  <span className={`font-semibold ${TONE[i.status]}`}>{STATUS_TEXT[i.status]}</span>
                  <div className="min-w-0"><p className="font-medium break-words">{i.label}</p><p className="break-words text-slate-600">{i.detail}</p>
                    {i.fix && i.status !== "ok" && <p className="mt-1 break-words text-slate-600"><strong className="font-semibold text-slate-800">O que fazer:</strong> {i.fix}</p>}</div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </Card>
    </>
  );
}
