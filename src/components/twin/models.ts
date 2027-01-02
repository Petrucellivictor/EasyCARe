import { box, clamp, curve, geo, hull, lathe, mix, sideAt, spring, surface, tube, type Geo, type V3 } from "./geometry";

/** Inclui os tipos náuticos, que têm casco e turbina ou hélice no lugar de rodas. */
export type TwinType = "car" | "motorcycle" | "pickup" | "van" | "truck" | "bus" | "jetski" | "boat" | "other";
/** Os sistemas do catálogo de manutenção que aparecem no desenho ("other" não tem lugar no veículo). */
export const PARTS = ["engine", "transmission", "brakes", "cooling", "suspension_steering", "electrical", "tires", "high_voltage", "hull", "propulsion"] as const;
export type Part = (typeof PARTS)[number];
export interface Wheel { c: V3; r: number; w: number }
export interface Model {
  /** Carroceria, cabine de vidro e, à parte, os traços: portas, vincos, janelas. */
  body: Geo; cabin: Geo; trace: Geo; head: Geo; tail: Geo; frame: Geo; spin: Geo;
  parts: Record<Part, Geo>;
  /** Onde a etiqueta de cada sistema se prende. */
  anchors: Partial<Record<Part, V3>>;
  wheels: Wheel[]; arch: number;
  size: V3;
  /** Altura da água. `null`: anda no chão. */
  water: number | null;
}

const parts = () => Object.fromEntries(PARTS.map((p) => [p, geo()])) as Record<Part, Geo>;

function wheel(m: Pick<Model, "parts" | "spin">, { c, r, w }: Wheel, side: number, disc = true) {
  const rim = r * 0.68;
  lathe(m.parts.tires, c, [[rim, -w / 2], [r * 0.94, -w / 2], [r, -w * 0.36], [r, w * 0.36], [r * 0.94, w / 2], [rim, w / 2], [rim, -w / 2]]);
  lathe(m.spin, [c[0], c[1], c[2]], [[rim, w * 0.42 * side], [rim * 0.9, w * 0.34 * side]]);
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2, b = a + 0.16;
    tube(m.spin, [[c[0] + Math.cos(a) * rim * 0.16, c[1] + Math.sin(a) * rim * 0.16, c[2] + w * 0.3 * side], [c[0] + Math.cos(b) * rim * 0.94, c[1] + Math.sin(b) * rim * 0.94, c[2] + w * 0.38 * side]], r * 0.028, 6, 1);
  }
  lathe(m.spin, c, [[0.001, w * 0.34 * side], [rim * 0.2, w * 0.32 * side], [rim * 0.2, 0]], 20);
  if (!disc) return;
  const z = c[2] + w * 0.08 * side;
  lathe(m.parts.brakes, [c[0], c[1], z], [[rim * 0.28, 0.012], [rim * 0.84, 0.012], [rim * 0.84, -0.012], [rim * 0.28, -0.012]]);
  box(m.parts.brakes, [c[0] - rim * 0.66, c[1] + rim * 0.2, z], [rim * 0.3, rim * 0.62, 0.09], 0.05);
}

function combustion(e: Geo, [x, y, z]: V3, s: number) {
  box(e, [x, y, z], [0.5 * s, 0.3 * s, 0.44 * s], 0.04);
  box(e, [x, y + 0.2 * s, z], [0.46 * s, 0.1 * s, 0.24 * s], 0.05);
  box(e, [x, y - 0.2 * s, z], [0.4 * s, 0.1 * s, 0.32 * s], 0.05);
  for (let k = 0; k < 4; k++) {
    const px = x - 0.17 * s + k * 0.113 * s;
    lathe(e, [px, y + 0.06 * s, z + 0.25 * s], [[0.001, 0.03], [0.042 * s, 0.03], [0.042 * s, -0.04]], 16);
    tube(e, [[px, y + 0.1 * s, z - 0.22 * s], [px - 0.03, y + 0.06 * s, z - 0.33 * s], [x - 0.2 * s, y - 0.06 * s, z - 0.36 * s]], 0.022 * s, 8, 5);
  }
  lathe(e, [x - 0.1 * s, y - 0.06 * s, z + 0.27 * s], [[0.001, 0.05], [0.1 * s, 0.05], [0.1 * s, 0.01], [0.04, 0.0]], 24);
}

/** Motor elétrico: cilindro com aletas e o inversor em cima. Sem óleo, correia nem escapamento. */
function electricMotor(e: Geo, [x, y, z]: V3, s: number) {
  lathe(e, [x, y, z], [[0.001, 0.24 * s], [0.13 * s, 0.24 * s], [0.17 * s, 0.19 * s], [0.17 * s, -0.19 * s], [0.13 * s, -0.24 * s], [0.001, -0.24 * s]], 36);
  for (let k = 0; k < 7; k++) lathe(e, [x, y, z + (k - 3) * 0.05 * s], [[0.17 * s, 0.008], [0.19 * s, 0.008], [0.19 * s, -0.008], [0.17 * s, -0.008]], 36);
  box(e, [x, y + 0.27 * s, z], [0.34 * s, 0.13 * s, 0.4 * s], 0.05);
}

