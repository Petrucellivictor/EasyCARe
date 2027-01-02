"use client";
import { useEffect, useState } from "react";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { Button } from "@/components/ui/primitives";
import { ConfirmForm } from "@/components/ui/ConfirmForm";
import { Input } from "@/components/ui/form";

type Factor = { id: string; status: string; friendly_name?: string };

/** MFA via TOTP (Google Authenticator, 1Password, Authy...). */
export function MfaSection({ isStaff = false }: { isStaff?: boolean }) {
  const supabase = createBrowserSupabase();
  const [factors, setFactors] = useState<Factor[]>([]);
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const apply = ({ data, error }: Awaited<ReturnType<typeof supabase.auth.mfa.listFactors>>) => {
    setLoadFailed(Boolean(error));
    if (data) setFactors(data.totp as Factor[]);
  };
  const load = async () => apply(await supabase.auth.mfa.listFactors());
  useEffect(() => {
    let alive = true;
    supabase.auth.mfa.listFactors().then((r) => { if (alive) apply(r); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function start() {
    setMsg(null);
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `EasyCARe ${new Date().toLocaleDateString("pt-BR")}` });
    if (error || !data) return setMsg("Não foi possível iniciar. Tente de novo em instantes; se continuar assim, fale com o suporte.");
    setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  }
  async function verify() {
    if (!enroll) return;
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: enroll.id, code });
    if (error) return setMsg("Código inválido. Tente novamente.");
    setEnroll(null); setCode(""); setMsg("Verificação em duas etapas ativada."); void load();
  }
  async function remove(id: string) {
    const { error } = await supabase.auth.mfa.unenroll({ factorId: id });
    setMsg(error ? "Para remover, entre novamente usando o código do autenticador." : "Autenticador removido."); void load();
  }

  const verified = factors.filter((f) => f.status === "verified");
  return (
    <div className="space-y-3 text-sm">
      {loadFailed ? (
        <div role="alert"><p>Não foi possível ver se a verificação em duas etapas está ativa.</p><Button variant="secondary" className="mt-2" onClick={() => void load()}>Tentar de novo</Button></div>
      ) : verified.length > 0 ? (
        <ul className="space-y-2">{verified.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center justify-between gap-x-3 rounded-xl bg-green-50 py-0.5 pr-1 pl-3 text-green-900"><span>✓ {f.friendly_name ?? "Autenticador"}</span>
            <ConfirmForm action={async () => { await remove(f.id); return undefined; }} label="Remover" openerClassName="inline-flex min-h-11 items-center px-2 text-[13px] underline" className="py-2"
              question="Sua conta fica só com a senha. Para voltar a usar duas etapas, será preciso ler um novo QR code." confirm="Remover autenticador" /></li>
        ))}</ul>
      ) : !enroll && <Button variant="secondary" onClick={start}>Ativar verificação em duas etapas</Button>}
      {enroll && (
        <div className="space-y-3 rounded-xl bg-slate-50 p-4">
          <p>Escaneie o QR code no seu aplicativo autenticador e digite o código gerado.</p>
          {/* eslint-disable-next-line @next/next/no-img-element -- SVG data URL gerado pelo Supabase */}
          <img src={enroll.qr} alt="QR code para o autenticador" className="size-40 rounded-lg bg-panel p-2" />
          <p className="num text-[13px] break-all text-slate-500">Chave manual: {enroll.secret}</p>
          <div className="flex gap-2"><Input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={6} placeholder="000000" className="num max-w-36" aria-label="Código" /><Button onClick={verify}>Confirmar</Button></div>
        </div>
      )}
      {msg && <p role="status" className="text-slate-700">{msg}</p>}
      {isStaff && verified.length > 0 && <a href="/admin" className="inline-flex min-h-11 items-center font-semibold text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4">Abrir o painel administrativo</a>}
    </div>
  );
}

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

/** Inscrição deste navegador para Web Push. */
export function PushSection({ vapidKey }: { vapidKey: string | null }) {
  const [state, setState] = useState<"idle" | "on" | "denied" | "unsupported" | "error">(() =>
    typeof window !== "undefined" && !("PushManager" in window) ? "unsupported" : "idle");
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.getRegistration("/sw.js").then(async (reg) => { if (await reg?.pushManager.getSubscription()) setState("on"); });
  }, []);
  if (!vapidKey) return <p className="text-sm text-slate-500">Ainda não disponível. Os avisos continuam na tela Alertas do aplicativo.</p>;
  if (state === "unsupported") return <p className="text-sm text-slate-500">Este navegador não recebe notificações. No iPhone, adicione o EasyCARe à Tela de Início e abra por lá.</p>;
  async function subscribe() {
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setState("denied");
      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidKey!) });
      const res = await fetch("/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub) });
      setState(res.ok ? "on" : "error");
    } catch { setState("error"); }
  }
  return state === "on" ? <p className="text-sm text-green-800">✓ Este dispositivo recebe notificações.</p> : (
    <div className="space-y-2"><Button variant="secondary" onClick={subscribe}>Ativar notificações</Button>
      {state === "denied" && <p className="text-[13px] text-slate-600">O navegador está bloqueando as notificações. Libere nas configurações do site e tente de novo.</p>}
      {state === "error" && <p className="text-[13px] text-red-700">Não foi possível ativar.</p>}</div>
  );
}
