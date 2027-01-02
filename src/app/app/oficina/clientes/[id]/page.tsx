import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { canManageWorkshop, requireWorkshop } from "@/lib/workshop";
import { Card, EmptyState, LinkButton, Notice, PageHeader } from "@/components/ui/primitives";
import { ConfirmForm } from "@/components/ui/ConfirmForm";
import { KeepForm } from "@/components/workshop/KeepForm";
import { Fold } from "@/components/workshop/Fold";
import { WalkInContact, WalkInVehicleFields, type WalkInVehicle } from "@/components/workshop/WalkInFields";
import { TwinShot } from "@/components/twin/TwinShot";
import { Plate } from "@/components/vehicle/Plate";
import { isMissingObject, mustData } from "@/lib/db-result";
import { formatDate, formatDateTime, vehicleLabel } from "@/lib/format";
import { SO_STATUS_LABEL } from "@/lib/labels";
import type { ServiceOrderStatus } from "@/lib/types";
import { formatUsage } from "@/lib/usage";
import { loadCatalogModels } from "@/lib/vehicle-catalog";
import { decideClaim, editWalkIn, eraseWalkIn } from "../../balcao-actions";

export const metadata: Metadata = { title: "Cliente" };

interface Customer { id: string; name: string; phone: string | null; email: string | null; created_at: string; org_id: string; service_orders: { id: string; number: number; status: ServiceOrderStatus; created_at: string }[] }

