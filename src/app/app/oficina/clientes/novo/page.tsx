import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireWorkshop } from "@/lib/workshop";
import { Card, Notice, PageHeader } from "@/components/ui/primitives";
import { KeepForm } from "@/components/workshop/KeepForm";
import { WalkInContact, WalkInVehicleFields } from "@/components/workshop/WalkInFields";
import { mustData } from "@/lib/db-result";
import { loadCatalogModels } from "@/lib/vehicle-catalog";
import { single } from "@/lib/search-params";
import { saveWalkIn } from "../../balcao-actions";

export const metadata: Metadata = { title: "Cadastrar cliente" };

export default async function NewWalkInPage({ searchParams }: { searchParams: Promise<{ cliente?: string; depois?: string }> }) {
  const { cliente, depois } = single(await searchParams);
  const w = await requireWorkshop();
  const agenda = depois === "agenda";
  let customer: { id: string; name: string } | null = null;
  if (cliente) {
    if (!/^[0-9a-f-]{36}$/i.test(cliente)) notFound();
    customer = mustData(await w.supabase.from("workshop_customers").select("id, name").eq("id", cliente).eq("workshop_id", w.workshop.id).not("org_id", "is", null).is("erased_at", null).maybeSingle(), "cliente") as { id: string; name: string } | null;
    if (!customer) notFound();
  }
  const catalog = await loadCatalogModels(w.supabase);
  return (
    <>
      <PageHeader eyebrow={w.workshop.name} title={customer ? `Novo veículo de ${customer.name}` : "Cadastrar cliente"}
        description={customer ? "O veículo entra no cadastro deste cliente na sua oficina." : "Para quem não usa o EasyCARe. O cliente acompanha a OS e aprova o orçamento por um link, sem criar conta."} />
      {w.workshop.status !== "approved" ? <Notice tone="warn">Sua oficina precisa estar aprovada para cadastrar clientes.</Notice> : (
        <Card className={`p-5 sm:p-6 ${customer ? "max-w-2xl" : "max-w-2xl lg:max-w-none"}`}>
          <KeepForm action={saveWalkIn} submitLabel={agenda ? "Salvar e marcar horário" : "Salvar e abrir OS"}>
            <input type="hidden" name="next" value={agenda ? "agenda" : "os"} />
            <div className={customer ? "" : "grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-10"}>
            {customer ? <input type="hidden" name="customer_id" value={customer.id} /> : <section className="space-y-4"><h2 className="text-[19px] font-bold">Cliente</h2><WalkInContact /></section>}
            <section className="space-y-4"><h2 className="text-[19px] font-bold">Veículo</h2><WalkInVehicleFields catalog={catalog} /></section>
            </div>
            {!customer && (
              <div className="rounded-[10px] bg-slate-50 p-3.5 text-[15px]">
                <p>Outras oficinas não veem este cadastro. Se o cliente pedir, você remove os dados pessoais na página dele.</p>
                <label className="mt-1 flex min-h-11 items-center gap-2.5"><input type="checkbox" name="consent" required className="size-5 shrink-0" /> O cliente sabe que a oficina guarda estes dados para o atendimento</label>
              </div>
            )}
          </KeepForm>
        </Card>
      )}
    </>
  );
}