/** Motor, câmbio, radiador, bateria, eixo e molas, na posição e na escala de cada veículo. */
function underbody(m: Model, o: { electric: boolean; engine: V3; s: number; rear: number; front: number; track: number; axle: number; drive: boolean; battery: V3; radiator: [number, number, number, number] }) {
  const [x, y, z] = o.engine, s = o.s, e = m.parts.engine;
  if (o.electric) electricMotor(e, [x, y - 0.1 * s, z], s);
  else combustion(e, [x, y, z], s);
  const t = m.parts.transmission;
  hull(t, x - 0.72 * s, x - 0.26 * s, (q) => y - mix(0.1, 0.19, (q - x + 0.72 * s) / (0.46 * s)) * s, (q) => y + mix(0.08, 0.15, (q - x + 0.72 * s) / (0.46 * s)) * s, (q) => mix(0.1, 0.19, (q - x + 0.72 * s) / (0.46 * s)) * s, 2.6, 0, 16, 24);
  if (o.drive) {
    tube(t, [[x - 0.7 * s, y - 0.02, z], [o.rear + 0.15, o.axle, 0]], 0.04 * s, 12, 2);
    box(t, [o.rear, o.axle, 0], [0.26 * s, 0.22 * s, 0.26 * s], 0.08);
  }
  for (const ax of [o.front, o.rear]) tube(t, [[ax, o.axle, -o.track], [ax, o.axle, o.track]], 0.024 * s, 8, 1);
  const c = m.parts.cooling, [rx, ry, rh, rw] = o.radiator;
  box(c, [rx, ry, 0], [0.05, rh, rw], 0.02);
  for (let k = 1; k < 9; k++) tube(c, [[rx + 0.035, ry - rh / 2 + (k * rh) / 9, -rw / 2], [rx + 0.035, ry - rh / 2 + (k * rh) / 9, rw / 2]], 0.006, 5, 1);
  tube(c, [[rx, ry + rh * 0.35, rw * 0.3], [(rx + x) / 2, ry + rh * 0.55, rw * 0.3], [x + 0.2 * s, y + 0.16 * s, z + 0.1]], 0.026 * s, 8, 6);
  tube(c, [[rx, ry - rh * 0.35, -rw * 0.3], [(rx + x) / 2, ry - rh * 0.45, -rw * 0.25], [x + 0.2 * s, y - 0.1 * s, z - 0.1]], 0.026 * s, 8, 6);
  const b = m.parts.electrical, [bx, by, bz] = o.battery;
  box(b, [bx, by, bz], [0.24 * s, 0.19 * s, 0.17 * s], 0.03);
  for (const q of [-0.07, 0.07]) lathe(b, [bx + q * s, by + 0.11 * s, bz], [[0.001, 0.02], [0.02 * s, 0.02], [0.02 * s, -0.02]], 10);
  const f = m.parts.suspension_steering;
  for (const ax of [o.front, o.rear]) for (const sd of [-1, 1]) {
    spring(f, [ax, o.axle + 0.05, sd * (o.track - 0.22)], 0.065 * s, 0.34 * s);
    tube(f, [[ax, o.axle, sd * (o.track - 0.05)], [ax - 0.28 * s, o.axle - 0.05, sd * 0.25 * s]], 0.02 * s, 7, 2);
    tube(f, [[ax, o.axle, sd * (o.track - 0.05)], [ax + 0.24 * s, o.axle - 0.05, sd * 0.25 * s]], 0.02 * s, 7, 2);
  }
  tube(f, [[o.front - 0.16 * s, o.axle + 0.03, -o.track + 0.1], [o.front - 0.16 * s, o.axle + 0.03, o.track - 0.1]], 0.018 * s, 7, 1);
}

const blank = (size: V3, wheels: Wheel[], arch: number, water: number | null = null): Model =>
  ({ body: geo(), cabin: geo(), trace: geo(), head: geo(), tail: geo(), frame: geo(), spin: geo(), parts: parts(), anchors: {}, wheels, arch, size, water });
const four = (front: number, rear: number, r: number, z: number, w: number): Wheel[] => [front, rear].flatMap((x) => [-1, 1].map((s) => ({ c: [x, r, s * z] as V3, r, w })));

interface Shape {
  L: [number, number]; lo: [number, number][]; hi: [number, number][]; half: [number, number][]; n: number;
  cab: { x: [number, number]; lo: [number, number][]; hi: [number, number][]; half: [number, number][]; n: number; tuck: number };
  front: number; rear: number; r: number; w: number; size: V3; s: number; drive: boolean; engine: V3;
  doors: number[]; pillars: number[];
  /** Altura do farol e da lanterna. */
  lamp: [number, number];
}

