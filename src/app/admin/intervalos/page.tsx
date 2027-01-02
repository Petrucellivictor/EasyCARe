import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth";
import { Card, EmptyState, Notice, PageHeader } from "@/components/ui/primitives";
import { ConfirmForm } from "@/components/ui/ConfirmForm";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { CONFIDENCE_LABEL, SOURCE_LABEL } from "@/lib/labels";
import { formatDate, formatKm } from "@/lib/format";
import type { ConfidenceLevel, RecommendationSource } from "@/lib/maintenance/engine";
import { deactivateInterval, saveInterval } from "../actions";

export const metadata: Metadata = { title: "Intervalos técnicos" };

interface Row {
  id: string; km_interval: number | null; months_interval: number | null; severe_km_interval: number | null; severe_months_interval: number | null;
  source_type: RecommendationSource; source_reference: string | null; confidence: ConfidenceLevel; created_at: string; year_from: number | null; year_to: number | null;
  maintenance_catalog: { name: string } | null;
  vehicle_models: { name: string; vehicle_makes: { name: string } | null } | null;
  vehicle_versions: { name: string; vehicle_models: { name: string; vehicle_makes: { name: string } | null } | null } | null;
}
const OFFICIAL: RecommendationSource[] = ["manufacturer_manual", "technical_bulletin", "trusted_technical", "complementary"];

