"use client";
import { useState } from "react";
import { BellRing } from "lucide-react";
import type { ComposeState } from "@/app/admin/notificacoes/actions";
import { SEGMENTS, SEGMENT_LABEL, type AnnouncementInput } from "@/lib/fleet/announcements";
import { formatNumber } from "@/lib/format";
import { Button, Notice } from "@/components/ui/primitives";
import { Field, FormError, Input, Select, Textarea } from "@/components/ui/form";
import { useKeepAction } from "@/components/ui/useKeepAction";

type Plan = { code: string; name: string };
const people = (n: number) => `${formatNumber(n)} ${n === 1 ? "pessoa" : "pessoas"}`;

function Submit({ intent, pending, children, variant = "primary" }: { intent: string; pending: boolean; children: React.ReactNode; variant?: "primary" | "ghost" | "accent" }) {
  return <Button type="submit" name="intent" value={intent} variant={variant} disabled={pending} formNoValidate={intent === "back" || intent === "new"}>{children}</Button>;
}

export function AnnouncementForm({ action, plans }: { action: (s: ComposeState, f: FormData) => Promise<ComposeState>; plans: Plan[] }) {
  const { state, pending, props } = useKeepAction<ComposeState>(action, { step: "edit" });
  if (state.step === "sent") {
    return <form {...props} className="space-y-4"><Notice tone="success">Comunicado enviado para {people(state.recipients)}.</Notice><Submit pending={pending} intent="new" variant="ghost">Escrever outro</Submit></form>;
  }
  if (state.step === "confirm") {
    const v = state.values;
    const plan = plans.find((p) => p.code === v.plan)?.name;
    return (
      <form {...props} className="animate-fade-up space-y-5">
        {(["title", "body", "link", "segment", "plan"] as const).map((k) => <input key={k} type="hidden" name={k} value={v[k]} />)}
        <input type="hidden" name="id" value={state.id} />
        <div><p className="mb-2 text-sm text-slate-500">Assim vai aparecer em Alertas</p>
          <div className="flex gap-3.5 rounded-[18px] bg-slate-50 p-4 ring-1 ring-slate-200"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><BellRing className="size-5" aria-hidden /></span>
            <div className="min-w-0"><p className="font-bold break-words">{v.title}</p><p className="mt-1 text-sm break-words whitespace-pre-line text-slate-600">{v.body}</p>{v.link && <p className="num mt-2 text-xs break-all text-brand-700">{v.link}</p>}</div></div></div>
        <p className="text-[15px]"><b className="num" data-testid="recipients">{people(state.recipients)}</b> vão receber. Público: {SEGMENT_LABEL[v.segment].toLowerCase()}{plan ? ` (${plan})` : ""}. Depois de enviar, não dá para desfazer.</p>
        <FormError message={state.error} />
        <div className="flex flex-wrap gap-2"><Submit pending={pending} intent="send">Enviar agora</Submit><Submit pending={pending} intent="back" variant="ghost">Voltar e editar</Submit></div>
      </form>
    );
  }
  // A chave só muda com os valores devolvidos pelo servidor: um erro de sessão não apaga o texto.
  return <EditForm key={JSON.stringify(state.values ?? null)} pending={pending} props={props} values={state.values ?? {}} error={state.error} plans={plans} />;
}

function EditForm({ pending, props, values, error, plans }: { pending: boolean; props: ReturnType<typeof useKeepAction<ComposeState>>["props"]; values: Partial<AnnouncementInput>; error?: string; plans: Plan[] }) {
  const [segment, setSegment] = useState<string>(values.segment ?? "all");
  return (
    <form {...props} className="space-y-4">
      <Field label="Público" htmlFor="a-seg"><Select id="a-seg" name="segment" value={segment} onChange={(e) => setSegment(e.target.value)}>{SEGMENTS.map((s) => <option key={s} value={s}>{SEGMENT_LABEL[s]}</option>)}</Select></Field>
      {segment === "plan" && <Field label="Plano" htmlFor="a-plan"><Select id="a-plan" name="plan" defaultValue={values.plan ?? ""} required><option value="" disabled>Escolha</option>{plans.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</Select></Field>}
      <Field label="Título" htmlFor="a-title"><Input id="a-title" name="title" defaultValue={values.title} required minLength={3} maxLength={120} /></Field>
      <Field label="Mensagem" htmlFor="a-body"><Textarea id="a-body" name="body" rows={5} defaultValue={values.body} required minLength={5} maxLength={1000} /></Field>
      <Field label="Abrir ao tocar" htmlFor="a-link" hint="Opcional. Um endereço do app, por exemplo /app/assinatura."><Input id="a-link" name="link" defaultValue={values.link} maxLength={200} placeholder="/app" /></Field>
      <FormError message={error} />
      <Submit pending={pending} intent="preview">Conferir antes de enviar</Submit>
    </form>
  );
}