const CAR: Shape = {
  L: [-2.28, 2.3], n: 4.6,
  lo: [[-2.28, 0.5], [-2.15, 0.3], [-1.7, 0.2], [1.8, 0.18], [2.15, 0.22], [2.3, 0.42]],
  hi: [[-2.28, 0.86], [-2.1, 0.97], [-1.5, 0.99], [0, 0.93], [0.9, 0.9], [1.6, 0.82], [2.1, 0.68], [2.3, 0.52]],
  half: [[-2.28, 0.6], [-2.12, 0.78], [-1.5, 0.9], [-0.4, 0.87], [0.4, 0.87], [1.45, 0.91], [1.95, 0.82], [2.18, 0.66], [2.3, 0.46]],
  cab: { x: [-1.95, 1.12], n: 3.6, tuck: 0.3, lo: [[-1.95, 0.9], [1.12, 0.82]], hi: [[-1.95, 0.95], [-1.45, 1.2], [-0.8, 1.38], [-0.2, 1.43], [0.25, 1.36], [0.7, 1.13], [1.12, 0.86]], half: [[-1.95, 0.66], [-1.2, 0.8], [0.3, 0.81], [1.12, 0.7]] },
  front: 1.42, rear: -1.38, r: 0.345, w: 0.23, size: [4.6, 1.45, 1.84], s: 1, drive: false, engine: [1.42, 0.6, 0.06], doors: [0.02, -0.86], pillars: [-0.02, -0.92], lamp: [0.6, 0.84],
};
const PICKUP: Shape = {
  L: [-2.65, 2.55], n: 7,
  lo: [[-2.65, 0.56], [-2.5, 0.42], [2.3, 0.38], [2.55, 0.5]],
  hi: [[-2.65, 1.08], [-0.7, 1.1], [0.6, 1.08], [1.3, 1.07], [2.2, 1.0], [2.55, 0.86]],
  half: [[-2.65, 0.84], [-2.4, 0.93], [0, 0.91], [1.7, 0.94], [2.3, 0.86], [2.55, 0.68]],
  cab: { x: [-0.95, 1.35], n: 4.5, tuck: 0.22, lo: [[-0.95, 1.0], [1.35, 1.0]], hi: [[-0.95, 1.1], [-0.82, 1.68], [-0.3, 1.77], [0.35, 1.76], [0.8, 1.55], [1.35, 1.08]], half: [[-0.95, 0.82], [0, 0.85], [1.35, 0.78]] },
  front: 1.65, rear: -1.6, r: 0.41, w: 0.27, size: [5.2, 1.8, 1.9], s: 1.12, drive: true, engine: [1.6, 0.76, 0], doors: [0.12, -0.74], pillars: [0.1], lamp: [0.84, 0.94],
};
const VAN: Shape = {
  L: [-2.45, 2.4], n: 8,
  lo: [[-2.45, 0.42], [-2.3, 0.3], [2.1, 0.28], [2.4, 0.42]],
  hi: [[-2.45, 1.94], [-2.3, 2.02], [0.6, 2.02], [1.05, 1.92], [1.6, 1.36], [1.95, 1.06], [2.3, 0.86], [2.4, 0.66]],
  half: [[-2.45, 0.86], [-2.2, 0.95], [1.4, 0.95], [2.1, 0.86], [2.4, 0.62]],
  cab: { x: [0.25, 1.72], n: 7, tuck: 0.06, lo: [[0.25, 1.22], [1.72, 1.16]], hi: [[0.25, 1.86], [0.95, 1.86], [1.3, 1.6], [1.72, 1.2]], half: [[0.25, 0.962], [1.4, 0.955], [1.72, 0.9]] },
  front: 1.5, rear: -1.5, r: 0.36, w: 0.24, size: [4.9, 2.05, 1.9], s: 1.05, drive: false, engine: [1.66, 0.64, 0], doors: [0.28, -1.0], pillars: [0.5, 1.1], lamp: [0.68, 1.05],
};

/** Linhas que dizem que carro é este: portas, janelas, vinco lateral, faróis e lanternas. */
function details(m: Model, k: Shape) {
  const lo = curve(k.lo), hi = curve(k.hi), half = curve(k.half), side = sideAt(lo, hi, half, k.n, 0.06);
  const c = k.cab, clo = curve(c.lo), chi = curve(c.hi), cab = sideAt(clo, chi, curve(c.half), c.n, c.tuck);
  for (const s of [-1, 1]) {
    const on = (pts: [number, number][], f = side): V3[] => pts.map(([x, y]) => [x, y, s * (f(x, y) + 0.008)]);
    for (const x of k.doors) {
      const top = hi(x) - 0.07, low = lo(x) + 0.1;
      tube(m.trace, on([[x, top], [x + 0.02, mix(top, low, 0.3)], [x + 0.02, mix(top, low, 0.7)], [x - 0.02, low]]), 0.006, 5, 6);
      tube(m.trace, on([[x + 0.1, top - 0.09], [x + 0.26, top - 0.088]]), 0.013, 6, 2);
    }
    const sill = k.r + 0.02;
    tube(m.trace, on([[k.rear + k.r * 1.25, sill], [0, sill - 0.02], [k.front - k.r * 1.25, sill]]), 0.007, 5, 8);
    const belt = (x: number) => mix(lo(x), hi(x), 0.72);
    tube(m.trace, on(Array.from({ length: 13 }, (_, i) => { const x = mix(k.L[0] + 0.2, k.L[1] - 0.3, i / 12); return [x, belt(x)]; })), 0.005, 5, 4);
    const roof = Array.from({ length: 15 }, (_, i): [number, number] => { const x = mix(c.x[0] + 0.24, c.x[1] - 0.14, i / 14); return [x, mix(clo(x), chi(x), 0.86)]; });
    tube(m.trace, on(roof, cab), 0.011, 6, 4);
    for (const x of k.pillars) tube(m.trace, on([[x, mix(clo(x), chi(x), 0.12)], [x - 0.03, mix(clo(x), chi(x), 0.5)], [x - 0.07, mix(clo(x), chi(x), 0.86)]], cab), 0.014, 6, 5);
    const nose = k.L[1], back = k.L[0], ny = k.lamp[0], by = k.lamp[1];
    tube(m.head, on([[nose - 0.5, ny + 0.06], [nose - 0.28, ny + 0.03], [nose - 0.1, ny], [nose - 0.035, ny - 0.015]]), 0.02, 8, 8);
    tube(m.tail, on([[back + 0.42, by + 0.02], [back + 0.16, by + 0.02], [back + 0.04, by]]), 0.02, 8, 8);
    const mx = c.x[1] - 0.42, my = clo(mx) + 0.12;
    hull(m.trace, mx - 0.07, mx + 0.1, curve([[mx - 0.07, my], [mx + 0.1, my + 0.03]]), curve([[mx - 0.07, my + 0.14], [mx + 0.1, my + 0.1]]), () => 0.09, 3, 0, 6, 20, s * (cab(mx, my) + 0.12));
  }
  const bar = (x: number, y: number) => { const w = side(x, y); return [[x, y, -w], [x + Math.sign(x) * 0.02, y, 0], [x, y, w]] as V3[]; };
  tube(m.tail, bar(k.L[0] + 0.03, k.lamp[1]), 0.012, 6, 10);
  tube(m.head, bar(k.L[1] - 0.03, k.lamp[0] - 0.015), 0.006, 6, 10);
}

