import { formatUsage, idLabel, isWatercraft, usageCopy } from "@/lib/usage";
import type { Metadata } from "next";
import { getContext } from "@/lib/auth";
import { fetchAll } from "@/lib/paginate";
import { getVehicleOr404 } from "@/lib/vehicles";
import { Logo } from "@/components/brand/Logo";
import { formatBRL, formatDate, formatPlate, plural, todayIso } from "@/lib/format";
import { FUEL_LABEL, PERFORMER_LABEL, TRANSMISSION_LABEL, VEHICLE_TYPE_LABEL } from "@/lib/labels";
import type { MaintenanceRecord } from "@/lib/types";
import { PrintButton } from "./PrintButton";

export const metadata: Metadata = { title: "Histórico do veículo" };

type PrintRecord = MaintenanceRecord & { maintenance_record_items: { maintenance_catalog: { name: string } }[]; maintenance_record_parts: { name: string; brand: string | null; reference: string | null; warranty_until: string | null }[] };

export default async function PrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getContext();
  const v = await getVehicleOr404(ctx.supabase, id);
  const records = await fetchAll<PrintRecord>((from, to) => ctx.supabase.from("maintenance_records")
    .select("*, maintenance_record_items(maintenance_catalog(name)), maintenance_record_parts(name, brand, reference, warranty_until)", { count: "exact" })
    .eq("vehicle_id", v.id).is("voided_at", null).order("performed_at").order("id").range(from, to).returns<PrintRecord[]>());
  const total = records.reduce((a, r) => a + r.total_cost_cents, 0);
  return (
    <div className="mx-auto max-w-3xl bg-panel p-8 text-sm print:p-0">
      <div className="no-print mb-6 flex justify-end"><PrintButton /></div>
      <header className="flex items-start justify-between border-b pb-4">
        <Logo />
        <div className="text-right text-[13px] text-slate-500">Histórico de manutenção<br />Emitido em {formatDate(todayIso())}</div>
      </header>
      <section className="mt-5">
        <h1 className="text-xl font-bold">{v.make_name} {v.model_name} {v.version_name ?? ""}</h1>
        <p className="text-slate-600">{VEHICLE_TYPE_LABEL[v.vehicle_type]} · {v.manufacture_year ?? "—"}/{v.model_year ?? "—"} · {v.fuel ? FUEL_LABEL[v.fuel] : "—"}{isWatercraft(v.vehicle_type) ? "" : <> · {v.transmission ? TRANSMISSION_LABEL[v.transmission] : "—"}</>} · {idLabel(v.vehicle_type)} <span className="num">{isWatercraft(v.vehicle_type) ? v.hull_registration ?? "não informada" : formatPlate(v.plate)}</span></p>
        <p className="mt-1">{usageCopy(v.vehicle_type).current}: <span className="num font-medium">{formatUsage(v.current_km, v.vehicle_type)}</span> · {records.length} {plural(records.length, "serviço", "serviços")} · Total <span className="num font-medium">{formatBRL(total)}</span></p>
      </section>
      <table className="mt-6 w-full border-collapse text-[13px]">
        <thead><tr className="border-b text-left"><th className="py-2 pr-2">Data</th><th className="py-2 pr-2">{isWatercraft(v.vehicle_type) ? "Horas" : "Km"}</th><th className="py-2 pr-2">Serviço</th><th className="py-2 pr-2">Responsável</th><th className="py-2 text-right">Valor</th></tr></thead>
        <tbody>
          {records.map((r) => (
            <tr key={r.id} className="border-b align-top">
              <td className="num py-2 pr-2 whitespace-nowrap">{formatDate(r.performed_at)}</td>
              <td className="num py-2 pr-2 whitespace-nowrap">{formatUsage(r.km, v.vehicle_type)}</td>
              <td className="py-2 pr-2"><div className="font-medium">{r.title}</div>
                {r.maintenance_record_items.length > 0 && <div className="text-slate-600">{r.maintenance_record_items.map((i) => i.maintenance_catalog.name).join(", ")}</div>}
                {r.maintenance_record_parts.length > 0 && <div className="text-slate-500">Peças: {r.maintenance_record_parts.map((p) => [p.name, p.brand, p.reference].filter(Boolean).join(" ")).join("; ")}</div>}
              </td>
              <td className="py-2 pr-2">{PERFORMER_LABEL[r.performer_type]}{r.provider_name ? `: ${r.provider_name}` : ""}</td>
              <td className="num py-2 text-right whitespace-nowrap">{formatBRL(r.total_cost_cents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-8 text-[11px] leading-relaxed text-slate-500">
        Documento gerado pelo EasyCARe a partir dos registros informados pelo proprietário e/ou oficinas. Este histórico não constitui laudo de procedência,
        vistoria cautelar ou garantia mecânica. Registros anulados não são exibidos.
      </p>
    </div>
  );
}
