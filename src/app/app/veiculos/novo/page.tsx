import type { Metadata } from "next";
import Link from "next/link";
import { getContext, canManage } from "@/lib/auth";
import { PageHeader, Notice, Card } from "@/components/ui/primitives";
import { VehicleForm } from "@/components/vehicle/VehicleForm";
import { createVehicle } from "../actions";

export const metadata: Metadata = { title: "Cadastrar veículo" };

export default async function NewVehiclePage() {
  const ctx = await getContext();
  const max = ctx.plan?.max_vehicles ?? null;
  const atLimit = max != null && ctx.vehicleCount >= max;
  return (
    <>
      <PageHeader eyebrow="Minha garagem" title="Cadastrar veículo" description="Carros, motos, picapes, vans, caminhões e ônibus. Quanto mais completo o cadastro, mais preciso o planejamento." />
      {!canManage(ctx.role) ? (
        <Notice tone="warn">Seu papel nesta conta não permite cadastrar veículos.</Notice>
      ) : atLimit ? (
        <Notice tone="warn">
          Seu plano {ctx.plan?.name} permite até {max} veículo(s) ativo(s) e você já tem {ctx.vehicleCount}.{" "}
          <Link href="/app/assinatura" className="font-medium underline">Ver planos</Link> ou arquive um veículo para liberar a vaga.
        </Notice>
      ) : (
        <Card className="p-5 sm:p-8"><VehicleForm action={createVehicle} submitLabel="Cadastrar veículo" /></Card>
      )}
    </>
  );
}