/** Bateria de tração no assoalho, em módulos. */
function tractionBattery(m: Model, x: number, y: number, len: number, wide: number) {
  const n = Math.max(4, Math.round(len / 0.34));
  for (let k = 0; k < n; k++) for (const s of [-1, 1]) box(m.parts.high_voltage, [x - len / 2 + ((k + 0.5) * len) / n, y, (s * wide) / 4], [len / n - 0.03, 0.13, wide / 2 - 0.03], 0.03);

  m.anchors.high_voltage = [x, y + 0.1, wide / 4];
}

function shaped(k: Shape, electric: boolean): Model {
  const m = blank(k.size, four(k.front, k.rear, k.r, k.size[2] / 2 - k.w / 2 - 0.02, k.w), k.r * 1.2);
  hull(m.body, ...k.L, curve(k.lo), curve(k.hi), curve(k.half), k.n, 0.06, 120, 64);
  hull(m.cabin, ...k.cab.x, curve(k.cab.lo), curve(k.cab.hi), curve(k.cab.half), k.cab.n, k.cab.tuck, 80, 48);
  for (const w of m.wheels) wheel(m, w, Math.sign(w.c[2]));
  details(m, k);
  const nose = k.L[1] - 0.2, track = k.size[2] / 2 - 0.2, h = k.size[1];
  underbody(m, { electric, engine: k.engine, s: k.s, rear: k.rear, front: k.front, track, axle: k.r, drive: k.drive, battery: [k.engine[0] - 0.05, k.engine[1] + 0.1, -0.52], radiator: [nose, k.engine[1] - 0.06, 0.4, 1.0] });
  if (electric) tractionBattery(m, (k.front + k.rear) / 2, k.r - 0.02, k.front - k.rear - 2 * k.r - 0.16, k.size[2] - 0.5);
  else tube(m.frame, [[k.engine[0] - 0.3, k.r - 0.08, -0.3], [0, k.r - 0.1, -0.3], [k.rear + 0.7, k.r - 0.08, -0.34], [k.rear - 0.55, k.r, -0.5], [k.L[0] + 0.08, k.r, -0.5]], 0.035, 8, 6);
  for (const s of [-1, 1]) for (const x of [k.cab.x[0] + 1.2, k.cab.x[0] + 2.1]) if (x < k.cab.x[1] - 0.5) { box(m.frame, [x, k.r + 0.22, s * 0.38], [0.5, 0.12, 0.46], 0.06); box(m.frame, [x - 0.27, (k.r + 0.26 + h * 0.78) / 2, s * 0.38], [0.13, h * 0.78 - k.r - 0.26, 0.44], 0.07); }
  Object.assign(m.anchors, {
    engine: [k.engine[0], k.engine[1] + 0.3, 0.1], transmission: [k.engine[0] - 0.55, k.engine[1], 0], brakes: [k.front, k.r + 0.1, k.size[2] / 2], cooling: [nose, k.engine[1] + 0.1, 0.3],
    suspension_steering: [k.rear, k.r + 0.34, track - 0.2], electrical: [k.engine[0] - 0.05, k.engine[1] + 0.22, -0.52], tires: [k.rear, k.r * 1.7, k.size[2] / 2],
  } satisfies Model["anchors"]);
  return m;
}

