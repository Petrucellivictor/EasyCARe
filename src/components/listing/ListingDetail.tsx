import Link from "next/link";
import { FileCheck2, Flag, MapPin, PencilLine } from "lucide-react";
import { Card, Notice, buttonClass } from "@/components/ui/primitives";
import { Field, Select, Textarea } from "@/components/ui/form";
import { Plate } from "@/components/vehicle/Plate";
import { FUEL_LABEL, TRANSMISSION_LABEL, VEHICLE_TYPE_LABEL } from "@/lib/labels";
import { formatBRL, formatDay } from "@/lib/format";
import { formatUsage, isWatercraft, usageCopy } from "@/lib/usage";
import {
  CONDITION_LABEL, LISTING_STATUS_LABEL, REPORT_KIND_LABEL, REPORT_KINDS, verifiedText, VERIFIED_SHORT, yearsLabel, type HistorySummary, type ListingDetailData,
} from "@/lib/listings";
import { reportListing } from "@/app/app/classificados/actions";
import { CompareBar, CompareToggle } from "./CompareControls";
import { ContactPanel } from "./ContactPanel";
import { FavoriteButton } from "./FavoriteButton";
import { Gallery } from "./Gallery";
import { HistoryPanel } from "./HistoryPanel";
import { ListingImage } from "./ListingImage";
import { StableForm } from "./StableForm";

export interface Viewer { loggedIn: boolean; favorite: boolean; name: string; contact: string }

