import type { Part, TwinType } from "./models";
import { TwinRenderer, type Look, type PartColors, type Pin } from "./renderer";

/** As cores do desenho acompanham o tema do app. */
export const NIGHT: Look = { line: [0.27, 0.36, 0.47], rim: [0.62, 0.85, 1], paint: [0.13, 0.25, 0.4], ground: [0.49, 0.77, 0.96], head: [0.85, 0.95, 1], light: false };
export const DAY: Look = { line: [0.45, 0.55, 0.66], rim: [0.1, 0.33, 0.52], paint: [0.62, 0.76, 0.88], ground: [0.16, 0.34, 0.52], head: [0.95, 0.98, 1], light: true };

export interface StageOptions { type: TwinType; electric: boolean; look: Look; still: boolean; /** Gira devagar sozinho até a pessoa tocar. */ sway?: boolean; inset?: number; onPins: (pins: Pin[]) => void; /** O navegador tirou a placa de vídeo da página: este palco acabou. */ onLost?: () => void }

/** Cuida do tempo e do gesto: arrastar para girar, câmera que voa até a parte, varredura e pausa fora da tela. */
export class TwinStage {
  readonly renderer: TwinRenderer;
  private raf = 0; private last = 0; private drawn = 0; private visible = true; private dirty = true;
  private drag: { id: number; x: number; y: number } | null = null; private speed = 0;
  private sweep = 0; private sweepFrom = 0; private gone = false; private travelTo = 0;
  private offs: (() => void)[] = [];
  xray = true;
  /** Cai em aparelho lento, até o movimento ficar fluido. */
  private ratio = Math.min(window.devicePixelRatio || 1, 2); private cost = 16; private slow = 0; private frames = 0;
  constructor(private canvas: HTMLCanvasElement, private o: StageOptions) {
    this.renderer = new TwinRenderer(canvas, o.type, o.electric, o.look);
    this.renderer.inset = o.inset ?? 56; this.renderer.frame(null); this.renderer.step(1, true);
    const on = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void) => { canvas.addEventListener(k, f); this.offs.push(() => canvas.removeEventListener(k, f)); };
    on("pointerdown", (e) => { this.o.sway = false; this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
    on("pointermove", (e) => {
      if (this.drag?.id !== e.pointerId) return;
      const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
      this.drag.x = e.clientX; this.drag.y = e.clientY;
      this.turn(-dx * 0.008, dy * 0.004); this.speed = -dx * 0.008;
    });
    const end = () => { this.drag = null; if (!this.o.still) this.renderer.goal.yaw += this.speed * 9; this.speed = 0; this.wake(); };
    on("pointerup", end); on("pointercancel", end);
    const lost = (e: Event) => { e.preventDefault(); this.gone = true; this.o.onLost?.(); };
    canvas.addEventListener("webglcontextlost", lost); this.offs.push(() => canvas.removeEventListener("webglcontextlost", lost));
    const size = new ResizeObserver(() => { this.renderer.frame(this.renderer.focus); this.wake(); });
    const seen = new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.wake(); });
    size.observe(canvas); seen.observe(canvas);
    const tab = () => this.wake(); document.addEventListener("visibilitychange", tab);
    this.offs.push(() => size.disconnect(), () => seen.disconnect(), () => document.removeEventListener("visibilitychange", tab));
    this.scan(); this.wake();
  }
  turn(yaw: number, pitch = 0) {
    const g = this.renderer.goal; g.yaw += yaw; g.pitch = Math.min(1.1, Math.max(0.04, g.pitch + pitch)); this.wake();
  }
  focus(part: Part | null) { this.renderer.frame(part); this.wake(); }
  /** Desloca o desenho para abrir espaço a um painel. De -1 a 1, em fração da tela. */
  shift(x: number, y = 0) { this.renderer.goal.shift = [x, y, 0]; this.wake(); }
  paint(colors: PartColors) { this.renderer.colors = colors; this.wake(); }
  setLook(look: Look) { this.renderer.theme = look; this.wake(); }
  /** Anda na estrada, em metros do desenho. */
  drive(to: number) { this.travelTo = to; this.wake(); }
  change(type: TwinType, electric: boolean) { this.renderer.load(type, electric); this.renderer.frame(null); this.scan(); this.wake(); }
  /** Uma faixa de luz percorre o veículo, como numa vistoria. */
  scan() { if (this.o.still) return; this.sweep = 1; this.sweepFrom = this.renderer.model.size[0] * 0.62; this.wake(); }
  private wake() { this.dirty = true; if (!this.raf && !this.gone) { this.last = performance.now(); this.raf = requestAnimationFrame(this.tick); } }
  /** Quadros seguidos acima de 80 ms: baixa a nitidez e, se não bastar, troca o movimento por um quadro só. A página vem antes do efeito. */
  private pace(gap: number) {
    // Parar o movimento não tem volta: pede mais de um segundo seguido de lentidão, ou quadros muito lentos.
    this.slow = gap > 80 ? this.slow + (gap > 250 ? 3 : 1) : 0;
    if (this.slow < (this.ratio > 0.75 ? 3 : 12)) return;
    this.slow = 0;
    if (this.ratio > 0.75) { this.ratio = 0.75; return; }
    this.o.still = true; this.o.sway = false; this.sweep = 0; this.renderer.scan = 99; this.dirty = true;
  }
  private tick = (now: number) => {
    this.raf = 0;
    if (!this.visible || document.hidden || this.gone) return;
    const dt = Math.min(0.1, (now - this.last) / 1000), r = this.renderer;
    this.cost += (Math.min(200, now - this.last) - this.cost) * 0.08;
    // Os primeiros quadros pagam a montagem do desenho e não contam.
    if (++this.frames > 3) this.pace(now - this.last);
    this.last = now;
    if (this.cost > 34 && this.ratio > 0.8) { this.ratio = Math.max(0.75, this.ratio * 0.8); this.cost = 20; }
    const still = this.o.still;
    let moving = r.step(dt, still);
    const ahead = this.travelTo - r.travel, k = still ? 1 : 1 - Math.exp(-dt * 5);
    if (Math.abs(ahead) > 0.002) { r.travel += ahead * k; moving = true; }
    const x = this.xray ? 1 : 0;
    if (Math.abs(x - r.xray) > 0.002) { r.xray += (x - r.xray) * k; moving = true; } else r.xray = x;
    if (this.sweep > 0) { this.sweep -= dt / 1.5; r.scan = this.sweepFrom * (this.sweep * 2 - 1); moving = true; if (this.sweep <= 0) r.scan = 99; }
    if (this.o.sway && !still && !this.drag) { r.goal.yaw += dt * 0.16; moving = true; }
    // A água continua se mexendo; no chão, sem movimento nada é redesenhado.
    const water = r.model.water != null && !still;
    if (water) r.time += dt;
    // Só a água: metade dos quadros basta e poupa bateria.
    if (moving || this.dirty || this.drag || (water && now - this.drawn > 32)) { this.dirty = false; this.drawn = now; r.draw(this.ratio); this.o.onPins(r.pins()); }
    if (moving || water || this.drag) this.raf = requestAnimationFrame(this.tick);
  };
  dispose() { cancelAnimationFrame(this.raf); this.gone = true; this.offs.forEach((f) => f()); this.renderer.dispose(); }
}
