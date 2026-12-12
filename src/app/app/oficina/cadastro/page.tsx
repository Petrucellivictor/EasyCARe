import type { Metadata } from "next";
import { getWorkshopMemberships } from "@/lib/workshop";
import { Card, Notice, PageHeader } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { WorkshopFields } from "@/components/workshop/WorkshopFields";
import { createWorkshop } from "../actions";

export const metadata: Metadata = { title: "Cadastrar oficina" };

export default async function RegisterWorkshopPage() {
  const list = await getWorkshopMemberships();
  return (
    <>
      <PageHeader eyebrow="EasyCARe Oficina" title="Cadastrar minha oficina"
        description="Receba agendamentos, envie orçamentos para aprovação do cliente e registre o serviço direto no histórico do veículo." />
      {list.length > 0 && <div className="mb-5"><Notice tone="info">Você já faz parte de {list.map((m) => m.workshops.name).join(", ")}. Cadastre outra apenas se for uma oficina diferente.</Notice></div>}
      <Card className="max-w-3xl p-5 sm:p-6">
        <div className="mb-5"><Notice tone="info">Toda oficina passa por análise da equipe EasyCARe antes de aparecer na busca e receber agendamentos. Enquanto isso, você já pode configurar serviços e equipe.</Notice></div>
        <ActionForm action={createWorkshop} submitLabel="Enviar cadastro para análise" pendingText="Enviando…">
          <WorkshopFields />
        </ActionForm>
      </Card>
    </>
  );
}
