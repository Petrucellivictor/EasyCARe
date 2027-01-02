import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, MapPinOff, Radio, Smartphone } from "lucide-react";
import { getContext } from "@/lib/auth";
import { getVehicleOr404 } from "@/lib/vehicles";
import { Card, Notice, PageHeader } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { ConfirmForm } from "@/components/ui/ConfirmForm";
import { DeviceForm } from "@/components/fleet/DeviceForm";
import { TripRecorder } from "@/components/fleet/TripRecorder";
import { vehicleAccess } from "@/lib/telemetry/access";
import { DEVICE_KINDS, SOURCE_KIND_LABEL, telemetryError, type DeviceKind } from "@/lib/telemetry/shared";
import { isWatercraft } from "@/lib/usage";
import { formatDate, formatDateTime, formatKm, vehicleLabel } from "@/lib/format";
import { createDevice, enablePhone, saveTrip, setSource } from "./actions";

export const metadata: Metadata = { title: "Quilometragem automática" };
interface Source { id: string; kind: DeviceKind | "phone_gps"; name: string | null; enabled: boolean; token_prefix: string | null; last_event_at: string | null; created_by: string | null; created_at: string; disabled_at: string | null; profiles: { full_name: string | null } | null }
interface Event { id: number; source_id: string; odometer_km: number | null; distance_km: number | null; started_at: string | null; ended_at: string; status: "applied" | "rejected"; code: string | null; added_km: number; km_after: number }

