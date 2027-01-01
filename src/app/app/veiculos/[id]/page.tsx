import Link from "next/link";
import { ViewTransition } from "react";
import type { Metadata } from "next";
import {
  Gauge, Wrench, Pencil, ClipboardCheck, FileText, Paperclip, CalendarClock, Fuel, Cog, MapPin, Info, Printer, Store, Navigation, Stethoscope,
} from "lucide-react";
import { getContext } from "@/lib/auth";
import { catalogAppliesTo, catalogInUse } from "@/lib/maintenance/service";
import { READ_ONLY_ROLE } from "@/lib/fleet/drivers";
import { vehicleAccess } from "@/lib/telemetry/access";
import { mustData } from "@/lib/db-result";
import { fetchAll } from "@/lib/paginate";
import { getVehicleOr404 } from "@/lib/vehicles";
import { fileLinks } from "@/lib/queries";
import { computeHealthIndex, STATUS_SEVERITY, worstStatus } from "@/lib/maintenance/engine";
import { ScrollNav } from "@/components/ui/ScrollNav";
import { Card, EmptyState, LinkButton, Notice } from "@/components/ui/primitives";
import { HealthGauge, StatusBadge, StatusLegend } from "@/components/maintenance/status";
import { VehicleTypeIcon } from "@/components/vehicle/VehicleTypeIcon";
import { Silhouette } from "@/components/vehicle/Silhouette";
import { Plate } from "@/components/vehicle/Plate";
import { Odometer } from "@/components/vehicle/Odometer";
import { StatusLight } from "@/components/maintenance/StatusLight";
import { MaintenanceRoad } from "@/components/maintenance/MaintenanceRoad";
import { DeadlinesPanel, type DeadlineRow } from "@/components/vehicle/DeadlinesPanel";
import { FuelPanel, type FuelRow } from "@/components/vehicle/FuelPanel";
import { SharePanel, type ShareLinkRow } from "@/components/vehicle/SharePanel";
import {
  CONFIDENCE_LABEL, DOC_TYPE_LABEL, FUEL_LABEL, PERFORMER_LABEL, SOURCE_LABEL, SYSTEM_LABEL,
  TRANSMISSION_LABEL, USAGE_LABEL, VEHICLE_TYPE_LABEL,
} from "@/lib/labels";
import { formatBRL, formatDate, formatKm, plural, relativeDays, vehicleLabel } from "@/lib/format";
import type { CatalogItem, DocumentType, IntervalRow, MaintenanceRecord, ScheduleRow, VehicleSystem } from "@/lib/types";
import {
  addOdometerReading, correctOdometer, deleteDocument, removeUserInterval, saveSpecs, saveUserInterval, setArchived, toggleSchedule, uploadDocument, voidRecord,
} from "../actions";
import { VoidedKmNotice, type VoidedKmSignal } from "@/components/vehicle/VoidedKmNotice";
import { voidedKm } from "@/lib/voided-km";
import { FILL_FUEL_LABEL } from "@/lib/fuel";
import { RecordedNotice } from "./RecordedNotice";
import { ConfirmForm } from "@/components/ui/ConfirmForm";
import { CorrectKmForm, DocumentForm, IntervalForm, OdometerForm, SpecsForm, SpecsView, ToggleSwitch, VoidForm } from "./forms";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Veículo" };

type Tab = "visao" | "manutencoes" | "prazos" | "abastecimentos" | "historico" | "despesas" | "documentos" | "especificacoes";
const TABS: { id: Tab; label: string }[] = [
  { id: "visao", label: "Visão geral" },
  { id: "manutencoes", label: "Plano de manutenção" },
  { id: "prazos", label: "Prazos" },
  { id: "abastecimentos", label: "Abastecimentos" },
  { id: "historico", label: "Histórico" },
  { id: "despesas", label: "Despesas" },
  { id: "documentos", label: "Documentos e fotos" },
  { id: "especificacoes", label: "Especificações" },
];

type ScheduleFull = ScheduleRow & { maintenance_catalog: CatalogItem; maintenance_intervals: IntervalRow | null };
type RecordFull = MaintenanceRecord & {
  maintenance_record_items: { catalog_id: string; maintenance_catalog: { name: string } }[];
  maintenance_record_parts: { id: string; name: string; brand: string | null; reference: string | null; quantity: number; warranty_until: string | null }[];
  maintenance_attachments: { id: string; file_name: string; storage_path: string; doc_type: DocumentType; mime_type: string }[];
};

