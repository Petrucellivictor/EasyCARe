import type { Metadata } from "next";
import { Warehouse } from "lucide-react";
import { getContext, canManage } from "@/lib/auth";
import { Card, EmptyState, LinkButton, Notice, PageHeader } from "@/components/ui/primitives";
import { VehicleForm } from "@/components/vehicle/VehicleForm";
import { loadCatalogModels } from "@/lib/vehicle-catalog";
import { createVehicle } from "../actions";
import { plural } from "@/lib/format";

export const metadata: Metadata = { title: "Cadastrar veículo" };

export default async function NewVehiclePage() {
  const ctx = await getContext();
  const max = ctx.plan?.max_vehicles ?? null;
  const catalog = await loadCatalogModels(ctx.supabase);
  const atLimit = max != null && ctx.vehicleCount >= max;
  return (
    <>
      <PageHeader eyebrow="Minha garagem" title="Cadastrar veículo" description="Carro, moto, picape, van, caminhão, ônibus, jet ski ou lancha, a combustão ou elétrico. O essencial leva menos de um minuto." />
      {!canManage(ctx.role) ? (
        <Notice tone="warn">Seu papel nesta conta não permite cadastrar veículos.</Notice>
      ) : atLimit ? (
        <EmptyState icon={<Warehouse className="size-6" />} title="Sua garagem está cheia"
          description={`Seu plano ${ctx.plan?.name} permite até ${max} ${plural(max, "veículo ativo", "veículos ativos")} e você já tem ${ctx.vehicleCount}. Mude de plano ou arquive um veículo para abrir espaço. O histórico do arquivado fica guardado.`}
          action={<div className="flex flex-wrap justify-center gap-2"><LinkButton href="/app/assinatura">Ver planos</LinkButton><LinkButton href="/app/garagem" variant="secondary">Voltar à garagem</LinkButton></div>} />
      ) : (
        <Card className="p-5 sm:p-8"><VehicleForm action={createVehicle} submitLabel="Cadastrar veículo" catalog={catalog} /></Card>
      )}
    </>
  );
}
