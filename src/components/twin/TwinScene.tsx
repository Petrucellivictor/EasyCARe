"use client";
import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { ScanLine, X } from "lucide-react";
import { HOUR_THRESHOLDS, STATUS_SEVERITY, type MaintenanceStatus } from "@/lib/maintenance/engine";
import { leadingAfter, statusAfter, travelDays, type TravelItem } from "@/lib/maintenance/travel";
import { prefersLessMotion } from "@/lib/reading-prefs";
import { STATUS_STYLE } from "@/lib/labels";
import type { VehicleType } from "@/lib/types";
import { Silhouette } from "@/components/vehicle/Silhouette";
import { Odometer } from "@/components/vehicle/Odometer";
import { PART_LABEL, byPart, partColors, useLight } from "./look";
import { formatUsage, relativeUsage, usageUnit } from "@/lib/usage";
import type { Part } from "./models";
import type { Pin } from "./renderer";
import { DAY, NIGHT, type TwinStage } from "./stage";

export interface TwinItem extends TravelItem { id: string; system: string; name: string; due: string; /** Quilometragem do vencimento. */ at: number | null; href: string; logHref: string | null }
export interface TwinVehicle { id: string; type: VehicleType; electric: boolean; km: number | null; /** Estimada para hoje; a viagem parte dela. */ today: number | null; weekly: number | null; items: TwinItem[] }

const SPAN = 15000, PX = 0.062; // a fita mostra 15 mil km (ou 150 h), 62 px a cada mil
const DATED: MaintenanceStatus[] = ["ok", "scheduled", "soon", "urgent", "overdue"];
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** "em 500 km" ou "passou 3 dias", no ponto da viagem em que a pessoa está. */
function dueAfter(i: TwinItem, ahead: number, weekly: number | null, type: VehicleType) {
  if (!ahead || !DATED.includes(i.status)) return i.due;
  const lead = leadingAfter(i, ahead, weekly);
  if (!lead) return i.due;
  if (lead.by === "km") return relativeUsage(lead.left, type);
  const days = lead.left;
  return days < 0 ? `passou ${-days} ${days === -1 ? "dia" : "dias"}` : days === 0 ? "hoje" : `em ${days} ${days === 1 ? "dia" : "dias"}`;
}

/**
 * O veículo em raio-X: gira, acende cada sistema na cor da situação e viaja na quilometragem.
 * Tudo que está aqui também existe em texto: as peças são botões, a fita é um controle de teclado e a lista completa fica abaixo.
 */
