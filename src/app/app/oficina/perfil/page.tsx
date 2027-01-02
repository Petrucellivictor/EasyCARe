import { ScrollNav } from "@/components/ui/ScrollNav";
import type { Metadata } from "next";
import { Trash2 } from "lucide-react";
import { requireWorkshop, canManageWorkshop } from "@/lib/workshop";
import { Card, LinkButton, Notice, PageHeader } from "@/components/ui/primitives";
import { ConfirmForm } from "@/components/ui/ConfirmForm";
import { Field, Input } from "@/components/ui/form";
import { HoursEditor } from "@/components/workshop/HoursEditor";
import { KeepForm } from "@/components/workshop/KeepForm";
import { LocationForm } from "@/components/workshop/LocationForm";
import { PhotoInput } from "@/components/workshop/PhotoInput";
import { WorkshopFields } from "@/components/workshop/WorkshopFields";
import { WORKSHOP_STATUS_LABEL } from "@/lib/labels";
import { workshopFileLinks } from "@/lib/workshop-files";
import { addWorkshopPhotos, removeWorkshopPhoto, saveCertifications, updateWorkshop } from "../actions";

export const metadata: Metadata = { title: "Dados da oficina" };

const SECTIONS = [["dados", "Dados"], ["certificacoes", "Certificações"], ["localizacao", "Localização"], ["fotos", "Fotos"], ["horarios", "Horários"]] as const;

export default async function WorkshopProfilePage() {
  const w = await requireWorkshop();
  const manage = canManageWorkshop(w.wsRole);
  const { data } = await w.supabase.from("workshop_photos").select("id, path").eq("workshop_id", w.workshop.id).order("created_at");
  const photos = (data ?? []) as { id: string; path: string }[];
  const urls = await workshopFileLinks(w.supabase, photos.map((p) => p.path));
  const left = 12 - photos.length;
  return (
    <>
      <PageHeader eyebrow={w.workshop.name} title="Dados da oficina" description={<>Situação: <strong>{WORKSHOP_STATUS_LABEL[w.workshop.status]}</strong>. É o que os clientes veem no perfil público.</>}
        actions={w.workshop.status === "approved" ? <LinkButton variant="secondary" href={`/app/oficinas/${w.workshop.id}`}>Ver como cliente</LinkButton> : undefined} />
      {!manage && <div className="mb-5"><Notice tone="info">Somente responsável ou gerente pode alterar estes dados.</Notice></div>}
      <ScrollNav label="Seções dos dados da oficina" className="-mx-4 mb-6 border-b border-slate-300 px-4 sm:mx-0 sm:px-0">
        <ul className="flex min-w-max gap-5 sm:gap-6">{SECTIONS.map(([id, label]) => <li key={id}><a href={`#${id}`} className="inline-flex min-h-12 min-w-11 items-center text-[15px] font-medium text-slate-600 hover:text-ink focus-visible:-outline-offset-2">{label}</a></li>)}</ul>
      </ScrollNav>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Card id="dados" className="scroll-mt-24 p-5 sm:p-6">
            <h2 className="mb-4 text-[22px] font-bold">Dados e contato</h2>
            {manage && w.workshop.status === "approved" && <div className="mb-4"><Notice tone="info">Mudar o nome, a razão social ou o CNPJ manda a oficina de volta para análise. Os outros dados podem mudar a qualquer momento.</Notice></div>}
            <KeepForm action={updateWorkshop} submitLabel="Salvar dados" submitDisabled={!manage}>
              <fieldset disabled={!manage} className="min-w-0 space-y-4"><WorkshopFields w={w.workshop} /></fieldset>
            </KeepForm>
          </Card>
          <Card id="certificacoes" className="scroll-mt-24 p-5 sm:p-6">
            <h2 className="mb-4 text-[22px] font-bold">Certificações</h2>
            <KeepForm action={saveCertifications} submitLabel="Salvar certificações" submitDisabled={!manage}>
              <Field label="Cursos e selos da equipe" htmlFor="certifications" hint="Separe por vírgula. Informadas pela própria oficina, sem verificação do EasyCARe."><Input id="certifications" name="certifications" defaultValue={w.workshop.certifications.join(", ")} disabled={!manage} /></Field>
            </KeepForm>
          </Card>
          <Card id="localizacao" className="scroll-mt-24 p-5 sm:p-6">
            <h2 className="mb-1 text-[22px] font-bold">Localização no mapa</h2>
            <p className="mb-4 text-[15px] text-slate-600">Usada na rota até a oficina e na busca por distância.</p>
            <LocationForm latitude={w.workshop.latitude} longitude={w.workshop.longitude} disabled={!manage} />
          </Card>
        </div>
        <div className="space-y-6">
          <Card id="fotos" className="scroll-mt-24 p-5 sm:p-6">
            <h2 className="mb-1 text-[22px] font-bold">Fotos</h2>
            <p className="mb-4 text-[15px] text-slate-600">Fachada, boxes e equipe. A primeira foto aparece na busca.</p>
            {photos.length > 0 && (
              <ul className="mb-4 grid grid-cols-3 gap-2">
                {photos.map((p, i) => (
                  <li key={p.id} className="group relative aspect-[4/3] overflow-hidden rounded-xl bg-slate-100 has-[form]:col-span-full has-[form]:aspect-auto">
                    {/* eslint-disable-next-line @next/next/no-img-element -- rota que confere o acesso e assina a URL */}
                    {urls.has(p.path) && <img src={urls.get(p.path)} alt={`Foto ${i + 1} da oficina`} className="size-full object-cover group-has-[form]:h-40" />}
                    {manage && <ConfirmForm action={removeWorkshopPhoto} fields={{ id: p.id }} ariaLabel={`Excluir foto ${i + 1}`} className="p-3" openerClassName="absolute top-1 right-1 grid size-11 place-items-center"
                      label={<span className="grid size-8 place-items-center rounded-lg bg-brand-950/80 text-white"><Trash2 className="size-4" /></span>} question="Excluir esta foto? Não dá para desfazer." confirm="Excluir foto" />}
                  </li>
                ))}
              </ul>
            )}
            {!manage ? null : left > 0 ? <KeepForm action={addWorkshopPhotos} submitLabel="Enviar fotos" pendingText="Enviando…" variant="secondary" resetOnOk><PhotoInput name="photos" max={Math.min(6, left)} label={photos.length ? "Adicionar mais fotos" : "Adicionar fotos"} hint={`Cabem mais ${left}. Envie até ${Math.min(6, left)} por vez.`} /></KeepForm>
              : <p className="text-[15px] text-slate-600">A galeria está cheia (12 fotos). Exclua uma para enviar outra.</p>}
          </Card>
          <Card id="horarios" className="scroll-mt-24 p-5 sm:p-6">
            <h2 className="mb-1 text-[22px] font-bold">Horário de funcionamento</h2>
            <p className="mb-3 text-[15px] text-slate-600">Com os horários preenchidos, o cliente só escolhe horários com vaga. Horário de Brasília.</p>
            <HoursEditor hours={w.workshop.opening_hours} bays={w.workshop.bays} disabled={!manage} />
          </Card>
        </div>
      </div>
    </>
  );
}