function bus(electric: boolean): Model {
  const r = 0.5, W = 2.5, m = blank([11, 3.2, W], four(3.5, -2.9, r, W / 2 - 0.18, 0.32), r * 1.2);
  for (const s of [-1, 1]) { for (let x = -4.6; x < 4.9; x += 1.15) tube(m.trace, [[x, 1.5, s * 1.245], [x, 2.68, s * 1.235]], 0.022, 6, 1); tube(m.head, [[5.42, 0.85, s * 1.02], [5.5, 0.85, s * 0.66]], 0.05, 8, 2); tube(m.tail, [[-5.5, 1.1, s * 1.0], [-5.5, 1.1, s * 0.6]], 0.05, 8, 2); }
  const half = curve([[-5.5, 1.1], [-5.3, 1.22], [5.1, 1.22], [5.5, 1.02]]);
  hull(m.body, -5.5, 5.5, curve([[-5.5, 0.5], [-5.3, 0.36], [5.2, 0.34], [5.5, 0.5]]), curve([[-5.5, 3.0], [-5.2, 3.2], [4.7, 3.2], [5.3, 2.9], [5.5, 1.5]]), half, 10, 0.02, 140, 64);
  hull(m.cabin, -5.1, 5.47, () => 1.45, curve([[-5.1, 2.72], [4.6, 2.72], [5.2, 2.66], [5.47, 1.7]]), (x) => half(x) + 0.012, 12, 0, 90, 48);
  for (const w of m.wheels) wheel(m, w, Math.sign(w.c[2]));
  underbody(m, { electric, engine: [-4.5, 0.95, 0], s: 1.7, rear: -2.9, front: 3.5, track: 1.02, axle: r, drive: false, battery: [-3.6, 0.72, -0.8], radiator: [-5.25, 1.0, 0.8, 1.5] });
  if (electric) tractionBattery(m, 0.3, 0.55, 4.4, 1.9);
  for (let x = -4; x < 4.4; x += 0.95) for (const s of [-1, 1]) { box(m.frame, [x, 1.05, s * 0.72], [0.46, 0.12, 0.86], 0.06); box(m.frame, [x - 0.24, 1.4, s * 0.72], [0.1, 0.7, 0.86], 0.06); }
  Object.assign(m.anchors, { engine: [-4.5, 1.5, 0.2], transmission: [-5.0, 0.95, 0.3], brakes: [3.5, 0.7, 1.25], cooling: [-5.25, 1.4, -0.4], suspension_steering: [-2.9, 1.0, 0.9], electrical: [-3.6, 0.95, -0.8], tires: [-2.9, 0.9, 1.25] } satisfies Model["anchors"]);
  return m;
}

function truck(electric: boolean): Model {
  const r = 0.5, W = 2.5, xs = [3.9, 0.9, -3.6, -4.75];
  const m = blank([11.4, 3.9, W], xs.flatMap((x) => [-1, 1].map((s) => ({ c: [x, r, s * (W / 2 - 0.18)] as V3, r, w: 0.34 }))), r * 1.16);
  hull(m.body, 3.05, 5.35, curve([[3.05, 0.62], [5.1, 0.42], [5.35, 0.6]]), curve([[3.05, 3.5], [3.4, 3.72], [4.3, 3.66], [4.9, 3.1], [5.3, 2.4], [5.35, 1.6]]), curve([[3.05, 1.18], [4.9, 1.2], [5.35, 1.04]]), 9, 0.03, 60, 64);
  hull(m.cabin, 3.9, 5.36, () => 1.75, curve([[3.9, 2.72], [4.9, 2.7], [5.36, 2.05]]), curve([[3.9, 1.2], [4.9, 1.215], [5.36, 1.05]]), 10, 0, 40, 48);
  box(m.body, [-1.3, 2.35, 0], [8.1, 2.7, 2.46], 0.02);
  for (const s of [-1, 1]) { tube(m.head, [[5.3, 0.95, s * 1.0], [5.37, 0.95, s * 0.66]], 0.05, 8, 2); tube(m.tail, [[-5.36, 0.9, s * 1.1], [-5.36, 0.9, s * 0.7]], 0.05, 8, 2); tube(m.trace, [[3.3, 0.8, s * 1.2], [3.3, 3.2, s * 1.2]], 0.014, 6, 2); tube(m.trace, [[4.5, 0.8, s * 1.215], [4.5, 3.1, s * 1.2]], 0.014, 6, 2); }
  for (const w of m.wheels) wheel(m, w, Math.sign(w.c[2]));
  underbody(m, { electric, engine: [4.2, 1.1, 0], s: 1.75, rear: 0.9, front: 3.9, track: 1.02, axle: r, drive: true, battery: [2.4, 0.75, -0.95], radiator: [5.1, 1.1, 0.9, 1.5] });
  for (const s of [-1, 1]) tube(m.frame, [[4.9, 0.82, s * 0.42], [-5.2, 0.82, s * 0.42]], 0.07, 8, 1);
  for (let x = -5; x < 4; x += 0.9) tube(m.frame, [[x, 0.82, -0.42], [x, 0.82, 0.42]], 0.04, 6, 1);
  if (electric) tractionBattery(m, -1.3, 0.72, 3.2, 1.9);
  else box(m.frame, [2.2, 0.72, 0.95], [1.1, 0.5, 0.46], 0.12);
  Object.assign(m.anchors, { engine: [4.2, 1.7, 0.3], transmission: [2.9, 1.05, 0], brakes: [3.9, 0.7, 1.25], cooling: [5.1, 1.5, 0.5], suspension_steering: [0.9, 1.05, 0.85], electrical: [2.4, 1.0, -0.95], tires: [-3.6, 0.9, 1.25] } satisfies Model["anchors"]);
  return m;
}