export function ListingDetail({ l, history, viewer, base, raisedBar }: { l: ListingDetailData; history: HistorySummary | null; viewer: Viewer; base: string; raisedBar: boolean }) {
  const v = l.vehicle;
  const water = isWatercraft(v.vehicle_type);
  const live = l.status === "published";
  const main: [string, string][] = [
    [usageCopy(v.vehicle_type).noun, formatUsage(v.current_km, v.vehicle_type)], ["Ano", yearsLabel(v)], ["Combustível", v.fuel ? FUEL_LABEL[v.fuel] : "Não informado"], ...(water && !v.transmission ? [] : [["Câmbio", v.transmission ? TRANSMISSION_LABEL[v.transmission] : "Não informado"] as [string, string]]),
  ];
  const more: [string, string][] = ([["Motor", v.engine ?? ""], ["Cor", v.color ?? ""], ["Categoria", v.category ?? ""], ["Conservação (pelo vendedor)", l.condition ? CONDITION_LABEL[l.condition] : ""]] as [string, string][]).filter(([, x]) => x);
  return (
    <>
      {!live && <div className="mb-5"><Notice tone="warn">Prévia. Situação: {LISTING_STATUS_LABEL[l.status].toLowerCase()}. Só a sua conta e a equipe do EasyCARe veem esta página.</Notice></div>}
      {l.is_demo && <div className="mb-5"><Notice tone="info">Anúncio de demonstração. O veículo não existe e não está à venda.</Notice></div>}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_352px] lg:grid-rows-[auto_1fr]">
        <div className="min-w-0">
          {l.photos.length > 0 ? <Gallery photos={l.photos} title={l.title} /> : (
            <div className="relative">
              <ListingImage photoId={null} type={v.vehicle_type} alt="" className="aspect-[16/9] rounded-xl" />
              <span className="absolute bottom-3 left-3 rounded-lg bg-panel/90 px-3 py-1 text-[13px] font-semibold text-slate-600">Ilustração. O vendedor não enviou fotos.</span>
            </div>
          )}
        </div>
        <aside className="lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1"><Summary l={l} viewer={viewer} live={live} /></aside>
        <div className="min-w-0 space-y-6">
          <Card className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h2 className="text-[22px] font-bold">{v.make_name} {v.model_name}</h2><p className="text-[15px] text-slate-600">{[VEHICLE_TYPE_LABEL[v.vehicle_type], v.version_name].filter(Boolean).join(" · ")}</p></div>
              {(v.plate || v.hull_registration) && <Plate plate={v.plate} hull={v.hull_registration} type={v.vehicle_type} />}
            </div>
            <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
              {main.map(([k, x]) => <div key={k}><dt className="text-sm text-slate-600">{k}</dt><dd className={`num mt-0.5 leading-tight font-bold ${x === "Não informado" ? "text-base text-slate-600" : "text-[22px]"}`}>{x}</dd></div>)}
            </dl>
            {more.length > 0 && (
              <dl className="mt-5 grid gap-x-8 border-t border-slate-200 pt-2 sm:grid-cols-2">
                {more.map(([k, x]) => <div key={k} className="flex items-baseline justify-between gap-4 py-2 text-[15px]"><dt className="text-slate-600">{k}</dt><dd className={`text-right font-semibold ${/\d/.test(x) ? "num" : ""}`}>{x}</dd></div>)}
              </dl>
            )}
            <p className="mt-3 text-sm text-slate-600">{water ? "Horas de motor informadas" : "Quilometragem informada"} em {formatDay(v.current_km_updated_at)}. {water ? "A inscrição" : "A placa"} aparece parcial por segurança.</p>
          </Card>
          {l.description && <Card className="p-5 sm:p-6"><h2 className="mb-3 text-[22px] font-bold">Descrição do vendedor</h2><p className="text-[15px] leading-relaxed break-words whitespace-pre-line text-slate-700">{l.description}</p></Card>}
          {history && <HistoryPanel h={history} type={v.vehicle_type} />}
          {live && !l.is_own && (viewer.loggedIn ? (
            <details className="group text-sm">
              <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold text-slate-600 hover:text-ink [&::-webkit-details-marker]:hidden"><Flag className="size-4" aria-hidden /> Denunciar anúncio</summary>
              <Card className="mt-2 p-5">
                <StableForm action={reportListing.bind(null, l.id)} submitLabel="Enviar denúncia" variant="danger" hideOnOk>
                  <Field label="Motivo" htmlFor="r-kind" required><Select id="r-kind" name="kind" defaultValue="" required><option value="" disabled>Escolha</option>{REPORT_KINDS.map((k) => <option key={k} value={k}>{REPORT_KIND_LABEL[k]}</option>)}</Select></Field>
                  <Field label="Detalhes" htmlFor="r-reason" hint="Ajuda a equipe a decidir. Obrigatório em “Outro motivo”."><Textarea id="r-reason" name="reason" maxLength={1000} /></Field>
                </StableForm>
              </Card>
            </details>
          ) : <Link href={`/entrar?next=/app/classificados/${l.id}`} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-600 hover:text-ink"><Flag className="size-4" aria-hidden /> Entrar para denunciar</Link>)}
        </div>
      </div>
      {live && <CompareBar base={base} raised={raisedBar} />}
    </>
  );
}

function Summary({ l, viewer, live }: { l: ListingDetailData; viewer: Viewer; live: boolean }) {
  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="num text-[40px] leading-none font-bold">{formatBRL(l.price_cents).replace(/,00$/, "")}</div>
        <p className="num mt-2 text-lg font-semibold">{formatUsage(l.vehicle.current_km, l.vehicle.vehicle_type)} · {yearsLabel(l.vehicle)}</p>
        <p className="mt-1 flex items-center gap-1.5 text-[15px] text-slate-600"><MapPin className="size-4" aria-hidden /> {l.city}, {l.state}</p>
        {l.published_at && <p className="mt-1 text-sm text-slate-600">Publicado em {formatDay(l.published_at)}</p>}
        <div className="mt-5">
          {l.is_own ? <Link href={`/app/classificados/meus/${l.id}`} className={buttonClass("primary", "w-full")}><PencilLine className="size-4" aria-hidden /> Gerenciar anúncio</Link>
            : live && <ContactPanel id={l.id} title={l.title} loggedIn={viewer.loggedIn} viewer={{ name: viewer.name, contact: viewer.contact }} />}
        </div>
        {live && <div className="mt-3 flex flex-wrap gap-2 *:flex-1">
          {!l.is_own && <FavoriteButton id={l.id} title={l.title} initial={viewer.favorite} loggedIn={viewer.loggedIn} variant="button" />}
          <CompareToggle id={l.id} title={l.title} variant="button" />
        </div>}
      </Card>
      {l.is_verified ? (
        <div className="rounded-xl bg-accent-50 p-4 text-sm text-accent-700">
          <p className="flex items-center gap-2 font-bold"><FileCheck2 className="size-5" aria-hidden /> {VERIFIED_SHORT}{l.verified_at ? ` em ${formatDay(l.verified_at)}` : ""}</p>
          <p className="mt-1.5 text-sm leading-relaxed">{verifiedText(l.vehicle.vehicle_type)}</p>
        </div>
      ) : l.is_demo && <p className="rounded-xl bg-slate-100 p-4 text-[13px] text-slate-600">Sem análise de documentos, por ser demonstração.</p>}
      {!l.is_own && <p className="px-1 text-sm leading-relaxed text-slate-600">Veja o veículo pessoalmente e confira os documentos antes de pagar. O EasyCARe não intermedeia pagamentos.</p>}
    </div>
  );
}
