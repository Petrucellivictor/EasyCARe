/** Geometria procedural do gêmeo digital: superfícies, tubos, discos e caixas, sem modelo externo. Unidade: metro. */
export type V3 = [number, number, number];
export interface Geo { p: number[]; n: number[]; i: number[] }

export const geo = (): Geo => ({ p: [], n: [], i: [] });
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Curva suave por pontos [x, y], sem passar do ponto entre eles. */
export function curve(points: [number, number][]) {
  const m = points.map((_, i) => {
    if (i === 0 || i === points.length - 1) return 0;
    const a = (points[i][1] - points[i - 1][1]) / (points[i][0] - points[i - 1][0]);
    const b = (points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0]);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (x: number) => {
    if (x <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) {
      const [x0, y0] = points[i - 1], [x1, y1] = points[i];
      if (x > x1) continue;
      const h = x1 - x0, t = (x - x0) / h, t2 = t * t, t3 = t2 * t;
      return y0 * (2 * t3 - 3 * t2 + 1) + m[i - 1] * h * (t3 - 2 * t2 + t) + y1 * (3 * t2 - 2 * t3) + m[i] * h * (t3 - t2);
    }
    return points[points.length - 1][1];
  };
}

/** Malha de uma superfície f(u, v), com a normal tirada da própria superfície. Serve para os dois lados. */
export function surface(out: Geo, nu: number, nv: number, f: (u: number, v: number) => V3) {
  const base = out.p.length / 3, e = 1e-3;
  for (let a = 0; a <= nu; a++) for (let b = 0; b <= nv; b++) {
    const u = a / nu, v = b / nv;
    const du = sub(f(Math.min(1, u + e), v), f(Math.max(0, u - e), v)), dv = sub(f(u, Math.min(1, v + e)), f(u, Math.max(0, v - e)));
    out.p.push(...f(u, v)); out.n.push(...norm(cross(du, dv)));
  }
  for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) {
    const k = base + a * (nv + 1) + b;
    out.i.push(k, k + nv + 1, k + 1, k + 1, k + nv + 1, k + nv + 2);
  }
  return out;
}

const spow = (x: number, k: number) => Math.sign(x) * Math.abs(x) ** k;

/** Casco: uma seção arredondada em cada ponto do comprimento, com as pontas fechadas. `n` maior deixa a seção mais quadrada. */
export function hull(out: Geo, x0: number, x1: number, lo: (x: number) => number, hi: (x: number) => number, half: (x: number) => number, n = 4, tuck = 0, nu = 72, nv = 48, z = 0) {
  const at = (u: number, v: number): V3 => {
    const x = mix(x0, x1, u), a = v * Math.PI * 2, y0 = lo(x), h = (hi(x) - y0) / 2;
    const s = spow(Math.sin(a), 2 / n), c = spow(Math.cos(a), 2 / n);
    return [x, y0 + h + h * s, z + half(x) * c * (1 - (tuck * (s + 1)) / 2)];
  };
  surface(out, nu, nv, at);
  for (const [u, side] of [[0, -1], [1, 1]]) {
    const k = out.p.length / 3, x = mix(x0, x1, u);
    out.p.push(x, (lo(x) + hi(x)) / 2, z); out.n.push(side, 0, 0);
    for (let j = 0; j <= nv; j++) { out.p.push(...at(u, j / nv)); out.n.push(side, 0, 0); }
    for (let j = 0; j < nv; j++) out.i.push(k, k + 1 + j, k + 2 + j);
  }
  return out;
}

/** Meia largura do casco na altura `y`: serve para desenhar portas, faróis e vincos em cima dele. */
export function sideAt(lo: (x: number) => number, hi: (x: number) => number, half: (x: number) => number, n: number, tuck: number) {
  return (x: number, y: number) => {
    const h = (hi(x) - lo(x)) / 2, s = clamp((y - lo(x) - h) / h, -0.995, 0.995);
    return half(x) * (1 - Math.abs(s) ** n) ** (1 / n) * (1 - (tuck * (s + 1)) / 2);
  };
}

export function box(out: Geo, c: V3, s: V3, r = 0.02) {
  return hull(out, c[0] - s[0] / 2, c[0] + s[0] / 2, () => c[1] - s[1] / 2, () => c[1] + s[1] / 2, () => s[2] / 2, 2 + 0.24 / Math.max(r, 0.01), 0, 1, 40, c[2]);
}

export function append(out: Geo, g: Geo) {
  const base = out.p.length / 3;
  out.p.push(...g.p); out.n.push(...g.n); for (const i of g.i) out.i.push(i + base);
  return out;
}

/** Tubo por uma linha de pontos. */
export function tube(out: Geo, path: V3[], r: number, sides = 10, smooth = 8) {
  const axis = [0, 1, 2].map((k) => curve(path.map((p, i) => [i, p[k]])));
  const at = (t: number): V3 => [axis[0](t), axis[1](t), axis[2](t)];
  const end = path.length - 1;
  return surface(out, Math.max(1, end * smooth), sides, (u, v) => {
    const t = u * end, c = at(t), d = norm(sub(at(Math.min(end, t + 0.01)), at(Math.max(0, t - 0.01))));
    const up: V3 = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], s = norm(cross(d, up)), w = cross(s, d), a = v * Math.PI * 2;
    return [0, 1, 2].map((k) => c[k] + r * (Math.cos(a) * s[k] + Math.sin(a) * w[k])) as V3;
  });
}

/** Peça torneada em volta do eixo da largura (roda, disco). Perfil em [raio, afastamento]. */
export function lathe(out: Geo, c: V3, profile: [number, number][], seg = 48) {
  const end = profile.length - 1;
  return surface(out, end * 2, seg, (u, v) => {
    const t = u * end, k = Math.min(end - 1, Math.floor(t)), f = t - k, a = v * Math.PI * 2;
    const r = mix(profile[k][0], profile[k + 1][0], f), z = mix(profile[k][1], profile[k + 1][1], f);
    return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a), c[2] + z];
  });
}

/** Mola em volta do eixo vertical. */
export function spring(out: Geo, c: V3, r: number, h: number, turns = 5) {
  const pts: V3[] = Array.from({ length: turns * 8 + 1 }, (_, i) => { const a = (i / 8) * Math.PI * 2; return [c[0] + r * Math.cos(a), c[1] + (h * i) / (turns * 8), c[2] + r * Math.sin(a)]; });
  return tube(out, pts, 0.014, 6, 1);
}