export function TwinScene({ vehicle: v, header, note, actions, tall = false }: {
  vehicle: TwinVehicle; header: React.ReactNode; note?: React.ReactNode; actions?: React.ReactNode; tall?: boolean;
}) {
  const light = useLight(), uid = useId();
  const canvas = useRef<HTMLCanvasElement>(null), root = useRef<HTMLDivElement>(null), head = useRef<HTMLDivElement>(null);
  const stage = useRef<TwinStage | null>(null), panel = useRef<HTMLDivElement>(null);
  const last = useRef<Pin[]>([]);
  const [state, setState] = useState<"wait" | "on" | "off">("wait");
  const [life, setLife] = useState(0);
  const [ahead, setAhead] = useState(0);
  const [part, setPart] = useState<Part | null>(null);
  const [xray, setXray] = useState(true);
  const hours = usageUnit(v.type) === "h", step = hours ? 0.01 : (v.weekly ?? 0) > 1000 ? 2 : 1, max = SPAN * step;

  const items = useMemo(() => v.items.map((i) => ({ ...i, was: i.status, status: statusAfter(i, ahead, v.weekly, hours ? HOUR_THRESHOLDS : undefined) })), [v.items, v.weekly, ahead, hours]);
  const parts = useMemo(() => byPart(items), [items]);
  const key = JSON.stringify([...parts].map(([p, i]) => [p, i.status, i.id]));
  // Recebem etiqueta só os sistemas que pedem atenção, do mais grave para o menos.
  const alerts = useMemo(() => [...parts].filter(([, i]) => ["overdue", "urgent", "soon", "scheduled"].includes(i.status)).sort((a, b) => STATUS_SEVERITY[b[1].status] - STATUS_SEVERITY[a[1].status]).map(([p]) => p), [parts]);

  const place = useCallback((pins: Pin[]) => {
    last.current = pins;
    const box = root.current, top0 = head.current;
    if (!box || !top0) return;
    // Todas as medidas antes de qualquer escrita: um cálculo de layout por quadro.
    const tall0 = new Map([...box.querySelectorAll<HTMLElement>("[data-call]")].map((el) => [el.dataset.call, el.offsetHeight || 42]));
    const W = box.clientWidth, small = W < 700, w = small ? Math.min(118, (W - 48) / 3) : 176;
    const on = part ? [] : pins.filter((p) => alerts.slice(0, small ? 3 : 5).includes(p.part)).sort((a, b) => a.x - b.x);
    const span = Math.min(W - 32, 1180), x0 = (W - span) / 2, top = top0.offsetTop + top0.offsetHeight + (small ? 8 : 14);
    const xs = on.map((p) => p.x - w / 2);
    for (let i = 0; i < xs.length; i++) xs[i] = Math.max(xs[i], i ? xs[i - 1] + w + 8 : x0);
    for (let i = xs.length - 1; i >= 0; i--) xs[i] = Math.min(xs[i], i === xs.length - 1 ? x0 + span - w : xs[i + 1] - w - 8);
    const at = new Map(pins.map((p) => [p.part, p]));
    // Posição por quadro, fora do React: cada peça tem um ponto, uma etiqueta e um fio.
    for (const el of box.querySelectorAll<HTMLButtonElement>("[data-pin]")) {
      const p = el.dataset.pin as Part, q = at.get(p);
      el.hidden = !q;
      if (q) el.style.transform = `translate(${q.x}px,${q.y}px)`;
      const a = on.findIndex((o) => o.part === p), call = box.querySelector<HTMLElement>(`[data-call=${p}]`), lead = box.querySelector<SVGPathElement>(`[data-lead=${p}]`);
      if (!call || !lead) continue;
      call.hidden = a < 0; lead.style.opacity = a < 0 ? "0" : "1";
      if (a < 0 || !q) continue;
      call.style.width = `${w}px`; call.style.transform = `translate(${xs[a]}px,${top}px)`;
      const fx = clamp(q.x, xs[a] + 10, xs[a] + w - 10), y = top + (tall0.get(p) ?? 42);
      lead.setAttribute("d", `M${fx} ${y}V${Math.max(y + 8, q.y - Math.abs(q.x - fx) - 10)}L${q.x} ${q.y - 9}`);
    }
  }, [alerts, part]);
  const placeRef = useRef(place);
  useEffect(() => { placeRef.current = place; place(last.current); }, [place]);

  // O desenho só é baixado depois da página pronta. Sem WebGL, fica a ilustração e a lista em texto.
  useEffect(() => {
    let gone = false;
    const el = canvas.current;
    if (!el) return;
    void import("./stage").then(({ TwinStage: Stage }) => {
      if (gone) return;
      const day = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === "light" : window.matchMedia("(prefers-color-scheme: light)").matches;
      stage.current = new Stage(el, { type: v.type, electric: v.electric, look: day ? DAY : NIGHT, still: prefersLessMotion(), onPins: (p) => placeRef.current(p),
        // O celular pode derrubar o desenho em segundo plano. Recomeça em um canvas novo e, se insistir, fica a ilustração.
        onLost: () => { if (gone) return; if (life < 2) { setState("wait"); setLife(life + 1); } else setState("off"); } });
      setState("on");
    }).catch(() => { if (!gone) setState("off"); });
    return () => { gone = true; stage.current?.dispose(); stage.current = null; };
    // Trocar de veículo remonta a cena pela `key` de quem a usa.
  }, [v.type, v.electric, life]);
  useEffect(() => { stage.current?.setLook(light ? DAY : NIGHT); }, [light, state]);
  useEffect(() => { stage.current?.paint(partColors([...parts].map(([system, i]) => ({ system, status: i.status })), light)); }, [key, light, state]); // eslint-disable-line react-hooks/exhaustive-deps -- `key` resume `parts`
  useEffect(() => { stage.current?.drive((ahead / step) * 0.012); }, [ahead, step]);
  useEffect(() => {
    const s = stage.current;
    if (!s) return;
    const wide = root.current?.clientWidth ?? 0, small = wide < 860;
    s.focus(part); s.shift(part && !small ? -0.28 : 0, part && small ? 0.3 : wide < 640 ? -0.14 : 0); // no celular o veículo desce para perto da régua, longe do título
  }, [part, state]);
  useEffect(() => { const s = stage.current; if (s) { s.xray = xray; s.turn(0); } }, [xray, state]);

  // O foco entra no painel da peça e, ao fechar, volta para ela.
  const was = useRef<Part | null>(null);
  useEffect(() => {
    if (part) panel.current?.focus({ preventScroll: true });
    else if (was.current) root.current?.querySelector<HTMLElement>(`[data-pin=${was.current}], [data-part=${was.current}]`)?.focus({ preventScroll: true });
    was.current = part;
  }, [part]);
  const close = () => setPart(null);

  /* Fita: arrastar, soltar com impulso e teclado. */
  const grab = useRef<{ x: number; at: number; last: number; v: number } | null>(null), glide = useRef(0);
  const go = (to: number) => setAhead(Math.round(clamp(to, 0, max) / step) * step);
  const now = useRef(0);
  useEffect(() => { now.current = ahead; }, [ahead]);
  useEffect(() => () => cancelAnimationFrame(glide.current), []);
  const run = (from: number, dv: number) => { const f = () => { if (Math.abs(dv) < 0.4) return; from = clamp(from - (dv / PX) * step, 0, max); go(from); dv *= 0.93; glide.current = requestAnimationFrame(f); }; f(); };
  const back = () => { const a = now.current, t0 = performance.now(), ms = prefersLessMotion() ? 1 : 700; const f = (t: number) => { const k = Math.min(1, Math.max(0, (t - t0) / ms)); go(a * (1 - k) ** 3); if (k < 1) glide.current = requestAnimationFrame(f); }; cancelAnimationFrame(glide.current); glide.current = requestAnimationFrame(f); document.getElementById(`${uid}-fita`)?.focus({ preventScroll: true }); };
  const keys = (e: React.KeyboardEvent) => {
    const s = 250 * step, to: Record<string, number> = { ArrowRight: ahead + s, ArrowUp: ahead + s, ArrowLeft: ahead - s, ArrowDown: ahead - s, PageUp: ahead + 4 * s, PageDown: ahead - 4 * s, Home: 0, End: max };
    if (e.key in to) { e.preventDefault(); cancelAnimationFrame(glide.current); go(to[e.key]); }
  };
  const days = travelDays(ahead, v.weekly);
  const [today] = useState(() => Date.now());
  const date = days == null ? null : new Date(today + days * 864e5).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
  /** Quantos itens daquela peça pedem atenção: a etiqueta mostra o primeiro e o total. */
  const count = (p: Part) => items.filter((i) => i.system === p && ["overdue", "urgent", "soon"].includes(i.status)).length;
  const late = items.filter((i) => i.status === "overdue").length;
  const open0 = part ? items.filter((i) => i.system === part).sort((a, b) => STATUS_SEVERITY[b.status] - STATUS_SEVERITY[a.status]) : [];
  const marks = v.items.filter((i) => DATED.includes(i.status)).map((i) => {
    const byDay = i.remaining_days != null && v.weekly ? (i.remaining_days / 7) * v.weekly : null;
    const at = Math.min(i.remaining_km ?? Infinity, byDay ?? Infinity);
    return { id: i.id, at: at / step, status: i.status };
  }).filter((m) => m.at >= 0 && m.at <= SPAN);

  return (
    <section aria-label="Raio-X do veículo" className="twin full-bleed">
      <div ref={root} className={`relative overflow-hidden ${tall ? "h-[min(720px,calc(100svh/var(--zoom,1)-262px))] min-h-[430px] max-sm:max-h-[500px]" : "h-[min(600px,calc(100svh/var(--zoom,1)-340px))] min-h-[430px] max-sm:max-h-[500px]"}`}>
        {state === "off"
          ? <div className="absolute inset-0 grid place-items-center pt-16 pb-36"><Silhouette type={v.type} className="w-[min(480px,70%)]" /></div>
          : <canvas key={life} ref={canvas} tabIndex={0} role="img" aria-label={`Veículo em 3D. Use as setas para girar. ${late ? `${late} ${late === 1 ? "item vencido" : "itens vencidos"}.` : ""}`}
              onKeyDown={(e) => { const t: Record<string, [number, number]> = { ArrowLeft: [-0.25, 0], ArrowRight: [0.25, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }; if (t[e.key]) { e.preventDefault(); stage.current?.turn(...t[e.key]); } }}
              className={`absolute inset-0 size-full cursor-grab touch-pan-y [mask-image:linear-gradient(#000_84%,transparent)] transition-opacity duration-700 active:cursor-grabbing focus-visible:-outline-offset-4 ${state === "on" ? "opacity-100" : "opacity-0"}`} />}
        <svg aria-hidden className="pointer-events-none absolute inset-0 size-full" fill="none" strokeWidth="1.25">
          {[...parts].map(([p, i]) => <path key={p} data-lead={p} stroke={`var(--color-status-${TONE[i.status]})`} opacity={0} />)}
        </svg>
        <div ref={head} className="pointer-events-none relative mx-auto max-w-[1240px] px-4 pt-3 sm:px-6 lg:px-8 [&_a]:pointer-events-auto [&_button]:pointer-events-auto">{header}</div>
        {state === "on" && [...parts].map(([p, i]) => {
          const style = { "--c": `var(--color-status-${TONE[i.status]})` } as React.CSSProperties, due = dueAfter(i, ahead, v.weekly, v.type);
          return (
            <div key={p}>
              <button data-pin={p} type="button" hidden aria-expanded={part === p} onClick={() => setPart(p)} style={style} className="twin-pin"
                aria-label={`${PART_LABEL[p]}: ${STATUS_STYLE[i.status].label}. ${i.name}${DATED.includes(i.status) ? `, ${due}` : ""}`} />
              <button data-call={p} type="button" hidden aria-hidden tabIndex={-1} onClick={() => setPart(p)} style={style} className="twin-call">
                <b>{PART_LABEL[p]}{count(p) > 1 && ` (${count(p)})`}</b><span className={`num ${STATUS_STYLE[i.status].text}`}>{due}</span>
              </button>
            </div>
          );
        })}
        {state === "off" && !part && (
          <ul className="absolute inset-x-0 bottom-5 mx-auto flex max-w-[1240px] flex-wrap justify-center gap-1 px-4">
            {[...parts].map(([p, i]) => <li key={p}><button data-part={p} type="button" onClick={() => setPart(p)} className="min-h-11 rounded-xl px-3 py-1.5 text-left text-[15px] hover:bg-slate-100">
              <b className="block font-semibold">{PART_LABEL[p]}</b><span className={`num block ${STATUS_STYLE[i.status].text}`}>{STATUS_STYLE[i.status].label}{DATED.includes(i.status) && `, ${dueAfter(i, ahead, v.weekly, v.type)}`}</span></button></li>)}
          </ul>
        )}
        {state === "on" && !part && <button type="button" aria-pressed={xray} onClick={() => setXray(!xray)} className="absolute bottom-7 left-4 inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-[15px] font-semibold text-slate-600 transition-colors hover:bg-slate-100 aria-pressed:text-brand-700 sm:left-6 lg:left-[max(20px,calc(50%-600px))]"><ScanLine className="size-[18px]" aria-hidden /> Raio-X</button>}
        {part && (
          <div ref={panel} role="group" aria-label={PART_LABEL[part]} tabIndex={-1} onKeyDown={(e) => { if (e.key === "Escape") close(); }} className="twin-panel">
            <div className="flex items-center justify-between gap-3"><h3 className="text-[26px] leading-tight font-semibold">{PART_LABEL[part]}</h3>
              <button type="button" onClick={close} aria-label="Fechar peça" className="grid size-11 shrink-0 place-items-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-ink"><X className="size-5" aria-hidden /></button></div>
            <ul>
              {open0.map((i) => (
                <li key={i.id} className="flex items-center gap-3 border-t border-slate-200 py-3">
                  <Link href={i.href} className="min-w-0 flex-1 rounded-md"><span className="block font-semibold">{i.name}</span>
                    <span className={`num block text-[15px] font-semibold ${STATUS_STYLE[i.status].text}`}>{STATUS_STYLE[i.status].label}{DATED.includes(i.status) && `, ${dueAfter(i, ahead, v.weekly, v.type)}`}</span>
                    {i.at != null && DATED.includes(i.status) && <span className="num block text-[15px] text-slate-600">vence aos {formatUsage(i.at, v.type)}</span>}</Link>
                  {i.logHref && <Link href={i.logHref} aria-label={`Registrar ${i.name}`} className="inline-flex min-h-11 items-center rounded-[10px] bg-slate-100 px-3.5 text-[15px] font-semibold hover:bg-accent-500 hover:text-brand-950">Registrar</Link>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="relative -mt-4">
        <div className="flex min-h-11 flex-wrap items-center justify-center gap-x-3 px-4">
          <Odometer km={ahead > 0 && v.today != null ? v.today + ahead : v.km} unit={usageUnit(v.type)} className="text-[22px] sm:text-[26px]" />
          {ahead > 0
            ? <><span className="num text-brand-700">{date ? `cerca de ${date}` : `mais ${formatUsage(ahead, v.type)}, sem prever a data`}</span><button type="button" onClick={back} className="min-h-11 px-1 font-semibold text-accent-600">Voltar</button></>
            : <span className="text-slate-600">{v.today !== v.km && v.today != null ? <>última leitura, hoje cerca de <span className="num">{formatUsage(v.today, v.type)}</span></> : "hoje"}</span>}
        </div>
        <div id={`${uid}-fita`} role="slider" tabIndex={0} aria-label="Viagem no tempo" aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(ahead)}
          aria-valuetext={ahead ? `Mais ${formatUsage(ahead, v.type)}${date ? `, cerca de ${date}` : ""}. ${late} ${late === 1 ? "item vencido" : "itens vencidos"}` : "Hoje"}
          onKeyDown={keys}
          onPointerDown={(e) => { cancelAnimationFrame(glide.current); grab.current = { x: e.clientX, at: now.current, last: e.clientX, v: 0 }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { const g = grab.current; if (!g) return; g.v = e.clientX - g.last; g.last = e.clientX; go(g.at - ((e.clientX - g.x) / PX) * step); }}
          onPointerUp={() => { const g = grab.current; grab.current = null; if (g && !prefersLessMotion()) run(now.current, g.v); }} onPointerCancel={() => { grab.current = null; }}
          className="twin-ruler">
          <div className="twin-tape" style={{ width: SPAN * PX, transform: `translateX(${(-ahead / step) * PX}px)` }}>
            {Array.from({ length: SPAN / 1000 + 1 }, (_, k) => <span key={k} className="num" style={{ left: k * 1000 * PX }}>{k ? `+${(k * 1000 * step).toLocaleString("pt-BR")}` : "hoje"}</span>)}
            {marks.map((m) => <i key={m.id} style={{ left: m.at * PX, background: `var(--color-status-${TONE[m.status]})` }} />)}
          </div>
        </div>
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-center gap-x-6 gap-y-3 px-4 pt-3 sm:px-6 lg:px-8">
          <div className="min-w-0 flex-[1_1_340px] text-[15px] text-slate-600 max-lg:text-center">{note}</div>
          <div className="flex flex-wrap items-center justify-center gap-2 max-sm:w-full max-sm:items-stretch max-sm:[&>*]:grow">
            {actions}
          </div>
        </div>
      </div>
    </section>
  );
}
const TONE: Record<MaintenanceStatus, string> = { ok: "ok", scheduled: "scheduled", soon: "soon", urgent: "urgent", overdue: "overdue", needs_baseline: "none", not_configured: "none" };