export default async function VehiclePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string; novo?: string; foto?: string; registrado?: string; servico?: string; previsao?: string; anexos?: string; item?: string }> }) {
  const { id } = await params;
  const sp = single(await searchParams);
  const tab: Tab = (TABS.find((t) => t.id === sp.aba)?.id ?? "visao");
  const ctx = await getContext();
  const v = await getVehicleOr404(ctx.supabase, id);
  // Papel na conta dona do veículo, decidido no banco: a conta em uso pode ser outra.
  const access = await vehicleAccess(ctx.supabase, v.id);
  const manage = access.manage && !v.archived_at;
  const viewer = ctx.memberships.find((m) => m.org_id === v.org_id)?.role === "viewer";
  // Motorista: a conta pode limitar os registros aos veículos dele (regra no banco).
  const log = access.log && !v.archived_at;

  const [schedRes, records, docsRes, specsRes, readingsRes, deadlinesRes, fuelRows, sharesRes, inUse] = await Promise.all([
    ctx.supabase.from("maintenance_schedules").select("*, maintenance_catalog(*), maintenance_intervals(*)").eq("vehicle_id", v.id),
    fetchAll<RecordFull>((from, to) => ctx.supabase.from("maintenance_records")
      .select("*, maintenance_record_items(catalog_id, maintenance_catalog(name)), maintenance_record_parts(id, name, brand, reference, quantity, warranty_until), maintenance_attachments(id, file_name, storage_path, doc_type, mime_type)", { count: "exact" })
      .eq("vehicle_id", v.id).order("performed_at", { ascending: false }).order("created_at", { ascending: false }).order("id").range(from, to).returns<RecordFull[]>()),
    ctx.supabase.from("vehicle_documents").select("*").eq("vehicle_id", v.id).order("created_at", { ascending: false }),
    ctx.supabase.from("vehicle_specifications").select("*").eq("vehicle_id", v.id).maybeSingle(),
    ctx.supabase.from("vehicle_odometer_readings").select("km, read_at, source, note").eq("vehicle_id", v.id).order("read_at", { ascending: false }).limit(8),
    ctx.supabase.from("vehicle_deadlines").select("id, kind, title, due_on, notes, document_id, completed_at, canceled_at, cancel_reason, renews_id").eq("vehicle_id", v.id).order("due_on"),
    fetchAll<FuelRow>((from, to) => ctx.supabase.from("fuel_logs").select("id, filled_at, km, fuel, quantity, total_cents, full_tank, station, voided_at, void_reason", { count: "exact" })
      .eq("vehicle_id", v.id).order("km").order("id").range(from, to).returns<FuelRow[]>()),
    tab === "historico"
      ? ctx.supabase.from("vehicle_share_links").select("id, label, include_costs, show_plate, expires_at, revoked_at, created_at, view_count, last_viewed_at").eq("vehicle_id", v.id).order("created_at", { ascending: false }).limit(20)
      : Promise.resolve({ data: [], error: null }),
    catalogInUse(ctx.supabase, [v.id]),
  ]);
  const shareLinks = mustData(sharesRes, "links de compartilhamento") as ShareLinkRow[];
  const fuelLogs = fuelRows.map((l) => ({ ...l, quantity: Number(l.quantity), total_cents: Number(l.total_cents) }));
  const deadlines = mustData(deadlinesRes, "prazos") as DeadlineRow[];
  const schedules = (mustData(schedRes, "plano de manutenção") as ScheduleFull[])
    // Item que não existe neste tipo de veículo só aparece se ele já o usa.
    .filter((s) => catalogAppliesTo(s.maintenance_catalog, v) || inUse.get(v.id)?.has(s.catalog_id)).sort((a, b) =>
    STATUS_SEVERITY[b.status] - STATUS_SEVERITY[a.status] || (a.estimated_due_date ?? "9999").localeCompare(b.estimated_due_date ?? "9999") || a.maintenance_catalog.sort_order - b.maintenance_catalog.sort_order);
  const docs = mustData(docsRes, "documentos") as { id: string; title: string; doc_type: DocumentType; storage_path: string; mime_type: string; expires_at: string | null; created_at: string }[];
  const specs = (mustData(specsRes, "especificações") ?? {}) as Record<string, string | number | null>;
  const readings = mustData(readingsRes, "leituras de quilometragem") as { km: number; read_at: string; source: string; note: string | null }[];
  // Anular não muda a km. Enquanto a atual for a de um registro anulado, a página avisa, em qualquer aba e para todos os papéis.
  const suspects = v.archived_at ? [] : [
    ...records.map((r) => ({ id: r.id, km: r.km, voided: r.voided_at, record: `${r.title}, ${formatDate(r.performed_at)}` })),
    ...fuelLogs.map((l) => ({ id: l.id, km: l.km, voided: l.voided_at, record: `Abastecimento de ${FILL_FUEL_LABEL[l.fuel].toLowerCase()}, ${formatDate(l.filled_at)}` })),
  ].filter((r) => r.voided && r.km === v.current_km);
  const checks = await Promise.all(suspects.map(async (r) => ({ record: r.record, ...(await voidedKm(ctx.supabase, r.id)) })));
  const fromVoided = checks.find((c) => c.kmFromVoided);
  const kmSignal: VoidedKmSignal | null = fromVoided?.kmFromVoided ? { ...fromVoided.kmFromVoided, record: fromVoided.record } : null;
  const kmUnchecked = !kmSignal && checks.some((c) => c.ok);
  const registered = records.find((r) => r.id === sp.servico);
  const enabled = schedules.filter((s) => s.is_enabled);
  const health = computeHealthIndex(enabled.map((s) => s.status));
  const worst = worstStatus(enabled.map((s) => s.status));
  const actionable = enabled.filter((s) => ["overdue", "urgent", "soon", "scheduled", "ok"].includes(s.status));
  const pendingConfig = enabled.filter((s) => s.status === "needs_baseline").length;
  const validRecords = records.filter((r) => !r.voided_at);
  const totalSpent = validRecords.reduce((acc, r) => acc + r.total_cost_cents, 0);
  const photoUrls = await fileLinks(ctx.supabase, [v.photo_path ?? "", ...docs.filter((d) => d.doc_type === "photo").map((d) => d.storage_path)]);
  const heroUrl = v.photo_path ? photoUrls.get(v.photo_path) : null;
  const roadStops = enabled
    .filter((s) => s.due_km != null && ["ok", "scheduled", "soon", "urgent", "overdue"].includes(s.status))
    .map((s) => ({ key: s.id, name: s.maintenance_catalog.name, dueKm: s.due_km as number, status: s.status }));
  const providers = [...new Set(validRecords.filter((r) => r.performer_type !== "self" && r.provider_name).map((r) => r.provider_name!))];

  const gauge = { score: health.score, statuses: enabled.filter((x) => x.status !== "not_configured").map((x) => x.status), light: true };

  return (
    <>
      {sp.novo && <div className="mb-4"><Notice tone="success">Veículo cadastrado! Agora configure o plano de manutenção com os intervalos do manual e registre as últimas manutenções realizadas.</Notice></div>}
      {sp.foto === "0" && <div className="mb-4"><Notice tone="warn">A foto não foi guardada. Tente de novo em Editar.</Notice></div>}
      {sp.registrado && registered && /^\d{1,2}$/.test(sp.anexos ?? "") && <div className="mb-4"><Notice tone="warn">O serviço foi registrado, mas {sp.anexos === "1" ? "1 anexo não foi salvo" : `${sp.anexos} anexos não foram salvos`}. Não registre de novo: envie o que faltou na aba Documentos.</Notice></div>}
      {sp.registrado && registered && !registered.voided_at && <RecordedNotice vehicleId={v.id} record={registered} schedules={schedules} failed={sp.previsao === "0"} manage={manage} />}
      <VoidedKmNotice key={tab} signal={kmSignal} canCorrect={manage} correct={correctOdometer.bind(null, v.id)} confirm={addOdometerReading.bind(null, v.id)} />
      {kmUnchecked && <div className="mb-4"><Notice tone="warn">Há um registro anulado com a quilometragem atual e não foi possível conferir se ela veio dele. Veja se o número está certo ou recarregue a página.</Notice></div>}
      {viewer && <div className="mb-4"><Notice>{READ_ONLY_ROLE}</Notice></div>}
      {v.archived_at && <div className="mb-4"><Notice tone="warn">Veículo arquivado em {formatDate(v.archived_at)}. O histórico está preservado; reative para voltar a receber alertas.</Notice></div>}

      {/* Cabeçalho do veículo: palco escuro nos dois temas, como a cabine. O carro tem coluna própria e nunca cobre os botões. */}
      <section className="relative mb-6 animate-fade-up overflow-hidden rounded-[26px] bg-rail text-white">
        {heroUrl && (
          <ViewTransition name={`vehicle-${v.id}`} share="morph" default="none">
            <div className="absolute inset-0">
              {/* eslint-disable-next-line @next/next/no-img-element -- rota que confere o acesso e assina a URL */}
              <img src={heroUrl} alt={`Foto de ${vehicleLabel(v)}`} className="size-full object-cover opacity-45" />
              <div className="absolute inset-0 bg-gradient-to-r from-rail via-rail/80 to-transparent" />
            </div>
          </ViewTransition>
        )}
        <div className="relative grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-4 p-5 [grid-template-areas:'head_head'_'odo_art'_'act_act'_'health_health'] sm:p-8 lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:gap-x-6 lg:[grid-template-areas:'head_head_health'_'odo_art_health'_'act_act_act']">
          <div className="[grid-area:head]">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-sm text-white/65 sm:mb-3">
              <span className="inline-flex items-center gap-1.5"><VehicleTypeIcon type={v.vehicle_type} className="size-4" /> {VEHICLE_TYPE_LABEL[v.vehicle_type]}</span>
              {v.category && <span>· {v.category}</span>}
              {v.is_demo && <span className="rounded-md bg-[#2ec4b6] px-1.5 py-0.5 text-xs font-semibold text-[#0e1a2b]">DEMO</span>}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
              <h1 className="min-w-0 text-[26px] leading-[1.08] font-extrabold tracking-[-0.03em] sm:text-[40px]">{v.make_name} {v.model_name}</h1>
              <Plate plate={v.plate} />
            </div>
            <p className="mt-2 text-sm text-white/70 sm:text-[15px]">
              {[v.version_name, v.engine, v.manufacture_year && v.model_year ? `${v.manufacture_year}/${v.model_year}` : v.model_year].filter(Boolean).join(" · ")}
              {v.weekly_km_avg != null && <> · cerca de <span className="num">{v.weekly_km_avg.toLocaleString("pt-BR")}</span> km por semana</>}
            </p>
          </div>
          <div className="self-center [grid-area:odo]">
            <Odometer km={v.current_km} className="text-[24px] sm:text-[38px]" />
            <div className="mt-2 text-xs text-white/60">Atualizado em <span className="num">{formatDate(v.current_km_updated_at)}</span></div>
          </div>
          {!heroUrl && (
            <ViewTransition name={`vehicle-${v.id}`} share="morph" default="none">
              <Silhouette type={v.vehicle_type} tone="night" className="w-full max-w-[200px] self-end justify-self-end [grid-area:art] sm:max-w-[340px] lg:h-[150px] lg:justify-self-center" />
            </ViewTransition>
          )}
          <div className="no-print space-y-2 [grid-area:act] lg:flex lg:flex-wrap lg:items-center lg:gap-2 lg:space-y-0">
            {log && (
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                <Link href={`/app/veiculos/${v.id}?aba=visao#km`} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[14px] bg-[#2ec4b6] px-3 text-sm font-bold text-[#0e1a2b] transition hover:brightness-105 active:scale-[0.98] sm:px-4"><Gauge className="size-4 shrink-0" aria-hidden /> Atualizar km</Link>
                <Link href={`/app/veiculos/${v.id}/registrar`} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[14px] bg-white/10 px-3 text-sm font-semibold text-white ring-1 ring-white/15 transition ring-inset hover:bg-white/15 active:scale-[0.98] sm:px-4"><Wrench className="size-4 shrink-0" aria-hidden /> <span>Registrar<span className="max-sm:sr-only"> manutenção</span></span></Link>
              </div>
            )}
            <div className="flex flex-wrap gap-1 max-sm:-mx-1.5 max-sm:justify-between sm:gap-2">
              {log && <HeroLink href={`/app/veiculos/${v.id}/checklist`} icon={<ClipboardCheck className="size-[18px] sm:size-4" aria-hidden />}>Checklist</HeroLink>}
              <HeroLink href={`/app/veiculos/${v.id}/viagem`} icon={<Navigation className="size-[18px] sm:size-4" aria-hidden />}>Km automática</HeroLink>
              <HeroLink href={`/app/veiculos/${v.id}/assistente`} icon={<Stethoscope className="size-[18px] sm:size-4" aria-hidden />}>Sintomas</HeroLink>
              {manage && <HeroLink href={`/app/veiculos/${v.id}/editar`} icon={<Pencil className="size-[18px] sm:size-4" aria-hidden />}>Editar</HeroLink>}
            </div>
          </div>
          <div className="flex items-center gap-4 self-center rounded-[20px] bg-black/30 p-3 ring-1 ring-white/10 [grid-area:health] lg:flex-col lg:p-4 lg:text-center">
            <span className="lg:hidden"><HealthGauge {...gauge} size={64} /></span>
            <span className="hidden lg:block"><HealthGauge {...gauge} size={112} /></span>
            <div><StatusBadge status={worst} solid /><p className="mt-1.5 text-xs leading-snug text-white/60 lg:max-w-40">Indicador preventivo. Não é laudo mecânico.</p></div>
          </div>
        </div>
      </section>

      {/* Abas */}
      <ScrollNav label="Seções do veículo" activeKey={tab} className="-mx-4 mb-6 px-4 sm:mx-0 sm:px-0">
        <ul className="flex min-w-max gap-1 rounded-[14px] bg-slate-100 p-1">
          {TABS.map((t) => (
            <li key={t.id}>
              <Link href={`/app/veiculos/${v.id}?aba=${t.id}`} aria-current={tab === t.id ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-[10px] px-3.5 text-sm font-medium whitespace-nowrap transition-[background-color,color,box-shadow] duration-200 lg:px-2 xl:px-2.5 ${tab === t.id ? "bg-panel text-ink shadow-sm ring-1 ring-slate-200" : "text-slate-500 hover:text-ink"}`}>{t.label}</Link>
            </li>
          ))}
        </ul>
      </ScrollNav>

      {tab === "visao" && v.current_km != null && roadStops.length > 0 && (
        <Card className="mb-6 animate-fade-up p-5 sm:p-6">
          <h2 className="mb-2 text-lg font-bold">Estrada da manutenção</h2>
          <MaintenanceRoad currentKm={v.current_km} weeklyKm={v.weekly_km_avg} stops={roadStops} />
        </Card>
      )}

      {tab === "visao" && (
        <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
          <Card className="min-w-0 p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-bold">Próximas manutenções</h2>
              <Link href={`/app/veiculos/${v.id}?aba=manutencoes`} className="inline-flex min-h-11 items-center text-sm text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4 hover:decoration-accent-500">Ver plano completo</Link>
            </div>
            {actionable.length === 0 ? (
              <EmptyState icon={<CalendarClock className="size-6" />} title="Nenhuma manutenção configurada"
                description={pendingConfig > 0 ? `Há ${pendingConfig} ${plural(pendingConfig, "item", "itens")} com intervalo definido aguardando a data da última realização.` : "Informe os intervalos do manual do veículo no plano de manutenção."}
                action={viewer ? undefined : <LinkButton href={`/app/veiculos/${v.id}?aba=manutencoes`} variant="secondary">Configurar plano</LinkButton>} />
            ) : (
              <ul className="divide-y divide-slate-200">
                {actionable.slice(0, 6).map((s) => <ScheduleLine key={s.id} s={s} />)}
              </ul>
            )}
            <div className="mt-4 border-t border-slate-200 pt-3"><StatusLegend /></div>
          </Card>
          <div className="min-w-0 space-y-6">
            {log && (
              <Card className="p-5" id="km">
                <h2 className="mb-3 font-bold">Atualizar quilometragem</h2>
                <OdometerForm action={addOdometerReading.bind(null, v.id)} currentKm={v.current_km} weekly={v.weekly_km_avg} />
                {access.manage && !v.archived_at && <CorrectKmForm action={correctOdometer.bind(null, v.id)} currentKm={v.current_km} />}
              </Card>
            )}
            <Card className="p-5">
              <h2 className="mb-3 font-bold">Identificação</h2>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <Info2 label="Combustível" value={v.fuel ? FUEL_LABEL[v.fuel] : "—"} icon={<Fuel className="size-3.5" />} />
                <Info2 label="Transmissão" value={v.transmission ? TRANSMISSION_LABEL[v.transmission] : "—"} icon={<Cog className="size-3.5" />} />
                <Info2 label="Utilização" value={USAGE_LABEL[v.usage_type]} icon={<MapPin className="size-3.5" />} />
                <Info2 label="Uso severo" value={v.severe_usage ? "Sim" : "Não"} />
                <Info2 label="Cor" value={v.color ?? "—"} />
                <Info2 label="Gastos registrados" value={formatBRL(totalSpent)} />
              </dl>
              {v.severe_conditions.length > 0 && <p className="mt-3 text-xs text-slate-600">{v.severe_conditions.join(" · ")}</p>}
            </Card>
            <Card className="p-5">
              <h2 className="mb-3 flex items-center gap-2 font-bold"><Store className="size-4 text-slate-400" /> Oficinas utilizadas</h2>
              {providers.length === 0 ? <p className="text-sm text-slate-500">Nenhuma oficina registrada ainda.</p> : (
                <ul className="space-y-1 text-sm">{providers.map((p) => <li key={p}>{p}</li>)}</ul>
              )}
            </Card>
            <Card className="p-5">
              <h2 className="mb-3 font-bold">Leituras de quilometragem</h2>
              <ul className="space-y-1.5 text-sm">
                {readings.map((r, i) => (
                  <li key={i} className="flex justify-between gap-3"><span className="text-slate-500">{formatDate(r.read_at)}{r.note ? ` · ${r.note}` : ""}</span><span className="num">{formatKm(r.km)}</span></li>
                ))}
              </ul>
            </Card>
            {access.manage && (
              <div className="flex justify-end no-print">
                {v.archived_at
                  ? <ConfirmForm key="reativar" action={setArchived.bind(null, v.id, false)} variant="secondary" label="Reativar veículo" question="Reativar este veículo? Ele volta a contar no limite do plano e a receber avisos." confirm="Confirmar reativação" />
                  : <ConfirmForm key="arquivar" action={setArchived.bind(null, v.id, true)} label="Arquivar veículo" question="Arquivar este veículo? O histórico fica guardado e você pode reativar depois." confirm="Confirmar arquivamento" />}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "abastecimentos" && (
        <FuelPanel vehicleId={v.id} logs={fuelLogs} currentKm={v.current_km} canLogFuel={log} manage={manage} />
      )}

      {tab === "prazos" && (
        <DeadlinesPanel vehicleId={v.id} deadlines={deadlines} manage={manage}
          documents={docs.filter((d) => d.doc_type !== "photo").map((d) => ({ id: d.id, title: d.title }))} />
      )}

      {tab === "manutencoes" && <ScheduleTab vehicleId={v.id} schedules={schedules} manage={manage} log={log} openItem={sp.item} />}

      {tab === "historico" && (
        <div>
          <SharePanel vehicleId={v.id} links={shareLinks} manage={access.manage} />
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600"><span className="num">{validRecords.length}</span> {plural(validRecords.length, "serviço registrado", "serviços registrados")}. Registros não são apagados: correções são feitas por anulação.</p>
            <div className="flex gap-2 no-print">
              <LinkButton href={`/app/veiculos/${v.id}/imprimir`} variant="secondary"><Printer className="size-4" /> Exportar PDF</LinkButton>
              {log && <LinkButton href={`/app/veiculos/${v.id}/registrar`}><Wrench className="size-4" /> Registrar</LinkButton>}
            </div>
          </div>
          {records.length === 0 ? (
            <EmptyState icon={<Wrench className="size-6" />} title="Nenhum serviço registrado" description="Registre as manutenções já feitas para que o EasyCARe calcule os próximos ciclos." />
          ) : (
            <ol className="relative space-y-4 border-l-2 border-slate-200 pl-6">
              {records.map((r) => (
                <li key={r.id} className="relative">
                  <span className={`absolute -left-[33px] top-5 size-4 rounded-full ring-4 ring-surface ${r.voided_at ? "bg-slate-300" : "bg-brand-600"}`} aria-hidden />
                  <Card className={`p-4 sm:p-5 ${r.voided_at ? "opacity-60" : ""}`}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-xs text-slate-500"><span className="num">{formatDate(r.performed_at)}</span> · <span className="num">{formatKm(r.km)}</span> · {PERFORMER_LABEL[r.performer_type]}{r.provider_name ? ` · ${r.provider_name}` : ""}</div>
                        <h3 className={`mt-0.5 font-semibold ${r.voided_at ? "line-through" : ""}`}>{r.title}</h3>
                      </div>
                      <div className="text-right"><div className="num font-semibold">{formatBRL(r.total_cost_cents)}</div>
                        <div className="num text-xs text-slate-500">MO {formatBRL(r.labor_cost_cents)} · Peças {formatBRL(r.parts_cost_cents)}</div></div>
                    </div>
                    {r.voided_at && <p className="mt-2 text-xs text-status-overdue-ink">Anulado em {formatDate(r.voided_at)}: {r.void_reason}</p>}
                    {r.maintenance_record_items.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">{r.maintenance_record_items.map((i, k) => <span key={k} className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs text-brand-800">{i.maintenance_catalog.name}</span>)}</div>
                    )}
                    {r.description && <p className="mt-3 text-sm whitespace-pre-line text-slate-700">{r.description}</p>}
                    {r.maintenance_record_parts.length > 0 && (
                      <ul className="mt-3 space-y-1 text-xs text-slate-600">
                        {r.maintenance_record_parts.map((p) => (
                          <li key={p.id}>• {p.name}{p.brand ? `, ${p.brand}` : ""}{p.reference ? ` (${p.reference})` : ""} · qtd <span className="num">{p.quantity}</span>{p.warranty_until ? ` · garantia até ${formatDate(p.warranty_until)}` : ""}</li>
                        ))}
                      </ul>
                    )}
                    {r.maintenance_attachments.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-x-2">
                        {r.maintenance_attachments.map((a) => (
                          <a key={a.id} href={`/api/arquivos?path=${encodeURIComponent(a.storage_path)}`} target="_blank" rel="noopener" className="group inline-flex min-h-11 max-w-full items-center rounded-lg text-xs">
                            <span className="inline-flex min-w-0 items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 group-hover:bg-slate-200">
                              <Paperclip className="size-3.5 shrink-0" aria-hidden /> <span className="min-w-0 break-words">{DOC_TYPE_LABEL[a.doc_type]}: {a.file_name}</span>
                            </span>
                          </a>
                        ))}
                      </div>
                    )}
                    {r.notes && <p className="mt-2 text-xs text-slate-500">Obs.: {r.notes}</p>}
                    {!r.voided_at && manage && <div className="mt-3 no-print"><VoidForm action={voidRecord.bind(null, v.id, r.id)} /></div>}
                  </Card>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {tab === "despesas" && <ExpensesTab records={validRecords} />}

      {tab === "documentos" && (
        <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
          <div className="space-y-6">
            {docs.some((d) => d.doc_type === "photo") && (
              <Card className="p-5">
                <h2 className="mb-3 font-bold">Fotos</h2>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {docs.filter((d) => d.doc_type === "photo").map((d) => (
                    <a key={d.id} href={`/api/arquivos?path=${encodeURIComponent(d.storage_path)}`} target="_blank" rel="noopener" className="block aspect-[4/3] overflow-hidden rounded-xl bg-slate-100">
                      {/* eslint-disable-next-line @next/next/no-img-element -- rota que confere o acesso e assina a URL */}
                      {photoUrls.get(d.storage_path) && <img src={photoUrls.get(d.storage_path)} alt={d.title} className="size-full object-cover" />}
                    </a>
                  ))}
                </div>
              </Card>
            )}
            <Card className="p-5">
              <h2 className="mb-3 font-bold">Documentos</h2>
              {docs.filter((d) => d.doc_type !== "photo").length === 0 ? <p className="text-sm text-slate-500">Nenhum documento enviado. Documentos ficam em armazenamento privado, acessíveis apenas por links temporários.</p> : (
                <ul className="divide-y divide-slate-200">
                  {docs.filter((d) => d.doc_type !== "photo").map((d) => (
                    <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <a href={`/api/arquivos?path=${encodeURIComponent(d.storage_path)}`} target="_blank" rel="noopener" className="flex min-w-0 items-center gap-3 hover:underline">
                        <FileText className="size-5 shrink-0 text-slate-400" />
                        <span className="min-w-0"><span className="block truncate text-sm font-medium">{d.title}</span><span className="text-xs text-slate-500">{DOC_TYPE_LABEL[d.doc_type]}{d.expires_at ? ` · validade ${formatDate(d.expires_at)}` : ""}</span></span>
                      </a>
                      {manage && <ConfirmForm action={deleteDocument.bind(null, v.id, d.id)} label="Excluir" question="Excluir este documento? O arquivo é apagado e não dá para recuperar." confirm="Excluir definitivamente" />}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
          {log && <Card className="p-5"><h2 className="mb-3 font-bold">Enviar documento</h2><DocumentForm action={uploadDocument.bind(null, v.id)} /></Card>}
        </div>
      )}

      {tab === "especificacoes" && (
        <Card className="p-5 sm:p-6">
          <div className="mb-4 flex gap-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-700"><Info className="size-5 shrink-0 text-brand-600" />
            <p>Preencha com dados do manual do proprietário ou de fonte confiável e informe a fonte. O EasyCARe não inventa especificações técnicas.</p></div>
          {manage ? (
            <SpecsForm action={saveSpecs.bind(null, v.id)} values={specs} />
          ) : (
            <SpecsView values={specs} />
          )}
        </Card>
      )}
    </>
  );
}

/** Atalho do topo: ícone sobre o texto no celular, lado a lado no computador. */
function HeroLink({ href, icon, children }: { href: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex min-h-12 items-center justify-center gap-x-2 gap-y-1 rounded-[13px] px-1.5 text-xs font-semibold text-white/80 transition hover:bg-white/10 hover:text-white max-sm:flex-col sm:min-h-11 sm:px-3 sm:text-sm">
      {icon}{children}
    </Link>
  );
}

function Info2({ label, value, icon }: { label: string; value: string; icon?: React.ReactNode }) {
  return (
    <div><dt className="flex items-center gap-1 text-xs text-slate-500">{icon}{label}</dt><dd className="font-medium">{value}</dd></div>
  );
}

function dueText(s: ScheduleRow) {
  if (s.status === "needs_baseline") return "Informe a última realização";
  if (s.status === "not_configured") return "Sem intervalo configurado";
  const parts: string[] = [];
  if (s.estimated_due_date) parts.push(`${formatDate(s.estimated_due_date)} (${relativeDays(s.remaining_days)})`);
  if (s.remaining_km != null) parts.push(s.remaining_km >= 0 ? `faltam ${formatKm(s.remaining_km)}` : `${formatKm(-s.remaining_km)} além do limite`);
  return parts.join(" · ");
}

function ScheduleLine({ s }: { s: ScheduleFull }) {
  return (
    <li className="flex items-center gap-3 py-3">
      <StatusLight status={s.status} system={s.maintenance_catalog.system} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-semibold">{s.maintenance_catalog.name}</div>
        <div className="num truncate text-xs text-slate-500">{dueText(s)}{s.due_by ? ` · vence por ${s.due_by === "km" ? "km" : "tempo"}` : ""}</div>
      </div>
      <StatusBadge status={s.status} />
    </li>
  );
}

function ScheduleTab({ vehicleId, schedules, manage, log, openItem }: { vehicleId: string; schedules: ScheduleFull[]; manage: boolean; log: boolean; openItem?: string }) {
  const systems = [...new Set(schedules.map((s) => s.maintenance_catalog.system))] as VehicleSystem[];
  const order: VehicleSystem[] = ["engine", "transmission", "brakes", "cooling", "suspension_steering", "electrical", "tires", "other"];
  return (
    <div className="space-y-6">
      <Notice tone="info">
        Os intervalos dependem do fabricante e das condições de uso, por isso o EasyCARe não usa valores universais. Para cada item,
        informe o intervalo do manual do seu veículo (ou use o do catálogo técnico, quando disponível, com a fonte indicada) e registre a última realização.
      </Notice>
      {schedules.length === 0 && <Notice tone="warn">As previsões deste veículo ainda não foram calculadas. Atualize a quilometragem para tentar de novo; se continuar assim, fale com o suporte.</Notice>}
      {order.filter((o) => systems.includes(o)).map((sys) => (
        <Card key={sys} className="overflow-hidden">
          <h2 className="border-b border-slate-200 px-5 py-3.5 text-base font-bold">{SYSTEM_LABEL[sys]}</h2>
          <ul className="divide-y divide-slate-200">
            {schedules.filter((s) => s.maintenance_catalog.system === sys).sort((a, b) => a.maintenance_catalog.sort_order - b.maintenance_catalog.sort_order).map((s) => {
              const i = s.maintenance_intervals;
              return (
                <li key={s.id} id={`item-${s.catalog_id}`} className={`scroll-mt-24 px-5 py-4 ${s.is_enabled ? "" : "opacity-60"}`}>
                  <div className="flex flex-wrap items-center gap-3">
                    <StatusLight status={s.status} system={s.maintenance_catalog.system} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2"><span className="text-[15px] font-semibold">{s.maintenance_catalog.name}</span>
                        {s.maintenance_catalog.conditional_note && <span className="text-xs text-slate-500">({s.maintenance_catalog.conditional_note})</span>}</div>
                      <div className="num mt-0.5 text-xs text-slate-500">{dueText(s)}</div>
                      {i && (
                        <div className="mt-1 text-xs text-slate-600">
                          Intervalo: {[i.km_interval ? formatKm(i.km_interval) : null, i.months_interval ? `${i.months_interval} meses` : null].filter(Boolean).join(" ou ")}
                          {(i.severe_km_interval || i.severe_months_interval) && ` · severo: ${[i.severe_km_interval ? formatKm(i.severe_km_interval) : null, i.severe_months_interval ? `${i.severe_months_interval} meses` : null].filter(Boolean).join(" ou ")}`}
                          {" · "}Fonte: {SOURCE_LABEL[i.source_type]}{i.source_reference ? ` (${i.source_reference})` : ""}{i.technical_notes ? `: ${i.technical_notes}` : ""} · confiabilidade {CONFIDENCE_LABEL[i.confidence].toLowerCase()}
                        </div>
                      )}
                    </div>
                    <StatusBadge status={s.status} />
                    {manage && <ToggleSwitch action={toggleSchedule.bind(null, vehicleId, s.catalog_id)} enabled={s.is_enabled} label={`Acompanhar ${s.maintenance_catalog.name}`} />}
                  </div>
                  {log && s.is_enabled && s.status === "needs_baseline" && (
                    <LinkButton href={`/app/veiculos/${vehicleId}/registrar?item=${s.catalog_id}`} variant="secondary" className="mt-3">
                      <Wrench className="size-4" aria-hidden /> Registrar a última vez<span className="sr-only">: {s.maintenance_catalog.name}</span>
                    </LinkButton>
                  )}
                  {manage && (
                    <details className="group mt-3" open={openItem === s.catalog_id || undefined}>
                      <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4 hover:decoration-accent-500">
                        {i?.vehicle_id ? "Editar meu intervalo" : i ? "Usar outro intervalo para este veículo" : "Configurar intervalo"}
                      </summary>
                      <div className="mt-3 max-w-xl animate-fade-up rounded-[16px] bg-slate-50 p-4 ring-1 ring-slate-200">
                        <IntervalForm action={saveUserInterval.bind(null, vehicleId, s.catalog_id)}
                          defaults={i?.vehicle_id ? { km: i.km_interval, months: i.months_interval, skm: i.severe_km_interval, smonths: i.severe_months_interval, notes: i.technical_notes } : undefined} />
                        {i?.vehicle_id && <div className="mt-3"><ConfirmForm action={removeUserInterval.bind(null, vehicleId, i.id)} label="Remover meu intervalo" question="Remover o seu intervalo? A previsão deste item é recalculada sem ele." confirm="Remover intervalo" /></div>}
                      </div>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      ))}
    </div>
  );
}

function ExpensesTab({ records }: { records: MaintenanceRecord[] }) {
  const byYear = new Map<string, { labor: number; parts: number }>();
  for (const r of records) {
    const y = r.performed_at.slice(0, 4);
    const cur = byYear.get(y) ?? { labor: 0, parts: 0 };
    cur.labor += r.labor_cost_cents; cur.parts += r.parts_cost_cents;
    byYear.set(y, cur);
  }
  const total = records.reduce((a, r) => a + r.total_cost_cents, 0);
  const years = [...byYear.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  return (
    <div className="grid gap-6 md:grid-cols-3">
      <Card className="p-5"><div className="text-sm text-slate-600">Total acumulado</div><div className="num mt-1 text-2xl font-semibold">{formatBRL(total)}</div><div className="mt-1 text-xs text-slate-500">{records.length} {plural(records.length, "serviço", "serviços")}</div></Card>
      <Card className="p-5 md:col-span-2">
        <h2 className="mb-3 font-bold">Por ano</h2>
        {years.length === 0 ? <p className="text-sm text-slate-500">Sem despesas registradas.</p> : (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-500"><th className="pb-2 font-medium">Ano</th><th className="pb-2 text-right font-medium">Mão de obra</th><th className="pb-2 text-right font-medium">Peças</th><th className="pb-2 text-right font-medium">Total</th></tr></thead>
            <tbody className="divide-y divide-slate-200">
              {years.map(([y, c]) => <tr key={y}><td className="num py-2">{y}</td><td className="num py-2 text-right">{formatBRL(c.labor)}</td><td className="num py-2 text-right">{formatBRL(c.parts)}</td><td className="num py-2 text-right font-medium">{formatBRL(c.labor + c.parts)}</td></tr>)}
            </tbody>
          </table>
        )}
        <p className="mt-4 text-xs text-slate-500"><Link href="/app/relatorios" className="text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4 hover:decoration-accent-500">Relatórios completos</Link> por mês, categoria, veículo e oficina.</p>
      </Card>
    </div>
  );
}