function motorcycle(electric: boolean): Model {
  const r = 0.315, F = 0.72, R = -0.7, m = blank([2.1, 1.15, 0.78], [{ c: [F, r, 0], r, w: 0.12 }, { c: [R, r, 0], r, w: 0.17 }], 0);
  for (const w of m.wheels) wheel(m, w, 1);
  hull(m.body, -0.12, 0.42, curve([[-0.12, 0.76], [0.42, 0.74]]), curve([[-0.12, 0.84], [0.1, 1.0], [0.3, 0.99], [0.42, 0.86]]), curve([[-0.12, 0.09], [0.15, 0.17], [0.34, 0.15], [0.42, 0.06]]), 2.8, 0.2, 40, 36);
  hull(m.body, -0.86, -0.08, curve([[-0.86, 0.9], [-0.5, 0.78], [-0.08, 0.74]]), curve([[-0.86, 0.95], [-0.6, 0.91], [-0.3, 0.82], [-0.08, 0.84]]), curve([[-0.86, 0.04], [-0.5, 0.13], [-0.08, 0.11]]), 3, 0.1, 40, 30);
  hull(m.body, 0.5, 0.72, curve([[0.5, 0.78], [0.72, 0.84]]), curve([[0.5, 1.04], [0.72, 0.93]]), curve([[0.5, 0.13], [0.72, 0.07]]), 3, 0.2, 16, 30);
  hull(m.cabin, 0.44, 0.66, curve([[0.44, 1.02], [0.66, 0.97]]), curve([[0.44, 1.19], [0.66, 0.99]]), curve([[0.44, 0.1], [0.66, 0.08]]), 3, 0.3, 14, 24);
  for (const s of [-1, 1]) {
    tube(m.parts.suspension_steering, [[F, r, s * 0.1], [0.46, 1.0, s * 0.1]], 0.024, 10, 1);
    tube(m.frame, [[0.44, 0.92, 0], [0.2, 0.74, s * 0.13], [-0.18, 0.66, s * 0.13], [-0.28, 0.34, s * 0.11]], 0.02, 8, 6);
    tube(m.frame, [[0.44, 0.86, 0], [0.34, 0.5, s * 0.12], [0.16, 0.25, s * 0.12], [-0.28, 0.3, s * 0.11]], 0.018, 8, 6);
    tube(m.parts.transmission, [[-0.26, 0.36, s * 0.1], [R, r, s * 0.11]], 0.024, 8, 1);
    tube(m.parts.suspension_steering, [[0.48, 1.0, 0], [0.42, 1.06, s * 0.2], [0.34, 1.05, s * 0.36]], 0.014, 8, 5);
  }
  hull(m.head, 0.69, 0.75, () => 0.85, () => 0.94, () => 0.06, 3, 0, 2, 20); box(m.tail, [-0.87, 0.925, 0], [0.03, 0.04, 0.09], 0.02);
  spring(m.parts.suspension_steering, [-0.3, 0.42, 0], 0.045, 0.26, 6);
  const e = m.parts.engine;
  if (electric) {
    electricMotor(e, [-0.14, 0.34, 0], 0.55);
    box(m.parts.high_voltage, [0.12, 0.54, 0], [0.3, 0.32, 0.24], 0.06);
    m.anchors.high_voltage = [0.14, 0.64, 0.12];
  } else {
    box(e, [0.02, 0.4, 0], [0.4, 0.22, 0.24], 0.08);
    for (let k = 0; k < 6; k++) box(e, [0.13 + k * 0.012, 0.53 + k * 0.026, 0], [0.19, 0.012, 0.22], 0.05);
    lathe(e, [-0.02, 0.38, 0.13], [[0.001, 0.04], [0.085, 0.035], [0.095, 0]], 28);
    tube(e, [[0.24, 0.55, 0], [0.34, 0.36, 0.05], [0.18, 0.2, 0.09], [-0.25, 0.22, 0.13]], 0.022, 9, 7);
    tube(e, [[-0.25, 0.22, 0.13], [-0.62, 0.42, 0.18]], 0.048, 12, 2);
  }
  tube(m.parts.transmission, [[-0.16, 0.42, -0.14], [R, r + 0.09, -0.12]], 0.01, 6, 1); tube(m.parts.transmission, [[-0.16, 0.32, -0.14], [R, r - 0.09, -0.12]], 0.01, 6, 1);
  lathe(m.parts.transmission, [R, r, -0.12], [[0.05, 0.005], [0.1, 0.005], [0.1, -0.005], [0.05, -0.005]], 28);
  box(m.parts.cooling, [0.36, 0.6, 0], [0.035, 0.2, 0.26], 0.03); box(m.parts.electrical, [-0.2, 0.7, 0], [0.13, 0.11, 0.1], 0.04);
  Object.assign(m.anchors, { engine: [0.02, 0.5, 0.12], transmission: [-0.45, 0.36, -0.12], brakes: [F, r + 0.1, 0.07], cooling: [0.37, 0.66, 0.1], suspension_steering: [0.55, 0.8, 0.1], electrical: [-0.2, 0.77, 0], tires: [R, r * 1.8, 0.05] } satisfies Model["anchors"]);
  return m;
}