/** Só cliente sem o app tem página própria: dados e veículos de quem usa o app são mantidos pela conta dele. */
export default async function WalkInCustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const w = await requireWorkshop();
  const c = mustData(await w.supabase.from("workshop_customers").select("id, name, phone, email, created_at, org_id, service_orders(id, number, status, created_at)")
    .eq("id", id).eq("workshop_id", w.workshop.id).not("org_id", "is", null).is("erased_at", null).maybeSingle(), "cliente") as unknown as Customer | null;
  if (!c) {
    // Endereço guardado de quem já assumiu o cadastro: passou a ser cliente do app.
    const now = mustData(await w.supabase.from("workshop_customers").select("user_id").eq("id", id).eq("workshop_id", w.workshop.id).maybeSingle(), "cliente") as { user_id: string | null } | null;
    if (now?.user_id) redirect("/app/oficina/clientes");
    notFound();
  }
  const [vehicleRes, catalog, claimRes, waitingRes] = await Promise.all([
    w.supabase.from("vehicles").select("id, vehicle_type, make_name, model_name, model_year, plate, hull_registration, fuel, color, current_km").eq("org_id", c.org_id).is("archived_at", null).order("created_at"),
    loadCatalogModels(w.supabase),
    w.supabase.rpc("pending_walk_in_claim", { p_customer: c.id }).maybeSingle(),
    w.supabase.from("walk_in_claims").select("id").eq("customer_id", c.id).eq("status", "pending").maybeSingle(),
  ]);
  const vehicles = mustData(vehicleRes, "veículos do cliente") as (WalkInVehicle & { current_km: number })[];
  const claim = (isMissingObject(claimRes.error) ? null : mustData(claimRes, "pedido do cliente")) as { id: string; full_name: string | null; email: string; created_at: string } | null;
  const waiting = !isMissingObject(waitingRes.error) && mustData(waitingRes, "pedido do cliente") !== null && !canManageWorkshop(w.wsRole);
  const orders = [...c.service_orders].sort((a, b) => b.number - a.number);
  const open = w.workshop.status === "approved";
  return (
    <>
      <Link href="/app/oficina/clientes" className="-mt-2 inline-flex min-h-11 items-center gap-1 text-[15px] font-medium text-slate-600 hover:text-ink"><ChevronLeft className="size-4" aria-hidden /> Clientes</Link>
      <PageHeader eyebrow="Cliente sem o app" title={c.name} description={<>Cadastrado em <span className="num">{formatDate(c.created_at)}</span>. Outras oficinas não veem estes dados.</>}
        actions={open && <LinkButton variant="secondary" href={`/app/oficina/clientes/novo?cliente=${c.id}`}>Adicionar veículo</LinkButton>} />
      {waiting && <div className="mb-6"><Notice tone="info">Alguém com o link da OS pediu estes veículos na própria conta. Só o responsável ou o gerente da oficina confere quem pediu e responde. Peça a um deles para abrir esta página.</Notice></div>}
      {claim && (
        <Card className="mb-6 p-5 text-[15px] sm:p-6">
          <h2 className="text-[22px] font-bold">Pedido para levar os veículos</h2>
          <p className="mt-1"><strong className="break-words">{claim.full_name ?? "Sem nome na conta"}</strong>, <span className="break-all">{claim.email}</span>, abriu o link de uma OS e pediu estes veículos na própria conta em <span className="num">{formatDateTime(claim.created_at)}</span>.</p>
          <p className="mt-2 text-slate-600">Quem recebe o link pode repassar para outra pessoa. Confirme só se tiver certeza de que é {c.name}: na dúvida, ligue para o telefone do cadastro. {c.email && (c.email.toLowerCase() === claim.email.toLowerCase() ? "O e-mail é o mesmo do cadastro." : "O e-mail é diferente do que está no cadastro.")}</p>
          <p className="mt-2 mb-4 text-slate-600">Ao confirmar, todos os veículos deste cadastro, com horários e histórico, passam para a conta. As OS continuam na oficina, os links são encerrados e o cliente passa a responder pelo app.</p>
          <div className="flex flex-wrap items-start gap-2">
            <ConfirmForm action={decideClaim} fields={{ id: c.id, claim: claim.id, accept: "yes" }} variant="secondary" label="Confirmar" ariaLabel="Confirmar o pedido" confirm="Passar os veículos" question={`Passar os veículos de ${c.name} para a conta de ${claim.email}? Não dá para desfazer.`} />
            <ConfirmForm action={decideClaim} fields={{ id: c.id, claim: claim.id, accept: "no" }} label="Recusar" ariaLabel="Recusar o pedido" confirm="Recusar pedido" question="Recusar o pedido? Nada muda no cadastro e a pessoa é avisada." />
          </div>
        </Card>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section aria-labelledby="veiculos" className="space-y-3">
          <h2 id="veiculos" className="text-[22px] font-bold">Veículos</h2>
          {vehicles.length === 0 ? <EmptyState title="Nenhum veículo ativo" description="Adicione um veículo para abrir uma OS ou marcar um horário." /> : vehicles.map((v) => (
            <Card key={v.id} className="p-5">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2"><TwinShot type={v.vehicle_type} electric={v.fuel === "electric"} solid className="h-32 w-full sm:h-28 sm:w-52" /><Plate plate={v.plate} hull={v.hull_registration} type={v.vehicle_type} size="sm" />
                <div className="min-w-0 flex-1 basis-44"><h3 className="font-display text-lg leading-tight font-semibold">{vehicleLabel(v)}</h3><p className="num text-[15px] text-slate-600">{formatUsage(v.current_km, v.vehicle_type)}</p></div></div>
              {open && <div className="mt-3 flex flex-wrap gap-2"><LinkButton href={`/app/oficina/os/nova?veiculo=${v.id}`}>Abrir OS</LinkButton><LinkButton variant="secondary" href={`/app/oficina/agenda/novo?veiculo=${v.id}`}>Marcar horário</LinkButton></div>}
              <Fold label={<>Corrigir dados<span className="sr-only"> de {vehicleLabel(v)}</span></>} className="mt-1"><div className="pt-3">
                <KeepForm action={editWalkIn} submitLabel="Salvar veículo" variant="secondary">
                  <input type="hidden" name="id" value={c.id} /><input type="hidden" name="vehicle_id" value={v.id} />
                  <input type="hidden" name="name" value={c.name} /><input type="hidden" name="phone" value={c.phone ?? ""} /><input type="hidden" name="email" value={c.email ?? ""} />
                  <WalkInVehicleFields vehicle={v} catalog={catalog} />
                </KeepForm>
              </div></Fold>
            </Card>
          ))}
        </section>
        <div className="space-y-6">
          <Card className="p-5"><h2 className="mb-3 text-[19px] font-bold">Contato</h2>
            <KeepForm action={editWalkIn} submitLabel="Salvar contato" variant="secondary"><input type="hidden" name="id" value={c.id} /><WalkInContact name={c.name} phone={c.phone ?? ""} email={c.email ?? ""} /></KeepForm></Card>
          <Card className="p-5 text-[15px]"><h2 className="text-[19px] font-bold">Ordens de serviço</h2>
            {orders.length === 0 ? <p className="mt-1 text-slate-600">Nenhuma OS ainda.</p> : <ul className="mt-1 divide-y divide-slate-200">{orders.map((o) => <li key={o.id}><Link href={`/app/oficina/os/${o.id}`} className="flex min-h-12 items-center justify-between gap-3 py-1.5 hover:text-brand-700"><span><b className="num">#{o.number}</b> {SO_STATUS_LABEL[o.status]}</span><span className="num text-slate-600">{formatDate(o.created_at)}</span></Link></li>)}</ul>}</Card>
          {canManageWorkshop(w.wsRole) && <Card className="p-5 text-[15px]"><h2 className="text-[19px] font-bold">Remover dados do cliente</h2>
            <p className="mt-1 mb-3 text-slate-600">Use quando o cliente pedir. Nome, contato, placa, observações, diagnósticos, fotos e arquivos são apagados. Ficam datas, itens, peças e valores das OS, sem identificação.</p>
            <ConfirmForm action={eraseWalkIn} fields={{ id: c.id }} variant="danger" label="Remover dados" confirm="Remover agora" question={`Remover os dados de ${c.name}? Não dá para desfazer.`} /></Card>}
        </div>
      </div>
    </>
  );
}
