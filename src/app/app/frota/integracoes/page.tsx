import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BookOpen, KeyRound } from "lucide-react";
import { getContext } from "@/lib/auth";
import { Card, LinkButton, Notice, PageHeader } from "@/components/ui/primitives";
import { ConfirmForm } from "@/components/ui/ConfirmForm";
import { KeyForm } from "@/components/fleet/KeyForm";
import { UpgradePanel } from "@/components/fleet/Upgrade";
import { API_SCOPES, SCOPE_LABEL, type ApiScope } from "@/lib/api/keys";
import { hasFeature } from "@/lib/fleet/features";
import { SOURCE_KIND_LABEL, type DeviceKind } from "@/lib/telemetry/shared";
import { formatDate, formatDateTime, nowMs } from "@/lib/format";
import { vehicleName } from "@/lib/vehicle-name";
import { VehicleName } from "@/components/vehicle/VehicleName";
import { createKey, revokeKey } from "../actions";

export const metadata: Metadata = { title: "Integrações" };
interface Key { id: string; name: string; prefix: string; scopes: ApiScope[]; rate_limit: number; expires_at: string; last_used_at: string | null; created_at: string; revoked_at: string | null }
interface Source { id: string; vehicle_id: string; kind: DeviceKind | "phone_gps"; name: string | null; enabled: boolean; last_event_at: string | null; vehicles: { make_name: string; model_name: string; plate: string | null } | null }

export default async function IntegrationsPage() {
  const ctx = await getContext();
  if (ctx.role !== "owner" && ctx.role !== "admin") redirect("/app/frota");
  const api = hasFeature(ctx.plan, "api");
  const [keysRes, sourcesRes] = await Promise.all([
    ctx.supabase.from("org_api_keys").select("id, name, prefix, scopes, rate_limit, expires_at, last_used_at, created_at, revoked_at").eq("org_id", ctx.org.id).order("created_at", { ascending: false }).limit(50),
    ctx.supabase.from("telemetry_sources").select("id, vehicle_id, kind, name, enabled, last_event_at, vehicles(make_name, model_name, plate, hull_registration, vehicle_type)").eq("org_id", ctx.org.id).order("enabled", { ascending: false }).order("created_at", { ascending: false }).limit(200),
  ]);
  const keys = (keysRes.data ?? []) as Key[];
  const sources = (sourcesRes.data ?? []) as unknown as Source[];
  const now = nowMs();
  const state = (k: Key) => (k.revoked_at ? "Revogada" : Date.parse(k.expires_at) <= now ? "Expirada" : "Ativa");

  const keyList = (
    <Card className="p-5 sm:p-6">
      <h2 className="text-[22px] font-bold">Chaves da API</h2>
      {keysRes.error ? <div className="mt-3"><Notice tone="error">Não foi possível carregar as chaves.</Notice></div> : keys.length === 0 ? (
        <div className="mt-4 border-t border-slate-200 pt-5"><KeyRound className="mb-3 size-7 text-brand-700" aria-hidden /><p className="font-semibold">Nenhuma chave criada</p><p className="mt-1 text-[15px] text-slate-600">Crie uma chave para cada sistema. Assim você revoga uma sem parar as outras.</p></div>
      ) : (
        <ul className="mt-2 divide-y divide-slate-200">
          {keys.map((k) => {
            const s = state(k);
            return (
              <li key={k.id} className={`flex flex-wrap items-start justify-between gap-3 py-4 ${s === "Ativa" ? "" : "text-slate-600"}`}>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">{k.name}<span className={`rounded-full px-2 py-0.5 text-[13px] ${s === "Ativa" ? "bg-status-ok/12 text-status-ok-ink" : "bg-slate-100 text-slate-600"}`}>{s}</span></p>
                  <p className="num mt-1 text-[13px] break-all text-slate-600">{k.prefix}…</p>
                  <p className="mt-1.5 text-[15px] text-slate-600">{k.scopes.map((x) => SCOPE_LABEL[x]).join(" · ")}</p>
                  <p className="mt-0.5 text-[13px] text-slate-600">{s === "Revogada" ? `Revogada em ${formatDate(k.revoked_at)}` : `Validade: ${formatDate(k.expires_at)}`} · {k.last_used_at ? `usada em ${formatDateTime(k.last_used_at)}` : "nunca usada"} · até {k.rate_limit} chamadas por minuto</p>
                </div>
                {s === "Ativa" && <ConfirmForm action={revokeKey} fields={{ id: k.id }} label="Revogar" question="O sistema que usa esta chave para de funcionar na hora." confirm="Revogar chave" />}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );

  const automatic = (
    <Card className="p-5 sm:p-6">
      <h2 className="text-[22px] font-bold">Quilometragem automática</h2>
      <p className="mt-1 text-[15px] text-slate-600">Rastreadores, leitores OBD-II e viagens pelo celular. O cadastro e o botão de desligar ficam na página de cada veículo.</p>
      {sources.length === 0 ? <p className="mt-4 text-[15px] text-slate-600">Nenhum aparelho cadastrado. Abra um veículo e toque em “Km automática”.</p> : (
        <ul className="mt-3 divide-y divide-slate-200">
          {sources.map((s) => (
            <li key={s.id}><Link href={`/app/veiculos/${s.vehicle_id}/viagem`} className="-mx-2 flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-[10px] px-2 py-3 text-[15px] transition-colors hover:bg-slate-50">
              <span className="min-w-0"><b className="font-semibold">{s.vehicles ? <VehicleName name={vehicleName(s.vehicles)} /> : "Veículo"}</b><span className="block text-slate-600">{SOURCE_KIND_LABEL[s.kind]}{s.name && s.kind !== "phone_gps" ? `: ${s.name}` : ""}</span></span>
              <span className="text-[13px] text-slate-600">{s.enabled ? <span className="font-semibold text-status-ok-ink">Ligada</span> : "Desligada"} · {s.last_event_at ? `último envio ${formatDateTime(s.last_event_at)}` : "sem envios"}</span>
            </Link></li>
          ))}
        </ul>
      )}
    </Card>
  );

  return (
    <>
      <PageHeader eyebrow={ctx.org.name} title="Integrações" description="Ligue o EasyCARe a outros sistemas e aos aparelhos dos veículos."
        actions={<LinkButton href="/app/frota/integracoes/documentacao" variant="secondary"><BookOpen className="size-4" aria-hidden /> Documentação da API</LinkButton>} />
      <div className="space-y-6">
        {api ? (
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="min-w-0 space-y-6">{keyList}{automatic}</div>
            <Card className="p-5 sm:p-6 max-lg:order-first"><h2 className="mb-4 text-[19px] font-bold">Nova chave</h2><KeyForm action={createKey} scopes={API_SCOPES.map((s) => ({ value: s, label: SCOPE_LABEL[s] }))} /></Card>
          </div>
        ) : <><UpgradePanel feature="api" planName={ctx.plan?.name} role={ctx.role} />{keys.length > 0 && keyList}{automatic}</>}
      </div>
    </>
  );
}
