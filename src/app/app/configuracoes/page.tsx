import type { Metadata } from "next";
import { getContext } from "@/lib/auth";
import { env, integrations } from "@/lib/env";
import { ReadingOptions } from "@/components/theme/ReadingOptions";
import { Card, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { formatDate } from "@/lib/format";
import { CONSENT_LABEL, DSR_KIND_LABEL, DSR_STATUS_LABEL, ROLE_LABEL } from "@/lib/labels";
import { EXPORT_ERROR } from "@/lib/export-response";
import { mustData } from "@/lib/db-result";
import { ClearDrafts } from "@/components/chat/ClearDrafts";
import { requestDataSubject, saveNotificationPrefs, saveProfile, signOutEverywhere, signOutOthers } from "./actions";
import { MfaSection, PushSection } from "./Security";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Configurações" };

const isKey = <T extends object>(map: T, k: PropertyKey): k is keyof T => Object.hasOwn(map, k);

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ mfa?: string; erro?: string }> }) {
  const { mfa, erro } = single(await searchParams);
  const ctx = await getContext();
  const [prefsResult, consentsResult, requestsResult] = await Promise.all([
    ctx.supabase.from("notification_preferences").select("*").eq("user_id", ctx.user.id).maybeSingle(),
    ctx.supabase.from("consents").select("kind, version, granted, created_at").eq("user_id", ctx.user.id).order("created_at", { ascending: false }),
    ctx.supabase.from("data_subject_requests").select("id, kind, status, response, created_at, resolved_at").eq("user_id", ctx.user.id).order("created_at", { ascending: false }),
  ]);
  const prefs = mustData(prefsResult, "preferências de aviso");
  const consents = mustData(consentsResult, "consentimentos");
  const requests = (mustData(requestsResult, "pedidos de privacidade") ?? []) as { id: string; kind: string; status: string; response: string | null; created_at: string; resolved_at: string | null }[];
  const isStaff = (ctx.profile?.platform_role ?? "user") !== "user";
  return (
    <>
      <PageHeader title="Configurações" />
      {erro === "exportacao" && <div className="mb-6"><Notice tone="error">{EXPORT_ERROR}</Notice></div>}
      {isStaff && mfa === "obrigatoria" && <div className="mb-6"><Notice tone="warn">O painel administrativo exige a verificação em duas etapas. Ative abaixo, em Segurança, e depois abra o painel.</Notice></div>}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-4 font-bold">Perfil</h2>
          <ActionForm action={saveProfile} submitLabel="Salvar perfil">
            <Field label="Nome" htmlFor="full_name"><Input id="full_name" name="full_name" defaultValue={ctx.profile?.full_name ?? ""} required /></Field>
            <Field label="Telefone" htmlFor="phone"><Input id="phone" name="phone" defaultValue={ctx.profile?.phone ?? ""} /></Field>
            <p className="text-[13px] text-slate-500">E-mail: {ctx.user.email} · Conta: {ctx.org.name} ({ROLE_LABEL[ctx.role]})</p>
          </ActionForm>
        </Card>

        <Card className="p-5">
          <h2 className="mb-4 font-bold">Notificações</h2>
          <ActionForm action={saveNotificationPrefs} submitLabel="Salvar preferências">
            <fieldset className="text-sm">
              <legend className="mb-1 font-medium">Canais</legend>
              <label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked disabled className="size-4" /> No aplicativo (sempre ativo)</label>
              <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="email" defaultChecked={prefs?.email} className="size-4 shrink-0" /> <span>E-mail{!integrations.email && <span className="block text-[13px] text-slate-500">Ainda não disponível. Os avisos ficam no aplicativo.</span>}</span></label>
              <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="push" defaultChecked={prefs?.push} className="size-4 shrink-0" /> <span>Notificação no celular ou computador{!integrations.push && <span className="block text-[13px] text-slate-500">Ainda não disponível.</span>}</span></label>
              <label className="flex min-h-11 items-center gap-3 text-slate-500"><input type="checkbox" disabled className="size-4" /> WhatsApp (ainda não disponível)</label>
            </fieldset>
            <Field label="Avisar com quantos dias de antecedência" htmlFor="days_before" hint="Separe por vírgula. Padrão: 30, 20, 15, 7, 1, 0 (no dia).">
              <Input id="days_before" name="days_before" defaultValue={(prefs?.days_before ?? []).join(", ")} className="num" />
            </Field>
            <Field label="Avisar quando faltarem (km)" htmlFor="km_before" hint="Padrão: 1000, 500, 200. Jet skis e lanchas avisam sempre com 10, 5 e 2 horas de motor."><Input id="km_before" name="km_before" defaultValue={(prefs?.km_before ?? []).join(", ")} className="num" /></Field>
            <Field label="Após o vencimento, lembrar a cada (dias)" htmlFor="overdue_repeat_days"><Input id="overdue_repeat_days" name="overdue_repeat_days" defaultValue={prefs?.overdue_repeat_days ?? 7} className="num max-w-24" /></Field>
          </ActionForm>
          <div className="mt-5 border-t border-slate-200 pt-4"><h3 className="mb-2 text-sm font-medium">Notificações neste dispositivo</h3><PushSection vapidKey={env.vapidPublicKey ?? null} /></div>
        </Card>

        <Card id="acessibilidade" className="scroll-mt-24 p-5">
          <h2 className="mb-1 font-bold">Acessibilidade</h2>
          <p className="mb-4 text-sm text-slate-600">As escolhas valem neste aparelho e são aplicadas na hora.</p>
          <ReadingOptions />
        </Card>

        <Card className="p-5">
          <h2 className="mb-4 font-bold">Segurança</h2>
          <h3 className="mb-2 text-sm font-medium">Verificação em duas etapas</h3>
          <MfaSection isStaff={isStaff} />
          <h3 className="mt-6 mb-2 text-sm font-medium">Sessões</h3>
          <div className="flex flex-wrap gap-2">
            <ActionForm action={signOutOthers} submitLabel="Encerrar outras sessões" variant="secondary" />
            <ClearDrafts><ActionForm action={signOutEverywhere} submitLabel="Sair de todos os dispositivos" variant="danger" /></ClearDrafts>
          </div>
          <p className="mt-1 text-sm"><a href="/redefinir-senha" className="inline-flex min-h-11 items-center link">Alterar senha</a></p>
        </Card>

        <Card className="p-5">
          <h2 className="mb-1 font-bold">Privacidade e dados (LGPD)</h2>
          <p className="mb-4 text-sm text-slate-600">Seus documentos ficam em armazenamento privado e nunca são usados para treinar IA.</p>
          <a href="/api/me/export" className={buttonClass("secondary")}>Baixar meus dados (JSON)</a>
          <div id="solicitacoes" className="mt-5 scroll-mt-20 border-t border-slate-200 pt-4">
            <h3 className="mb-2 text-sm font-medium">Solicitações ao encarregado de dados</h3>
            <ActionForm action={requestDataSubject} submitLabel="Enviar solicitação" variant="secondary">
              <Field label="Tipo" htmlFor="kind"><Select id="kind" name="kind"><option value="access">Acesso aos dados</option><option value="correction">Correção</option><option value="portability">Portabilidade</option><option value="deletion">Exclusão da conta e dados</option></Select></Field>
              <Field label="Detalhes" htmlFor="details"><Textarea id="details" name="details" maxLength={2000} className="min-h-16" /></Field>
            </ActionForm>
            {requests.length > 0 && (
              <ul className="mt-4 space-y-3 text-[13px] text-slate-600">
                {requests.map((r) => (
                  <li key={r.id}>
                    <p>{formatDate(r.created_at)} · {isKey(DSR_KIND_LABEL, r.kind) ? DSR_KIND_LABEL[r.kind] : "Solicitação"} · {isKey(DSR_STATUS_LABEL, r.status) ? DSR_STATUS_LABEL[r.status] : "Em análise"}</p>
                    {r.response && (r.status === "completed" || r.status === "rejected") && (
                      <div className="mt-1.5 rounded-[10px] bg-slate-50 p-3 text-sm text-slate-700">
                        <p className="font-semibold">Resposta{r.resolved_at && <> em <span className="num">{formatDate(r.resolved_at)}</span></>}</p>
                        <p className="mt-1 break-words whitespace-pre-line">{r.response}</p>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="mt-5 border-t border-slate-200 pt-4">
            <h3 className="mb-2 text-sm font-medium">Consentimentos</h3>
            <ul className="space-y-1 text-[13px] text-slate-600">{(consents ?? []).map((c: { kind: string; version: string; granted: boolean; created_at: string }, i: number) => <li key={i}>{CONSENT_LABEL[c.kind] ?? "Outro consentimento"} · versão {c.version} · {c.granted ? "aceito" : "revogado"} em {formatDate(c.created_at)}</li>)}</ul>
          </div>
        </Card>
      </div>
    </>
  );
}
