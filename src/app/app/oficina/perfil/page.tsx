import type { Metadata } from "next";
import { requireWorkshop, canManageWorkshop } from "@/lib/workshop";
import { Card, Notice, PageHeader } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { WorkshopFields } from "@/components/workshop/WorkshopFields";
import { WORKSHOP_STATUS_LABEL } from "@/lib/labels";
import { updateWorkshop } from "../actions";

export const metadata: Metadata = { title: "Dados da oficina" };

export default async function WorkshopProfilePage() {
  const w = await requireWorkshop();
  const manage = canManageWorkshop(w.wsRole);
  return (
    <>
      <PageHeader eyebrow={w.workshop.name} title="Dados da oficina" description={<>Situação: <strong>{WORKSHOP_STATUS_LABEL[w.workshop.status]}</strong>. Estes dados aparecem no perfil público quando a oficina está aprovada.</>} />
      <Card className="max-w-3xl p-5 sm:p-6">
        {!manage && <div className="mb-4"><Notice tone="info">Somente responsável ou gerente pode alterar estes dados.</Notice></div>}
        <ActionForm action={updateWorkshop} submitLabel="Salvar dados">
          <fieldset disabled={!manage} className="space-y-4"><WorkshopFields w={w.workshop} /></fieldset>
        </ActionForm>
      </Card>
    </>
  );
}