function jetski(electric: boolean): Model {
  const m = blank([3.3, 1.15, 1.2], [], 0, 0.24), x0 = -1.6, x1 = 1.65;
  const half = curve([[-1.6, 0.5], [-1, 0.58], [0.3, 0.56], [1.1, 0.34], [1.65, 0.04]]);
  hull(m.body, x0, x1, curve([[-1.6, 0.12], [0.6, 0.04], [1.2, 0.18], [1.65, 0.46]]), curve([[-1.6, 0.4], [0.4, 0.5], [1.65, 0.56]]), half, 2.6, -0.12, 90, 48);
  hull(m.body, -0.3, 1.5, curve([[-0.3, 0.42], [1.5, 0.5]]), curve([[-0.3, 0.52], [0.1, 0.72], [0.5, 0.86], [0.8, 0.82], [1.5, 0.56]]), curve([[-0.3, 0.2], [0.5, 0.34], [1.1, 0.26], [1.5, 0.06]]), 3, 0.3, 50, 40);
  hull(m.body, -1.3, 0.2, () => 0.42, curve([[-1.3, 0.66], [-0.7, 0.74], [-0.5, 0.7], [0.2, 0.68]]), curve([[-1.3, 0.16], [-0.4, 0.2], [0.2, 0.13]]), 3.4, 0.16, 40, 36);
  hull(m.cabin, 0.5, 0.78, curve([[0.5, 0.84], [0.78, 0.8]]), curve([[0.5, 1.02], [0.78, 0.84]]), curve([[0.5, 0.2], [0.78, 0.14]]), 3, 0.3, 12, 24);
  const st = m.frame;
  tube(st, [[0.52, 0.72, 0], [0.34, 0.96, 0]], 0.03, 8, 1); tube(st, [[0.26, 0.96, -0.36], [0.34, 0.98, 0], [0.26, 0.96, 0.36]], 0.018, 8, 5);
  (electric ? electricMotor : combustion)(m.parts.engine, [-0.1, 0.34, 0], 0.72);
  if (electric) tractionBattery(m, 0.72, 0.28, 0.8, 0.56);
  for (const q of [-1, 1]) tube(m.parts.hull, Array.from({ length: 15 }, (_, i): V3 => { const x = mix(-1.58, 1.62, i / 14); return [x, mix(0.27, 0.5, clamp((x + 0.4) / 2) ** 2), q * (half(x) + 0.015)]; }), 0.022, 8, 3);
  jetPump(m, -1.3, 0.2, -0.3);
  box(m.parts.cooling, [0.5, 0.36, -0.22], [0.2, 0.16, 0.1], 0.04); tube(m.parts.cooling, [[0.5, 0.36, -0.22], [0.1, 0.24, -0.24], [-0.9, 0.2, -0.16]], 0.022, 8, 7);
  box(m.parts.electrical, [0.62, 0.44, 0.18], [0.2, 0.16, 0.14], 0.03);
  Object.assign(m.anchors, { engine: [-0.1, 0.56, 0.1], propulsion: [-1.3, 0.3, 0.12], cooling: [0.5, 0.44, -0.22], electrical: [0.62, 0.52, 0.18], hull: [0.9, 0.3, 0.42] } satisfies Model["anchors"]);
  return m;
}

/** Turbina: túnel, rotor de pás e bocal. */
function jetPump(m: Model, x: number, y: number, from: number) {
  const t = m.parts.propulsion;
  tube(t, [[from, y + 0.05, 0], [x, y, 0]], 0.022, 10, 2);
  surface(t, 8, 28, (u, v) => { const a = v * Math.PI * 2, r = mix(0.13, 0.075, u * u); return [mix(x + 0.12, x - 0.26, u), y + r * Math.sin(a), r * Math.cos(a)]; });
  propeller(t, [x, y, 0], 0.115, 5);
}
function propeller(t: Geo, [x, y, z]: V3, r: number, blades: number) {
  for (let k = 0; k < blades; k++) surface(t, 6, 6, (u, v) => { const q = r * (0.16 + 0.84 * u), a = (k / blades) * Math.PI * 2 + (v - 0.5) * 1.1 * (1 - u * 0.35); return [x + (v - 0.5) * r * 0.55, y + q * Math.sin(a), z + q * Math.cos(a)]; });
}

