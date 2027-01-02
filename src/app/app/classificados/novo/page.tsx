import type { Metadata } from "next";
import Link from "next/link";
import { CarFront } from "lucide-react";
import { canManage, getContext } from "@/lib/auth";
import { Card, EmptyState, LinkButton, Notice, PageHeader } from "@/components/ui/primitives";
import { StableForm } from "@/components/listing/StableForm";
import { ListingFields } from "@/components/listing/ListingFields";
import { VehiclePicker } from "@/components/listing/VehiclePicker";
import { vehicleLabel } from "@/lib/format";
import { formatUsage, vehicleIdText } from "@/lib/usage";
import { normalizePhone } from "@/lib/listings";
import type { Vehicle } from "@/lib/types";
import { createListing } from "../actions";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Anunciar veículo" };
type Row = Pick<Vehicle, "id" | "make_name" | "model_name" | "version_name" | "model_year" | "plate" | "hull_registration" | "current_km" | "vehicle_type">;

export default async function NewListingPage({ searchParams }: { searchParams: Promise<{ veiculo?: string }> }) {
  const { veiculo } = single(await searchParams);
  const ctx = await getContext();
  const header = <PageHeader eyebrow={<Link href="/app/classificados?aba=meus" className="-my-3 inline-flex min-h-11 items-center hover:underline">Meus anúncios</Link>} title="Anunciar veículo" description="Primeiro o anúncio, depois as fotos e a análise dos documentos. Nada vai ao ar antes da aprovação." />;
  if (!canManage(ctx.role)) return <>{header}<Notice tone="info">Peça a um titular, administrador ou gestor da conta para criar o anúncio.</Notice></>;
  const [{ data }, { data: active }] = await Promise.all([
    ctx.supabase.from("vehicles").select("id, make_name, model_name, version_name, model_year, plate, hull_registration, current_km, vehicle_type").eq("org_id", ctx.org.id).is("archived_at", null).order("created_at"),
    ctx.supabase.from("vehicle_listings").select("vehicle_id").eq("org_id", ctx.org.id).in("status", ["draft", "pending_verification", "published", "paused"]),
  ]);
  const busy = new Set(((active ?? []) as { vehicle_id: string }[]).map((a) => a.vehicle_id));
  const free = ((data ?? []) as Row[]).filter((v) => !busy.has(v.id));
  if (free.length === 0) {
    const any = (data ?? []).length > 0;
    return <>{header}<EmptyState icon={<CarFront className="size-6" />} title={any ? "Todos os veículos já têm anúncio" : "Sua garagem está vazia"}
      description={any ? "Cada veículo pode ter um anúncio ativo por vez." : "Cadastre o veículo na garagem para poder anunciar."}
      action={any ? <LinkButton href="/app/classificados?aba=meus">Ver meus anúncios</LinkButton> : <LinkButton href="/app/veiculos/novo">Cadastrar veículo</LinkButton>} /></>;
  }
  const phone = normalizePhone(ctx.profile?.phone);
  return (
    <>
      {header}
      <Card className="max-w-3xl p-5 sm:p-6">
        <StableForm action={createListing} submitLabel="Criar rascunho e enviar fotos" pendingText="Criando…" variant="accent" className="space-y-5">
          <VehiclePicker initial={veiculo} titleField="title" vehicles={free.map((v) => ({
            id: v.id, type: v.vehicle_type, name: vehicleLabel(v), detail: `${vehicleIdText(v)} · ${formatUsage(v.current_km, v.vehicle_type)}`,
            title: [v.make_name, v.model_name, v.version_name, v.model_year].filter(Boolean).join(" ").slice(0, 120),
          }))} />
          <ListingFields v={{ title: "", price_cents: null, description: null, condition: null, city: "", state: "", contact_name: ctx.profile?.full_name ?? "",
            contact_phone: phone && /^[1-9]\d{9,10}$/.test(phone) ? phone : null, contact_email: ctx.user.email ?? null, contact_whatsapp: false, show_maintenance_history: false }} />
        </StableForm>
      </Card>
    </>
  );
}
