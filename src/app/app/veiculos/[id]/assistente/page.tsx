import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Store } from "lucide-react";
import { getContext } from "@/lib/auth";
import { getVehicleOr404 } from "@/lib/vehicles";
import { Card, LinkButton, Notice, PageHeader } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { AssistantForm } from "@/components/fleet/AssistantForm";
import { ConfirmForm } from "@/components/fleet/ConfirmForm";
import { DiagnosisView, SafetyNotice } from "@/components/fleet/DiagnosisView";
import { alertByKey } from "@/lib/ai/safety";
import { diagnosisSchema, URGENCY_LABEL } from "@/lib/ai/schema";
import { integrations } from "@/lib/env";
import { vehicleAccess } from "@/lib/telemetry/access";
import { formatDateTime, todayIso, vehicleLabel } from "@/lib/format";
import { askAssistant, deleteConsultation, setAiConsent } from "./actions";

export const metadata: Metadata = { title: "Assistente de sintomas" };
export const maxDuration = 120; // até duas tentativas de 50 s

export default async function AssistantPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getContext();
  const v = await getVehicleOr404(ctx.supabase, id);
  const [access, consentRes, limitRes, usageRes, historyRes] = await Promise.all([
    vehicleAccess(ctx.supabase, v.id), ctx.supabase.rpc("ai_consented"), ctx.supabase.rpc("ai_daily_limit"),
    ctx.supabase.from("ai_usage_daily").select("used").eq("org_id", v.org_id).eq("day", todayIso()).maybeSingle(),
    ctx.supabase.from("ai_consultations").select("id, user_id, symptom, alerts, answer, created_at, profiles:user_id(full_name)").eq("vehicle_id", v.id).order("created_at", { ascending: false }).limit(20),
  ]);
  const on = integrations.ai;
  const consented = consentRes.data === true;
  const log = access.log && !v.archived_at;
  const remaining = Math.max(0, Number(limitRes.data ?? 0) - Number((usageRes.data as { used: number } | null)?.used ?? 0));
  const history = (historyRes.data ?? []) as unknown as { id: string; user_id: string | null; symptom: string; alerts: string[]; answer: unknown; created_at: string; profiles: { full_name: string | null } | null }[];
  const admin = ctx.role === "owner" || ctx.role === "admin";

  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/app/veiculos/${v.id}`} className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-sm text-slate-600 hover:text-ink"><ArrowLeft className="size-4" aria-hidden /> {vehicleLabel(v)}</Link>
      <PageHeader title="Assistente de sintomas" description="Descreva o que o veículo está fazendo e chegue à oficina sabendo o que perguntar. Não é diagnóstico: só a inspeção de um mecânico confirma a causa." />
      <div className="space-y-6">
        {!on && <Notice tone="warn">O assistente de inteligência artificial não está configurado neste sistema. O aviso de segurança abaixo funciona mesmo assim, porque não depende dele.</Notice>}
        {!log ? <Notice>{v.archived_at ? "Este veículo está arquivado." : "Seu acesso a este veículo permite ler as consultas, mas não fazer novas."}</Notice>
          : on && !consented ? (
            <Card className="p-5 sm:p-6">
              <h2 className="text-lg font-bold">Antes de começar</h2>
              <div className="mt-3 space-y-3 text-[15px] text-slate-600">
                <p>As respostas são geradas pelo Claude, da Anthropic, uma empresa dos Estados Unidos. Para isso, enviamos a ela:</p>
                <ul className="list-disc space-y-1 pl-5 marker:text-accent-500"><li>o texto que você escrever;</li><li>marca, modelo, ano, motor, combustível e quilometragem do veículo;</li><li>títulos, datas e quilometragem dos últimos serviços.</li></ul>
                <p>Não enviamos fotos, documentos nem os dados do seu cadastro. Se você escrever nomes, telefone, endereço, e-mail, CPF, RENAVAM ou placa, tentamos remover antes do envio, mas algo pode passar. Prefira não escrever dados pessoais. A Anthropic pode guardar os dados por um período limitado, conforme as regras dela. As perguntas e respostas ficam no histórico desta conta, e podem ser apagadas por quem perguntou ou por um administrador.</p>
              </div>
              <ActionForm action={setAiConsent.bind(null, v.id)} submitLabel="Autorizar e continuar" className="mt-5">
                <input type="hidden" name="granted" value="1" />
                <label className="flex min-h-11 items-start gap-3 text-sm font-medium"><input type="checkbox" name="consent" required className="mt-0.5 size-5 shrink-0 accent-[#1b4f8a]" /> Autorizo o envio desses dados para gerar a orientação</label>
              </ActionForm>
            </Card>
          ) : <AssistantForm action={on ? askAssistant.bind(null, v.id) : null} remaining={remaining} />}

        <Card className="flex flex-wrap items-center gap-4 p-5"><Store className="size-6 text-brand-700" aria-hidden /><p className="min-w-52 flex-1 text-sm text-slate-600">Quer uma avaliação de verdade? Encontre uma oficina e peça um agendamento.</p><LinkButton href="/app/oficinas" variant="secondary">Encontrar oficinas</LinkButton></Card>

        {(history.length > 0 || on) && (
          <section>
            <h2 className="mb-3 text-lg font-bold">Consultas anteriores</h2>
            {historyRes.error ? <Notice tone="error">Não foi possível carregar o histórico.</Notice> : history.length === 0 ? <p className="text-sm text-slate-500">As perguntas e respostas deste veículo ficam aqui.</p> : (
              <ul className="space-y-3">
                {history.map((h) => {
                  const d = diagnosisSchema.safeParse(h.answer);
                  return (
                    <li key={h.id}><Card className="px-5 py-2"><details>
                      <summary className="flex min-h-14 cursor-pointer flex-col justify-center py-2"><span className="line-clamp-2 font-semibold">{h.symptom}</span><span className="mt-0.5 text-xs text-slate-500">{formatDateTime(h.created_at)}{h.profiles?.full_name ? ` · ${h.profiles.full_name}` : ""}{d.success ? ` · ${URGENCY_LABEL[d.data.urgency]}` : ""}</span></summary>
                      <div className="space-y-5 border-t border-slate-200 py-4">
                        <SafetyNotice alerts={h.alerts.map(alertByKey).filter((a) => a !== null)} />
                        {d.success ? <DiagnosisView d={d.data} /> : <p className="text-sm text-slate-500">Resposta em formato antigo.</p>}
                        {(admin || h.user_id === ctx.user.id) && <ConfirmForm action={deleteConsultation.bind(null, v.id)} fields={{ id: h.id }} label="Apagar consulta" question="Apagar a pergunta e a resposta? Não dá para desfazer." confirm="Apagar" />}
                      </div>
                    </details></Card></li>
                  );
                })}
              </ul>
            )}
          </section>
        )}
        {consented && <div className="border-t border-slate-200 pt-4"><ConfirmForm action={setAiConsent.bind(null, v.id)} fields={{ granted: "0" }} label="Retirar minha autorização" question="Você não poderá fazer novas consultas até autorizar de novo. O histórico continua até ser apagado." confirm="Retirar autorização" /></div>}
      </div>
    </div>
  );
}