function boat(electric: boolean): Model {
  const m = blank([7, 1.9, 2.3], [], 0, 0.36);
  const half = curve([[-3, 1.04], [-1, 1.14], [1, 1.06], [2.3, 0.62], [3.2, 0.04]]), deck = curve([[-3, 0.96], [0, 1.0], [3.2, 1.2]]);
  surface(m.body, 110, 40, (u, v) => {
    const x = mix(-3, 3.2, u), w = (v - 0.5) * 2, a = Math.abs(w), keel = curve([[-3, 0.2], [1, 0.14], [2.4, 0.44], [3.2, 1.0]])(x), k = a < 0.6 ? a / 0.6 : 1, chine = mix(keel, deck(x), 0.38);
    return [x, a < 0.6 ? mix(keel, chine, k) : mix(chine, deck(x), (a - 0.6) / 0.4), Math.sign(w) * half(x) * (a < 0.6 ? 0.86 * k : mix(0.86, 1, (a - 0.6) / 0.4))];
  });
  hull(m.body, 0.5, 3.14, (x) => deck(x) - 0.06, (x) => deck(x) + 0.02 + 0.16 * Math.max(0, 1 - ((x - 1.3) / 1.6) ** 2), (x) => half(x) * 0.98, 3, 0, 40, 36);
  hull(m.cabin, 0.35, 1.3, () => 1.12, curve([[0.35, 1.72], [0.6, 1.6], [1.3, 1.16]]), curve([[0.35, 0.9], [1.3, 0.7]]), 7, 0.14, 24, 40);
  for (const s of [-1, 1]) { box(m.frame, [-0.2, 0.72, s * 0.5], [0.5, 0.14, 0.5], 0.07); box(m.frame, [-0.45, 1.03, s * 0.5], [0.13, 0.54, 0.5], 0.07); tube(m.frame, [[-3, 0.98, s * 1.0], [0, 1.02, s * 1.1]], 0.03, 8, 4); }
  box(m.frame, [-2.1, 0.7, 0], [0.55, 0.16, 1.5], 0.07);
  for (const q of [-1, 1]) tube(m.parts.hull, Array.from({ length: 19 }, (_, i): V3 => { const x = mix(-3, 3.18, i / 18); return [x, deck(x) - 0.04, q * (half(x) + 0.015)]; }), 0.035, 8, 3);
  const e = m.parts.engine;
  hull(e, -3.66, -3.1, curve([[-3.66, 1.16], [-3.1, 1.08]]), curve([[-3.66, 1.58], [-3.4, 1.72], [-3.1, 1.62]]), curve([[-3.66, 0.16], [-3.4, 0.24], [-3.1, 0.2]]), 3.4, 0.16, 20, 30);
  if (electric) { electricMotor(e, [-3.38, 1.28, 0], 0.5); tractionBattery(m, -1.3, 0.5, 1.3, 1.3); } else combustion(e, [-3.36, 1.34, 0], 0.5);
  const t = m.parts.propulsion;
  hull(t, -3.5, -3.22, () => 0.14, () => 1.12, () => 0.055, 2.4, 0, 8, 24);
  hull(t, -3.72, -3.0, curve([[-3.72, 0.17], [-3.4, 0.07], [-3.0, 0.2]]), curve([[-3.72, 0.26], [-3.4, 0.33], [-3.0, 0.22]]), curve([[-3.72, 0.05], [-3.4, 0.1], [-3.0, 0.01]]), 2, 0, 16, 20);
  propeller(t, [-3.78, 0.21, 0], 0.19, 3);
  const st = m.frame;
  tube(st, [[0.5, 1.1, 0.5], [0.22, 1.24, 0.5]], 0.025, 8, 1);
  tube(st, Array.from({ length: 13 }, (_, i): V3 => { const a = (i / 12) * Math.PI * 2; return [0.22 + 0.06 * Math.sin(a), 1.24 + 0.17 * Math.sin(a), 0.5 + 0.18 * Math.cos(a)]; }), 0.014, 7, 2);
  tube(st, [[0.5, 1.0, 0.6], [-1, 0.86, 0.98], [-3.2, 1.0, 0.3]], 0.014, 6, 8);
  tube(m.parts.cooling, [[-3.3, 0.4, 0.08], [-3.26, 0.9, 0.1], [-3.3, 1.3, 0.18]], 0.022, 8, 6);
  box(m.parts.electrical, [-2.5, 0.6, -0.6], [0.3, 0.22, 0.2], 0.03);
  Object.assign(m.anchors, { engine: [-3.38, 1.66, 0], propulsion: [-3.6, 0.28, 0], cooling: [-3.28, 0.9, 0.12], electrical: [-2.5, 0.74, -0.6], hull: [1.2, 0.6, 1.0] } satisfies Model["anchors"]);
  return m;
}

const BUILD: Record<TwinType, (electric: boolean) => Model> = {
  car: (e) => shaped(CAR, e), other: (e) => shaped(CAR, e), pickup: (e) => shaped(PICKUP, e), van: (e) => shaped(VAN, e), truck, bus, motorcycle, jetski, boat,
};
const cache = new Map<string, Model>();
export function modelFor(type: TwinType, electric = false): Model {
  const key = `${type}:${electric}`, m = cache.get(key) ?? BUILD[type](electric);
  cache.set(key, m);
  return m;
}

export interface Kit { part: Geo; rest: Geo; center: V3; radius: number }
const kits = new Map<Part, Kit>();
/** Uma peça sozinha, para as listas. Pneu, freio e suspensão mostram uma roda só. */
export function kitFor(part: Part): Kit {
  const was = kits.get(part);
  if (was) return was;
  let part0 = geo(), rest = geo();
  const one = blank([1, 1, 1], [], 0);
  if (part === "tires" || part === "brakes") {
    wheel(one, { c: [0, 0, 0], r: 0.34, w: 0.23 }, 1);
    part0 = one.parts[part]; if (part === "tires") rest = one.spin;
  } else if (part === "suspension_steering") {
    spring(part0, [0, 0, 0], 0.09, 0.42, 6); tube(part0, [[0, -0.1, 0], [0, 0.56, 0]], 0.03, 12, 1);
    for (const x of [-1, 1]) tube(part0, [[0, -0.06, 0], [x * 0.3, -0.12, -0.2]], 0.026, 8, 2);
  } else if (part === "propulsion") { propeller(part0, [0, 0, 0], 0.3, 4); lathe(part0, [0, 0, 0], [[0.001, 0.02], [0.06, 0.01]], 12); tube(rest, [[0.1, 0, 0], [0.5, 0, 0]], 0.05, 14, 1); }
  else if (part === "hull") { const b = modelFor("jetski"); part0 = b.body; rest = b.parts.hull; }
  else part0 = modelFor("car", part === "high_voltage").parts[part];
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < part0.p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], part0.p[i]); hi[i % 3] = Math.max(hi[i % 3], part0.p[i]); }
  const kit = { part: part0, rest, center: lo.map((v, i) => (v + hi[i]) / 2) as V3, radius: Math.hypot(...lo.map((v, i) => hi[i] - v)) / 2 };
  kits.set(part, kit);
  return kit;
}