export default async function TripPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getContext();
  const v = await getVehicleOr404(ctx.supabase, id);
  const [access, sourcesRes, eventsRes] = await Promise.all([
    vehicleAccess(ctx.supabase, v.id),
    ctx.supabase.from("telemetry_sources").select("id, kind, name, enabled, token_prefix, last_event_at, created_by, created_at, disabled_at, profiles:created_by(full_name)").eq("vehicle_id", v.id).order("enabled", { ascending: false }).order("created_at", { ascending: false }).limit(50),
    ctx.supabase.from("telemetry_events").select("id, source_id, odometer_km, distance_km, started_at, ended_at, status, code, added_km, km_after").eq("vehicle_id", v.id).order("id", { ascending: false }).limit(20),
  ]);
  const log = access.log && !v.archived_at, manage = access.manage && !v.archived_at;
  const sources = (sourcesRes.data ?? []) as unknown as Source[];
  const events = (eventsRes.data ?? []) as Event[];
  const phone = sources.find((s) => s.kind === "phone_gps" && s.created_by === ctx.user.id && s.enabled);
  const others = sources.filter((s) => s !== phone);
  const byId = new Map(sources.map((s) => [s.id, s]));

  if (isWatercraft(v.vehicle_type)) return (
    <div className="mx-auto max-w-5xl">
      <Link href={`/app/veiculos/${v.id}`} className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-sm text-slate-600 hover:text-ink"><ArrowLeft className="size-4" aria-hidden /> {vehicleLabel(v)}</Link>
      <PageHeader title="Medição automática" />
      <Notice>A medição por GPS ou rastreador soma quilômetros. Jet skis e lanchas contam horas de motor, então atualize as horas pelo horímetro na página da embarcação.</Notice>
    </div>
  );

  return (
    <div className="mx-auto max-w-5xl">
      <Link href={`/app/veiculos/${v.id}`} className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-sm text-slate-600 hover:text-ink"><ArrowLeft className="size-4" aria-hidden /> {vehicleLabel(v)}</Link>
      <PageHeader title="Quilometragem automática" description={<>Meça viagens com o celular ou receba a quilometragem de um aparelho. Hoje o veículo está com <b className="num text-ink">{formatKm(v.current_km)}</b>.</>} />
      {(sourcesRes.error || eventsRes.error) && <div className="mb-6"><Notice tone="error">Não foi possível carregar todos os dados. Recarregue a página.</Notice></div>}
      {v.archived_at && <div className="mb-6"><Notice tone="warn">Este veículo está arquivado. Reative para voltar a registrar.</Notice></div>}
      {!v.archived_at && !log && <div className="mb-6"><Notice>Você pode ver os envios, mas não registrar quilometragem neste veículo.</Notice></div>}

      {log && (
        <section className="mb-6 animate-fade-up overflow-hidden rounded-2xl bg-rail p-6 text-white sm:p-9">
          {phone ? (
            <TripRecorder save={saveTrip.bind(null, v.id)} storageKey={`ec-viagem:${ctx.user.id}:${v.id}`} />
          ) : (
            <div className="grid gap-8 lg:grid-cols-2 lg:items-start">
              <div>
                <span className="grid size-12 place-items-center rounded-2xl bg-white/10 text-[#7cc4f5]"><Smartphone className="size-6" aria-hidden /></span>
                <h2 className="mt-4 text-[26px] leading-tight font-bold ">Medir viagens com o celular</h2>
                <p className="mt-2 text-[15px] text-white/70">Antes da primeira viagem, precisamos da sua autorização para usar a localização.</p>
              </div>
              <div className="rounded-xl bg-panel p-5 text-ink">
                <ul className="mb-4 space-y-2.5 text-sm text-slate-600">
                  <li className="flex gap-2.5"><MapPinOff className="mt-0.5 size-4 shrink-0 text-accent-600" aria-hidden /> A posição é usada só neste aparelho, para medir a distância. Ela nunca é enviada nem guardada.</li>
                  <li className="flex gap-2.5"><Radio className="mt-0.5 size-4 shrink-0 text-accent-600" aria-hidden /> Enviamos a distância e os horários de início e fim, visíveis para as pessoas da conta.</li>
                  <li className="flex gap-2.5"><Smartphone className="mt-0.5 size-4 shrink-0 text-accent-600" aria-hidden /> Só mede com a tela ligada e esta página aberta. Você desliga quando quiser.</li>
                </ul>
                <ActionForm action={enablePhone.bind(null, v.id)} submitLabel="Autorizar" pendingText="Registrando…">
                  <label className="flex min-h-11 items-center gap-3 text-sm font-medium"><input type="checkbox" name="consent" required className="size-5 shrink-0 accent-[#1b4f8a]" /> Autorizo o uso da localização para medir a distância</label>
                </ActionForm>
              </div>
            </div>
          )}
        </section>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-6">
          <Card className="p-5 sm:p-6">
            <h2 className="text-lg font-bold">Fontes deste veículo</h2>
            {!phone && others.length === 0 ? <p className="mt-2 text-sm text-slate-500">Nenhuma fonte cadastrada. A quilometragem continua sendo atualizada à mão.</p> : (
              <ul className="mt-2 divide-y divide-slate-200">
                {[...(phone ? [phone] : []), ...others].map((s) => {
                  const own = s.created_by === ctx.user.id;
                  const canSwitch = manage || own;
                  const title = s.kind === "phone_gps" ? own ? "Seu celular" : `Celular de ${s.profiles?.full_name ?? "outra pessoa"}` : s.name ?? SOURCE_KIND_LABEL[s.kind];
                  return (
                    <li key={s.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
                      <div className="min-w-0"><p className="flex flex-wrap items-center gap-2 font-semibold">{title}<span className={`rounded-full px-2 py-0.5 text-[13px] font-semibold ${s.enabled ? "bg-status-ok/12 text-status-ok-ink" : "bg-slate-100 text-slate-600"}`}>{s.enabled ? "Ligada" : "Desligada"}</span></p>
                        <p className="mt-1 text-sm text-slate-500">{SOURCE_KIND_LABEL[s.kind]} · {s.last_event_at ? `último envio ${formatDateTime(s.last_event_at)}` : "sem envios"}</p>
                        {s.token_prefix && <p className="num mt-0.5 text-[13px] text-slate-500">{s.token_prefix}…</p>}
                        {!s.enabled && s.disabled_at && <p className="mt-0.5 text-[13px] text-slate-500">Desligada em {formatDate(s.disabled_at)}</p>}</div>
                      {canSwitch && s.enabled && <ConfirmForm action={setSource.bind(null, v.id)} fields={{ id: s.id, on: "0" }} label="Desligar" question={s.kind === "phone_gps" ? (own ? "Isso também retira a sua autorização de localização neste veículo." : "Esta pessoa não poderá medir viagens até autorizar de novo.") : "O aparelho deixa de ser aceito na hora."} confirm="Desligar" />}
                      {!s.enabled && manage && s.kind !== "phone_gps" && (
                        <details className="text-sm"><summary className="inline-flex min-h-11 cursor-pointer items-center px-3 font-bold text-slate-700">Ligar de novo</summary>
                          <ActionForm action={setSource.bind(null, v.id)} submitLabel="Ligar" variant="secondary" className="max-w-64"><input type="hidden" name="id" value={s.id} /><input type="hidden" name="on" value="1" />
                            <label className="flex gap-3 text-slate-600"><input type="checkbox" name="consent" required className="size-5 shrink-0 accent-[#1b4f8a]" /> Autorizo receber a quilometragem deste aparelho</label></ActionForm></details>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          <Card className="p-5 sm:p-6">
            <h2 className="text-lg font-bold">Últimos envios</h2>
            {events.length === 0 ? <p className="mt-2 text-sm text-slate-500">Os envios aparecem aqui, inclusive os que forem recusados.</p> : (
              <ol className="mt-2 divide-y divide-slate-200">
                {events.map((e) => {
                  const s = byId.get(e.source_id);
                  const ok = e.status === "applied";
                  return (
                    <li key={e.id} className="flex items-start justify-between gap-4 py-3 text-sm">
                      <div className="min-w-0"><p className="font-semibold">{e.distance_km != null ? `Trajeto de ${Number(e.distance_km).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km` : `Painel em ${formatKm(Math.floor(Number(e.odometer_km)))}`}</p>
                        <p className="text-slate-500">{s ? (s.kind === "phone_gps" ? `Celular de ${s.profiles?.full_name ?? "uma pessoa"}` : s.name) : "Fonte"} · {formatDateTime(e.ended_at)}</p>
                        {!ok && <p className="mt-1 text-status-overdue-ink">Recusado. {telemetryError(e.code)}</p>}</div>
                      {ok && <div className="num shrink-0 text-right"><div className="font-semibold">+{formatKm(e.added_km)}</div><div className="text-[13px] text-slate-500">{formatKm(e.km_after)}</div></div>}
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
        </div>
        {manage && (
          <Card className="p-5 sm:p-6">
            <h2 className="text-lg font-bold">Adicionar aparelho</h2>
            <p className="mt-1 mb-4 text-sm text-slate-500">Para rastreador ou leitor OBD-II que envia dados pela internet. O fornecedor do aparelho precisa configurar o envio com o token.</p>
            <DeviceForm action={createDevice.bind(null, v.id)} kinds={DEVICE_KINDS.map((k) => ({ value: k, label: SOURCE_KIND_LABEL[k] }))} />
          </Card>
        )}
      </div>
    </div>
  );
}