export default async function IntervalsAdmin() {
  const ctx = await requireStaff(["admin"]);
  const [{ data }, { data: catalog }, { data: models }, { data: versions }] = await Promise.all([
    ctx.supabase.from("maintenance_intervals")
      .select("id, km_interval, months_interval, severe_km_interval, severe_months_interval, source_type, source_reference, confidence, created_at, year_from, year_to, maintenance_catalog(name), vehicle_models(name, vehicle_makes(name)), vehicle_versions(name, vehicle_models(name, vehicle_makes(name)))")
      .is("vehicle_id", null).eq("is_active", true).order("created_at", { ascending: false }).limit(300),
    ctx.supabase.from("maintenance_catalog").select("id, name").eq("is_active", true).order("sort_order"),
    ctx.supabase.from("vehicle_models").select("id, name, vehicle_makes(name)").eq("is_active", true).order("name"),
    ctx.supabase.from("vehicle_versions").select("id, name, vehicle_models(name, vehicle_makes(name))").eq("is_active", true).order("name"),
  ]);
  const list = (data ?? []) as unknown as Row[];
  const ml = ((models ?? []) as unknown as { id: string; name: string; vehicle_makes: { name: string } | null }[]).map((m) => ({ id: m.id, label: `${m.vehicle_makes?.name ?? ""} ${m.name}` })).sort((a, b) => a.label.localeCompare(b.label));
  const vl = ((versions ?? []) as unknown as { id: string; name: string; vehicle_models: { name: string; vehicle_makes: { name: string } | null } | null }[])
    .map((v) => ({ id: v.id, label: `${v.vehicle_models?.vehicle_makes?.name ?? ""} ${v.vehicle_models?.name ?? ""} ${v.name}` })).sort((a, b) => a.label.localeCompare(b.label));
  const target = (r: Row) => r.vehicle_versions ? `${r.vehicle_versions.vehicle_models?.vehicle_makes?.name ?? ""} ${r.vehicle_versions.vehicle_models?.name ?? ""} ${r.vehicle_versions.name}` : `${r.vehicle_models?.vehicle_makes?.name ?? ""} ${r.vehicle_models?.name ?? ""} (todas as versões)`;

  return (
    <>
      <PageHeader title="Intervalos técnicos" description="Recomendações por modelo ou versão. Sem fonte não há intervalo: o app mostra “não configurado” e o usuário pode informar o do manual." />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {list.length === 0 ? <EmptyState title="Nenhum intervalo técnico publicado" description="Cadastre marca e modelo em Base de veículos e depois publique aqui o intervalo com a referência da fonte." /> : (
            <Card className="divide-y divide-slate-200">
              {list.map((r) => (
                <div key={r.id} className="flex flex-wrap items-start justify-between gap-3 p-5 text-[15px] sm:px-6">
                  <div className="min-w-0">
                    <div><strong>{r.maintenance_catalog?.name}</strong> · {target(r)}{r.year_from ? <span className="num text-slate-600"> · {r.year_from} a {r.year_to ?? "atual"}</span> : null}</div>
                    <div className="num">{[r.km_interval && formatKm(r.km_interval), r.months_interval && `${r.months_interval} meses`].filter(Boolean).join(" ou ")}
                      {(r.severe_km_interval || r.severe_months_interval) && <span className="text-slate-600"> · severo: {[r.severe_km_interval && formatKm(r.severe_km_interval), r.severe_months_interval && `${r.severe_months_interval} meses`].filter(Boolean).join(" ou ")}</span>}</div>
                    <div className="text-[13px] text-slate-600">{SOURCE_LABEL[r.source_type]} · confiança {CONFIDENCE_LABEL[r.confidence].toLowerCase()} · {r.source_reference} · {formatDate(r.created_at)}</div>
                  </div>
                  <ConfirmForm action={deactivateInterval} fields={{ id: r.id }} label="Desativar" confirm="Desativar intervalo" question="Os veículos deixam de receber este intervalo. Para voltar, é preciso publicar o intervalo de novo." />
                </div>
              ))}
            </Card>
          )}
        </div>
        <Card className="h-fit p-5">
          <h2 className="mb-3 text-[19px] font-bold">Publicar intervalo</h2>
          {ml.length === 0 ? <Notice tone="info">Cadastre ao menos um modelo em Base de veículos.</Notice> : (
            <ActionForm action={saveInterval} submitLabel="Publicar" pendingText="Publicando…">
              <Field label="Item de manutenção" htmlFor="catalog_id" required><Select id="catalog_id" name="catalog_id" required defaultValue=""><option value="" disabled>Selecione</option>{((catalog ?? []) as { id: string; name: string }[]).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
              <Field label="Aplicar a" htmlFor="scope"><Select id="scope" name="scope" defaultValue="model"><option value="model">Modelo (todas as versões)</option><option value="version">Versão específica</option></Select></Field>
              <Field label="Modelo" htmlFor="model_id" hint="Usado quando “Aplicar a” = Modelo."><Select id="model_id" name="model_id" defaultValue=""><option value="">Não definido</option>{ml.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</Select></Field>
              <Field label="Versão" htmlFor="version_id" hint="Usado quando “Aplicar a” = Versão."><Select id="version_id" name="version_id" defaultValue=""><option value="">Não definido</option>{vl.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</Select></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="A cada (km ou horas)" hint="Em jet ski e lancha, o número vale como horas de motor." htmlFor="km_interval"><Input id="km_interval" name="km_interval" inputMode="numeric" className="num" /></Field>
                <Field label="Ou a cada (meses)" htmlFor="months_interval"><Input id="months_interval" name="months_interval" type="number" min={1} max={240} className="num" /></Field>
                <Field label="Uso severo (km ou horas)" htmlFor="severe_km_interval"><Input id="severe_km_interval" name="severe_km_interval" inputMode="numeric" className="num" /></Field>
                <Field label="Uso severo (meses)" htmlFor="severe_months_interval"><Input id="severe_months_interval" name="severe_months_interval" type="number" min={1} max={240} className="num" /></Field>
                <Field label="Ano-modelo inicial" htmlFor="year_from"><Input id="year_from" name="year_from" type="number" className="num" /></Field>
                <Field label="Ano-modelo final" htmlFor="year_to"><Input id="year_to" name="year_to" type="number" className="num" /></Field>
              </div>
              <Field label="Fonte" htmlFor="source_type" required><Select id="source_type" name="source_type">{OFFICIAL.map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}</Select></Field>
              <Field label="Referência da fonte" htmlFor="source_reference" required hint="Documento, edição e página. Ex.: Manual do proprietário 2023, p. 212."><Input id="source_reference" name="source_reference" required minLength={5} /></Field>
              <Field label="Confiança" htmlFor="confidence"><Select id="confidence" name="confidence" defaultValue="high">{Object.entries(CONFIDENCE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
              <Field label="Condições de uso" htmlFor="usage_conditions"><Input id="usage_conditions" name="usage_conditions" /></Field>
              <Field label="Notas técnicas" htmlFor="technical_notes"><Textarea id="technical_notes" name="technical_notes" className="min-h-16" /></Field>
            </ActionForm>
          )}
        </Card>
      </div>
    </>
  );
}
