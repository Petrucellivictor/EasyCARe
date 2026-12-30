"use client";
import { useState } from "react";
import { Crosshair, Loader2 } from "lucide-react";
import { saveLocation } from "@/app/app/oficina/actions";
import { Field, Input } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/primitives";
import { askPosition } from "./geolocation";
import { KeepForm } from "./KeepForm";

export function LocationForm({ latitude, longitude, disabled }: { latitude: number | null; longitude: number | null; disabled: boolean }) {
  const [lat, setLat] = useState(latitude?.toString() ?? "");
  const [lng, setLng] = useState(longitude?.toString() ?? "");
  const [state, setState] = useState<{ busy?: boolean; text?: string; bad?: boolean }>({});
  async function locate() {
    setState({ busy: true });
    const r = await askPosition(true);
    if ("error" in r) { setState({ text: r.error, bad: true }); return; }
    setLat(r.lat.toFixed(6)); setLng(r.lng.toFixed(6));
    setState({ text: `Posição preenchida (precisão de ${Math.round(r.accuracy)} m). Confira no mapa e salve.` });
  }
  const ok = lat.trim() !== "" && lng.trim() !== "";
  return (
    <KeepForm action={saveLocation} submitLabel="Salvar localização" submitDisabled={disabled}>
      <fieldset disabled={disabled} className="min-w-0 space-y-4">
        <legend className="sr-only">Localização no mapa</legend>
        <button type="button" onClick={() => void locate()} disabled={state.busy} className={buttonClass("secondary")}>{state.busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Crosshair className="size-4" aria-hidden />} Usar minha localização</button>
        <p role="status" className={`text-sm ${state.bad ? "text-status-overdue-ink" : "text-slate-600"}`}>{state.text ?? "Toque no botão quando estiver na oficina, ou copie as coordenadas do mapa."}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Latitude" htmlFor="latitude"><Input id="latitude" name="latitude" inputMode="text" value={lat} onChange={(e) => setLat(e.target.value)} placeholder="-23.550520" className="num" /></Field>
          <Field label="Longitude" htmlFor="longitude"><Input id="longitude" name="longitude" inputMode="text" value={lng} onChange={(e) => setLng(e.target.value)} placeholder="-46.633310" className="num" /></Field>
        </div>
        {ok && <a href={`https://www.openstreetmap.org/?mlat=${encodeURIComponent(lat.replace(",", "."))}&mlon=${encodeURIComponent(lng.replace(",", "."))}#map=18/${encodeURIComponent(lat.replace(",", "."))}/${encodeURIComponent(lng.replace(",", "."))}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4">Conferir o ponto no OpenStreetMap</a>}
      </fieldset>
    </KeepForm>
  );
}
