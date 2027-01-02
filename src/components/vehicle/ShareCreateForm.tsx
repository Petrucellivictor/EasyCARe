"use client";
import { useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";
import { Field, FormError, Input, Select, SubmitButton } from "@/components/ui/form";
import { useKeepAction } from "@/components/ui/useKeepAction";
import { Notice, buttonClass } from "@/components/ui/primitives";
import { SHARE_DURATIONS } from "@/lib/share";
import type { ShareState } from "@/app/app/veiculos/compartilhar-actions";

export function ShareCreateForm({ action, plate }: { plate: boolean; action: (s: ShareState, f: FormData) => Promise<ShareState> }) {
  const { state, pending, props } = useKeepAction(action, undefined, (s) => Boolean(s?.url));
  const [copied, setCopied] = useState(false);
  const url = state?.url;

  async function copy() {
    if (!url) return;
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  async function share() {
    if (!url) return;
    if (typeof navigator.share === "function") await navigator.share({ title: "Histórico do veículo", url }).catch(() => undefined);
    else await copy();
  }

  return (
    <div className="space-y-4">
      <form {...props} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Validade" htmlFor="share_days" required>
            <Select id="share_days" name="days" defaultValue="30">
              {SHARE_DURATIONS.map((d) => <option key={d} value={d}>{d} dias</option>)}
            </Select>
          </Field>
          <Field label="Para quem (opcional)" htmlFor="share_label" hint="Só você vê. Ex.: Comprador da OLX.">
            <Input id="share_label" name="label" maxLength={80} />
          </Field>
        </div>
        <fieldset className="space-y-2 text-sm">
          <legend className="sr-only">O que mostrar</legend>
          <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="include_costs" className="size-5 accent-[#0e1a2b]" /> Mostrar os valores pagos</label>
          {plate && <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="show_plate" className="size-5 accent-[#0e1a2b]" /> Mostrar a placa completa <span className="text-[13px] text-slate-500">(sem marcar, aparece parcial)</span></label>}
        </fieldset>
        <FormError message={state?.error} />
        <SubmitButton pending={pending} pendingText="Gerando link…"><Share2 className="size-4" /> Gerar link</SubmitButton>
      </form>
      {url && (
        <div className="space-y-3 rounded-[10px] bg-accent-50 p-4 dark:bg-accent-500/10">
          <Notice tone="success">{state?.ok}</Notice>
          <label htmlFor="share_url" className="sr-only">Endereço do link</label>
          <input id="share_url" readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="num w-full rounded-[10px] border border-slate-200 bg-panel px-3 py-2.5 text-[13px]" />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={copy} className={buttonClass("secondary")}>{copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? "Copiado" : "Copiar"}</button>
            <button type="button" onClick={share} className={buttonClass("accent")}><Share2 className="size-4" /> Enviar</button>
          </div>
        </div>
      )}
    </div>
  );
}
