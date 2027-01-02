import type { VehicleType } from "@/lib/types";
import { usageCopy } from "@/lib/usage";
import Link from "next/link";
import type { ReactNode } from "react";
import { Notice } from "@/components/ui/primitives";

interface RecordedItem { catalog_id: string; maintenance_catalog: { name: string } }
interface Plan { catalog_id: string; interval_id: string | null; baseline_record_id: string | null }

const LIST = new Intl.ListFormat("pt-BR", { type: "conjunction" });
const names = (items: RecordedItem[]) => LIST.format(items.map((i) => i.maintenance_catalog.name));

/** Resultado do registro conforme o que o banco gravou: só diz que o ciclo recomeçou quando ele recomeçou. */
export function RecordedNotice({ vehicleId, record, schedules, failed, manage, type }: {
  vehicleId: string; record: { id: string; maintenance_record_items: RecordedItem[] }; schedules: Plan[]; failed: boolean; manage: boolean; type: VehicleType;
}) {
  const wrap = (tone: "success" | "warn", children: ReactNode) => <div className="mb-4"><Notice tone={tone}>{children}</Notice></div>;
  if (failed) return wrap("warn", `O serviço foi registrado, mas as previsões não foram recalculadas. Não registre de novo: atualize ${usageCopy(type).the} para tentar outra vez.`);

  const items = record.maintenance_record_items;
  if (items.length === 0) return wrap("success", "Manutenção registrada no histórico. Nenhum item do plano foi marcado, por isso as previsões não mudaram.");

  const plan = new Map(schedules.map((s) => [s.catalog_id, s]));
  const missing = items.filter((i) => !plan.get(i.catalog_id)?.interval_id);
  const planned = items.filter((i) => plan.get(i.catalog_id)?.interval_id);
  const restarted = planned.filter((i) => plan.get(i.catalog_id)?.baseline_record_id === record.id);
  const older = planned.filter((i) => !restarted.includes(i)); // já havia um serviço mais recente
  return wrap("success", (
    <>
      <p>
        Manutenção registrada.
        {restarted.length > 0 && ` O ciclo foi reiniciado e a previsão foi recalculada: ${names(restarted)}.`}
        {older.length > 0 && ` A contagem continua pelo serviço mais recente: ${names(older)}.`}
        {missing.length > 0 && ` Ainda sem previsão, porque falta o intervalo do manual: ${names(missing)}.`}
        {missing.length > 0 && !manage && " Peça a quem gerencia a conta para configurar."}
      </p>
      {missing.length > 0 && manage && (
        <Link href={`/app/veiculos/${vehicleId}?aba=manutencoes&item=${missing[0].catalog_id}#item-${missing[0].catalog_id}`}
          className="mt-1 inline-flex min-h-11 items-center font-semibold underline decoration-2 underline-offset-4">
          Configurar intervalo{missing.length > 1 ? ` de ${missing[0].maintenance_catalog.name}` : ""}
        </Link>
      )}
    </>
  ));
}
