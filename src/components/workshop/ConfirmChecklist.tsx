"use client";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Eraser } from "lucide-react";
import { confirmChecklist } from "@/app/app/agendamentos/actions";
import { KeepForm } from "./KeepForm";
import { buttonClass } from "@/components/ui/primitives";

type Point = { x: number; y: number };

/**
 * Assinatura desenhada com dedo, caneta ou mouse. Quem usa teclado ou leitor de
 * tela escolhe "Confirmar pela minha conta", que registra usuário, data e hora.
 */
export function ConfirmChecklist({ soId, checklistId, seen }: { soId: string; checklistId: string; seen: string }) {
  const [mode, setMode] = useState<"draw" | "account">("draw");
  const [signed, setSigned] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const strokes = useRef<Point[][]>([]);
  const drawing = useRef(false);

  const paint = () => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const { width, height } = el.getBoundingClientRect();
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    el.width = Math.round(width * dpr);
    el.height = Math.round(height * dpr);
    ctx.scale(dpr, dpr);
    ctx.strokeStyle = "#0e1a2b"; ctx.fillStyle = "#0e1a2b"; ctx.lineWidth = 2.4; ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (const s of strokes.current) {
      if (s.length === 1) { ctx.beginPath(); ctx.arc(s[0].x * width, s[0].y * height, 1.4, 0, 7); ctx.fill(); continue; }
      ctx.beginPath();
      ctx.moveTo(s[0].x * width, s[0].y * height);
      for (let i = 1; i < s.length; i++) ctx.quadraticCurveTo(s[i - 1].x * width, s[i - 1].y * height, ((s[i - 1].x + s[i].x) / 2) * width, ((s[i - 1].y + s[i].y) / 2) * height);
      ctx.stroke();
    }
  };
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ro = new ResizeObserver(paint);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mode]);

  const point = (e: PointerEvent<HTMLCanvasElement>): Point => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const down = (e: PointerEvent<HTMLCanvasElement>) => { e.currentTarget.setPointerCapture(e.pointerId); drawing.current = true; strokes.current.push([point(e)]); paint(); };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    strokes.current.at(-1)?.push(...(e.nativeEvent.getCoalescedEvents?.() ?? []).map((c) => { const r = canvas.current!.getBoundingClientRect(); return { x: (c.clientX - r.left) / r.width, y: (c.clientY - r.top) / r.height }; }), point(e));
    paint();
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    // Um toque sem querer não vale como assinatura.
    const enough = strokes.current.reduce((n, s) => n + s.length, 0) >= 8;
    if (!enough) return;
    canvas.current?.toBlob((blob) => {
      if (!blob || !field.current) return;
      const dt = new DataTransfer();
      dt.items.add(new File([blob], "assinatura.png", { type: "image/png" }));
      field.current.files = dt.files;
      setSigned(true);
    }, "image/png");
  };
  const clear = () => { strokes.current = []; if (field.current) field.current.value = ""; setSigned(false); paint(); };

  return (
    <KeepForm action={confirmChecklist} variant="accent" pendingText="Confirmando…" submitDisabled={mode === "draw" && !signed}
      submitLabel={mode === "draw" ? "Assinar e confirmar" : "Confirmar pela minha conta"} submitClassName="w-full" className="mt-4">
      <input type="hidden" name="so" value={soId} /><input type="hidden" name="checklist_id" value={checklistId} /><input type="hidden" name="seen" value={seen} /><input type="hidden" name="mode" value={mode} />
      <input ref={field} type="file" name="signature" className="hidden" tabIndex={-1} aria-hidden />
      <fieldset className="grid grid-cols-2 gap-1 rounded-[10px] bg-slate-100 p-1">
        <legend className="sr-only">Como confirmar</legend>
        {([["draw", "Assinar na tela"], ["account", "Pela minha conta"]] as const).map(([v, l]) => (
          <label key={v} className="grid min-h-11 cursor-pointer place-items-center rounded-[11px] px-2 text-center text-[15px] font-semibold text-slate-600 has-[:checked]:bg-panel has-[:checked]:text-ink has-[:checked]:shadow-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-500">
            <input type="radio" name={`modo-${checklistId}`} checked={mode === v} onChange={() => { setMode(v); if (v === "draw") clear(); }} className="sr-only" />{l}
          </label>
        ))}
      </fieldset>
      {mode === "draw" ? (
        <div>
          <div className="relative">
            <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} role="img" aria-label="Área para assinar com o dedo, caneta ou mouse"
              className="h-40 w-full touch-none rounded-[10px] bg-white ring-1 ring-slate-300 ring-inset" />
            <span aria-hidden className="pointer-events-none absolute inset-x-6 bottom-9 border-b border-[#c3d5e8]" />
            {!signed && <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-2.5 text-center text-[13px] text-[#5b6472]">Assine acima da linha</span>}
          </div>
          <button type="button" onClick={clear} className={buttonClass("ghost", "mt-1")}><Eraser className="size-4" aria-hidden /> Limpar</button>
        </div>
      ) : <p className="text-[15px] text-slate-600">Fica registrado o seu nome, a data e a hora, com a sua conta autenticada.</p>}
      <p className="text-[13px] text-slate-600">Depois de confirmado, a oficina não pode mais alterar este checklist.</p>
    </KeepForm>
  );
}
