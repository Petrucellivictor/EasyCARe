import { redirect } from "next/navigation";
import { getContext } from "@/lib/auth";
import { vehicleAccess } from "@/lib/telemetry/access";
import { getVehicleOr404 } from "@/lib/vehicles";
import { Card, PageHeader } from "@/components/ui/primitives";
import { VehicleForm } from "@/components/vehicle/VehicleForm";
import { updateVehicle } from "../../actions";
import { vehicleLabel } from "@/lib/format";

export default async function EditVehiclePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getContext();
  const vehicle = await getVehicleOr404(ctx.supabase, id);
  if (!(await vehicleAccess(ctx.supabase, vehicle.id)).manage) redirect(`/app/veiculos/${vehicle.id}`);
  return (
    <>
      <PageHeader eyebrow={vehicleLabel(vehicle)} title="Editar veículo" description="A quilometragem é atualizada pelo botão “Atualizar km”, para manter o histórico de leituras." />
      <Card className="p-5 sm:p-8"><VehicleForm action={updateVehicle.bind(null, vehicle.id)} vehicle={vehicle} submitLabel="Salvar alterações" /></Card>
    </>
  );
}
