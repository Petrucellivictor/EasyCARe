import type { Part, TwinType } from "./models";
import { TwinRenderer, type PartColors } from "./renderer";
import { DAY, NIGHT } from "./stage";

interface Order { target: HTMLCanvasElement; type: TwinType; electric: boolean; colors: PartColors; light: boolean; yaw: number;
  /** Carroceria fechada, sem raio-X. */
  solid?: boolean;
  /** Só esta peça, no lugar do veículo inteiro. */
  part?: Part; done: (ok: boolean) => void }
let studio: TwinRenderer | null | undefined, loaded = "";
const queue: Order[] = [];
let busy = false;

/** Um só contexto WebGL fotografa todos os veículos da página: o navegador limita quantos podem existir. */
function open() {
  if (studio !== undefined) return studio;
  try {
    const canvas = document.createElement("canvas");
    canvas.addEventListener("webglcontextlost", () => { studio = undefined; loaded = ""; }, { once: true });
    studio = new TwinRenderer(canvas, "car", false, NIGHT, [2, 1]);
    studio.floorOn = false; loaded = "car:false";
  } catch { studio = null; }
  return studio;
}
function work() {
  busy = false;
  const o = queue.shift();
  if (!o) return;
  const r = open(), ctx = o.target.getContext("2d"), w = o.target.clientWidth, h = o.target.clientHeight;
  if (r && ctx && w && h) {
    const key = o.part ?? `${o.type}:${o.electric}`, ratio = Math.min(window.devicePixelRatio || 1, 2);
    r.fixed = [w, h];
    if (loaded !== key || o.part) { if (o.part) r.loadKit(o.part); else r.load(o.type, o.electric); loaded = key; }
    r.xray = o.solid ? 0 : 1; r.theme = o.light ? DAY : NIGHT; r.colors = o.colors; if (!o.part) { r.frame(null); r.goal.yaw = o.yaw; } r.step(1, true); r.draw(ratio);
    o.target.width = Math.round(w * ratio); o.target.height = Math.round(h * ratio);
    ctx.drawImage(r.canvas, 0, 0);
  }
  o.done(Boolean(r && ctx));
  next();
}
function next() { if (!busy && queue.length) { busy = true; requestAnimationFrame(work); } }
export function shoot(o: Order) { queue.push(o); next(); return () => { const i = queue.indexOf(o); if (i >= 0) queue.splice(i, 1); }; }
