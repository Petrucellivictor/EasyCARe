import { clamp, mix, norm, cross, sub, type Geo, type V3 } from "./geometry";
import { PARTS, kitFor, modelFor, type Model, type Part, type TwinType } from "./models";

export type RGB = [number, number, number];
/** Cor de cada sistema. `null`: sem histórico, desenhado apagado. */
export type PartColors = Partial<Record<Part, RGB | null>>;
export interface Look { line: RGB; rim: RGB; paint: RGB; ground: RGB; head: RGB; light: boolean }
export interface Pin { part: Part; x: number; y: number; front: boolean }

const VS = `#version 300 es
in vec3 p; in vec3 n;
uniform mat4 vp; uniform vec4 wheels[4]; uniform int wheelCount; uniform float roll;
out vec3 w; out vec3 nn;
void main(){
  w=p; nn=n;
  if(roll!=0.){ // As rodas giram cada uma em volta do próprio eixo.
    vec4 c=wheels[0]; for(int i=1;i<wheelCount;i++) if(distance(p.xy,wheels[i].xy)<distance(p.xy,c.xy)) c=wheels[i];
    float a=-roll/c.w; mat2 m=mat2(cos(a),sin(a),-sin(a),cos(a));
    w.xy=c.xy+m*(p.xy-c.xy); nn.xy=m*n.xy;
  }
  gl_Position=vp*vec4(w,1.);
}`;
const FS = `#version 300 es
precision highp float; precision highp int;
in vec3 w; in vec3 nn;
uniform vec3 eye, color, rim; uniform float alpha, glow, lines, scan, arch, flat_, rubber;
uniform vec4 wheels[4]; uniform int wheelCount; uniform vec3 size;
out vec4 o;
float line(float v,float s){ float d=fwidth(v)/s; float k=abs(fract(v/s-.5)-.5)/max(d,1e-4); return (1.-clamp(k-.2,0.,1.))*smoothstep(.55,.18,d); }
void main(){
  for(int i=0;i<wheelCount;i++){ if(arch>0. && distance(w.xy,wheels[i].xy)<arch && abs(w.z)>size.z*.24) discard; }
  vec3 v=normalize(eye-w), n=normalize(nn); if(dot(n,v)<0.) n=-n;
  float f=1.-clamp(dot(n,v),0.,1.);
  float key=clamp(dot(n,normalize(vec3(.5,.9,.45))),0.,1.);
  float sky=clamp(n.y*.5+.5,0.,1.);
  if(flat_>.5){
    float h=pow(clamp(dot(n,normalize(v+normalize(vec3(.5,.9,.45)))),0.,1.),38.);
    vec3 base=mix(color,vec3(.09,.12,.16),rubber*smoothstep(.35,.8,abs(nn.z)));
    vec3 c=base*(.34+.5*key+.3*sky)+vec3(1.)*h*.35+rim*pow(f,3.)*.45+base*glow;
    o=vec4(c*alpha,alpha); return;
  }
  float e=pow(f,2.4);
  float l=line(w.x,size.x/26.)*lines*.5;
  float s=exp(-pow((w.x-scan)/(size.x*.028),2.));
  float edge=smoothstep(.72,.97,f);
  float a=clamp(alpha*(.16+.5*sky*.4)+e*.5+edge*.45+l*.3+s*.55,0.,1.);
  vec3 c=mix(color*(.5+.6*key+.3*sky),rim,clamp(e*.9+l*.55+s,0.,1.));
  o=vec4(c*a,a);
}`;
const FLOOR_VS = `#version 300 es
in vec2 p; uniform mat4 vp; uniform float R, y0; out vec2 q; void main(){ q=p*R; gl_Position=vp*vec4(q.x,y0,q.y,1.); }`;
const FLOOR_FS = `#version 300 es
precision highp float; precision highp int; in vec2 q; uniform float R, travel; uniform vec3 color; uniform vec3 size; uniform float lightTheme, water, time; out vec4 o;
float line(float v,float s){ float d=fwidth(v)/s; return (1.-clamp(abs(fract(v/s-.5)-.5)/max(d,1e-4)-.2,0.,1.))*smoothstep(.6,.1,d); }
void main(){
  float r=length(q)/R, fade=smoothstep(1.,.25,r);
  float lanes=0.; 
  for(int i=-1;i<=1;i+=2){ float z=q.y-float(i)*size.z*.86; lanes+=(1.-smoothstep(.0,.035,abs(z)-.03))*step(.45,fract((q.x+travel)/1.9)); }
  float g=line(q.x+travel,size.x/6.)*.16+line(q.y,size.x/6.)*.16;
  vec2 k=abs(q)/(size.xz*.5); float sh=exp(-pow(max(max(k.x,k.y)-.72,0.)*3.,2.))*.5;
  float a=(g+lanes*.75)*fade;
  if(water>.5){
    float d=length(q/size.xz*vec2(1.5,1.)), t=time*.35;
    float wave=sin(q.x*1.9+sin(q.y*2.3+t)*.9+t*1.7)+sin(q.y*3.1-t+sin(q.x*1.3)*1.2);
    a=(smoothstep(1.55,1.7,wave)*.14+line(d-t*.16,.34)*.22*smoothstep(2.2,.6,d))*fade; sh*=.5;
  } o=vec4(color*a,a)+vec4(0.,0.,0.,sh*(lightTheme>.5?.28:.8)*(1.-a));
}`;

type Mat = Float32Array;
const mul = (a: Mat, b: Mat): Mat => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
function perspective(fov: number, aspect: number, near: number, far: number): Mat {
  const f = 1 / Math.tan(fov / 2);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
}
function look(eye: V3, at: V3): Mat {
  const z = norm(sub(eye, at)), x = norm(cross([0, 1, 0], z)), y = cross(z, x), d = (a: V3) => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, d(x), d(y), d(z), 1]);
}

interface Mesh { vao: WebGLVertexArrayObject; buffers: WebGLBuffer[]; count: number }

export class TwinRenderer {
  private gl: WebGL2RenderingContext;
  private main: WebGLProgram; private floor: WebGLProgram; private quad: Mesh;
  private uniforms = new Map<string, WebGLUniformLocation | null>();
  private meshes = new Map<string, Mesh>();
  private vp: Mat = new Float32Array(16); private eye: V3 = [0, 0, 0];
  model: Model;
  /** Câmera atual e destino. A aproximação entre elas acontece em `step`. */
  cam = { yaw: 0.62, pitch: 0.2, dist: 1, at: [0, 0, 0] as V3, shift: [0, 0, 0] as V3 };
  goal = { yaw: 0.62, pitch: 0.2, dist: 1, at: [0, 0, 0] as V3, shift: [0, 0, 0] as V3 };
  /** 0: carroceria fechada. 1: raio-X. */
  xray = 1; scan = 99; travel = 0; time = 0;
  /** Tamanho fixo, para desenhar uma foto fora da tela. */
  fixed: [number, number] | null = null; floorOn = true;
  /** Faixa de baixo ocupada por outros controles, em pixels: o veículo fica centrado no que sobra. */
  inset = 0;
  colors: PartColors = {}; focus: Part | null = null;
  private shown = new Map<Part, RGB>(); private glow = new Map<Part, number>();
  constructor(readonly canvas: HTMLCanvasElement, type: TwinType, electric: boolean, public theme: Look, fixed: [number, number] | null = null) {
    this.fixed = fixed;
    const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: "low-power" });
    if (!gl) throw new Error("WebGL2 indisponível");
    this.gl = gl;
    this.main = this.program(VS, FS); this.floor = this.program(FLOOR_VS, FLOOR_FS);
    this.quad = this.mesh({ p: [-1, -1, 1, -1, 1, 1, -1, 1], n: [], i: [0, 1, 2, 0, 2, 3] }, this.floor, 2);
    this.model = this.load(type, electric);
    this.frame(null); Object.assign(this.cam, structuredClone(this.goal));
  }
  private program(vs: string, fs: string) {
    const { gl } = this, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type);
      if (!s) throw new Error("Falha ao criar o shader");
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "Falha no shader");
    return p;
  }
  private mesh(g: Geo, program: WebGLProgram, dims = 3): Mesh {
    const { gl } = this, vao = gl.createVertexArray(), buffers: WebGLBuffer[] = [];
    gl.bindVertexArray(vao);
    const put = (target: number, data: Float32Array | Uint32Array) => { const b = gl.createBuffer(); buffers.push(b); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); };
    for (const [name, data] of [["p", g.p], ["n", g.n]] as const) {
      const at = gl.getAttribLocation(program, name);
      if (at < 0 || !data.length) continue;
      put(gl.ARRAY_BUFFER, new Float32Array(data)); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, dims, gl.FLOAT, false, 0, 0);
    }
    put(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(g.i)); gl.bindVertexArray(null);
    return { vao, buffers, count: g.i.length };
  }
  private free(m: Mesh) { this.gl.deleteVertexArray(m.vao); m.buffers.forEach((b) => this.gl.deleteBuffer(b)); }
  load(type: TwinType, electric: boolean) {
    this.meshes.forEach((m) => this.free(m)); this.meshes.clear();
    const m = (this.model = modelFor(type, electric));
    for (const [k, g] of [["body", m.body], ["cabin", m.cabin], ["trace", m.trace], ["head", m.head], ["tail", m.tail], ["frame", m.frame], ["spin", m.spin], ...PARTS.map((p) => [p, m.parts[p]] as const)] as const) if (g.i.length) this.meshes.set(k, this.mesh(g, this.main));
    return m;
  }
  private get w() { return this.fixed?.[0] ?? this.canvas.clientWidth; }
  private get h() { return this.fixed?.[1] ?? this.canvas.clientHeight; }
  has(part: Part) { return this.meshes.has(part); }
  /** Uma peça sozinha, já enquadrada. */
  loadKit(part: Part) {
    const k = kitFor(part);
    this.meshes.forEach((m) => this.free(m)); this.meshes.clear();
    this.meshes.set(part, this.mesh(k.part, this.main));
    if (k.rest.i.length) this.meshes.set("frame", this.mesh(k.rest, this.main));
    this.model = { ...this.model, wheels: [], arch: 0, water: null };
    this.goal = { yaw: part === "tires" || part === "brakes" ? 0.5 : 0.75, pitch: 0.34, dist: k.radius * 4.3, at: k.center, shift: [0, 0, 0] };
  }
  /** Aponta a câmera para uma parte, ou para o veículo inteiro. */
  frame(part: Part | null) {
    const [L, H, W] = this.model.size, aspect = this.w / Math.max(1, this.h);
    this.focus = part;
    const free = 1 - this.inset / Math.max(1, this.h), yaw = aspect < 1 ? 0.95 : 0.62;
    const fit = Math.max((Math.cos(yaw) * L + Math.sin(yaw) * W) / ((aspect < 1 ? 0.48 : 0.41) * aspect), (H + 0.45 * W) / (0.4 * free));
    if (!part) { this.goal = { shift: this.goal.shift, yaw, pitch: 0.2, dist: fit, at: [0, H * 0.46, 0] }; return; }
    const a = this.model.anchors[part] ?? [0, H / 2, 0], out = a[2] < -0.05 ? -1 : 1, ahead = a[0] > 0 ? 1 : -1;
    this.goal = { shift: this.goal.shift, yaw: out * (ahead > 0 ? 0.85 : 2.2), pitch: 0.3, dist: Math.max(fit * 0.5, 1.5), at: [a[0] * 0.86, a[1] * 0.8 + H * 0.08, a[2] * 0.5] };
  }
  /** Avança as transições. Devolve se ainda há algo em movimento. */
  step(dt: number, instant = false) {
    const k = instant ? 1 : 1 - Math.exp(-dt * 4.2), c = this.cam, g = this.goal;
    let moving = 0;
    const near = (from: number, to: number, kk = k) => { moving = Math.max(moving, Math.abs(to - from)); return mix(from, to, kk); };
    c.yaw = near(c.yaw, g.yaw); c.pitch = near(c.pitch, g.pitch); c.dist = near(c.dist, g.dist);
    c.at = [0, 1, 2].map((i) => near(c.at[i], g.at[i])) as V3;
    c.shift = [0, 1, 2].map((i) => near(c.shift[i], g.shift[i])) as V3;
    for (const p of PARTS) {
      const to = this.colors[p] ?? this.theme.line, from = this.shown.get(p) ?? to;
      this.shown.set(p, to.map((v, i) => near(from[i], v)) as RGB);
      this.glow.set(p, near(this.glow.get(p) ?? 0, this.focus === p ? 0.4 : this.colors[p] ? 0.16 : 0));
    }
    return moving > 0.002;
  }
  private u(p: WebGLProgram, name: string) {
    const key = (p === this.main ? "m:" : "f:") + name;
    if (!this.uniforms.has(key)) this.uniforms.set(key, this.gl.getUniformLocation(p, name));
    return this.uniforms.get(key) ?? null;
  }
  draw(ratio: number) {
    const { gl, canvas, cam, model, theme } = this, w = Math.round(this.w * ratio), h = Math.round(this.h * ratio);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const cp = Math.cos(cam.pitch);
    this.eye = [cam.at[0] + cam.dist * cp * Math.sin(cam.yaw), cam.at[1] + cam.dist * Math.sin(cam.pitch), cam.at[2] + cam.dist * cp * Math.cos(cam.yaw)];
    this.vp = mul(perspective(0.5, w / h, cam.dist * 0.05, cam.dist * 8), look(this.eye, cam.at));
    for (let c = 0; c < 4; c++) { this.vp[c * 4] += cam.shift[0] * this.vp[c * 4 + 3]; this.vp[c * 4 + 1] += (cam.shift[1] + this.inset / this.h) * this.vp[c * 4 + 3]; }
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const f = this.floor;
    gl.useProgram(f); gl.depthMask(false);
    gl.uniformMatrix4fv(this.u(f, "vp"), false, this.vp); gl.uniform1f(this.u(f, "R"), model.size[0] * 1.5); gl.uniform1f(this.u(f, "travel"), this.travel % 1000);
    gl.uniform3fv(this.u(f, "color"), theme.ground); gl.uniform3fv(this.u(f, "size"), model.size); gl.uniform1f(this.u(f, "lightTheme"), theme.light ? 1 : 0);
    gl.uniform1f(this.u(f, "water"), model.water == null ? 0 : 1); gl.uniform1f(this.u(f, "time"), this.time); gl.uniform1f(this.u(f, "y0"), model.water ?? 0);
    gl.bindVertexArray(this.quad.vao); if (this.floorOn) gl.drawElements(gl.TRIANGLES, this.quad.count, gl.UNSIGNED_INT, 0);

    const p = this.main; gl.useProgram(p); gl.depthMask(true);
    gl.uniformMatrix4fv(this.u(p, "vp"), false, this.vp); gl.uniform3fv(this.u(p, "eye"), this.eye); gl.uniform3fv(this.u(p, "rim"), theme.rim); gl.uniform3fv(this.u(p, "size"), model.size);
    gl.uniform1f(this.u(p, "scan"), this.scan);
    const axles = model.wheels.filter((q) => q.c[2] >= 0).slice(0, 4);
    gl.uniform1i(this.u(p, "wheelCount"), axles.length);
    if (axles.length) gl.uniform4fv(this.u(p, "wheels"), axles.flatMap((q) => [...q.c, q.r]));
    const paint = (key: string, color: RGB, alpha: number, o: { glow?: number; solid?: boolean; lines?: number; arch?: number; rubber?: boolean; roll?: number }) => {
      const m = this.meshes.get(key); if (!m) return;
      gl.uniform3fv(this.u(p, "color"), color); gl.uniform1f(this.u(p, "alpha"), alpha); gl.uniform1f(this.u(p, "glow"), o.glow ?? 0);
      gl.uniform1f(this.u(p, "roll"), o.roll ?? 0); gl.uniform1f(this.u(p, "rubber"), o.rubber ? 1 : 0); gl.uniform1f(this.u(p, "flat_"), o.solid ? 1 : 0); gl.uniform1f(this.u(p, "lines"), o.lines ?? 0); gl.uniform1f(this.u(p, "arch"), o.arch ?? 0);
      gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
    };
    paint("frame", theme.line, 1, { solid: true }); paint("spin", theme.line, 1, { solid: true, roll: this.travel || 1e-4 });
    for (const part of PARTS) paint(part, this.shown.get(part) ?? theme.line, 1, { solid: true, glow: this.glow.get(part), rubber: part === "tires" });
    paint("head", theme.head, 1, { solid: true, glow: 0.7 }); paint("tail", [0.86, 0.2, 0.2], 1, { solid: true, glow: 0.45 });
    // Casca: primeiro só a profundidade, depois a cor. Assim ela não se soma por dentro.
    const shell = mix(3.4, 0.3, clamp(this.xray)) * (this.focus ? 0.55 : 1);
    for (const key of ["body", "cabin"]) {
      gl.colorMask(false, false, false, false); paint(key, theme.paint, 1, { arch: model.arch });
      gl.colorMask(true, true, true, true); gl.depthFunc(gl.LEQUAL); gl.depthMask(false);
      paint(key, key === "body" ? theme.paint : theme.rim, key === "body" ? shell : shell * 0.6, { lines: this.xray, arch: key === "body" ? model.arch : 0 });
      gl.depthFunc(gl.LESS); gl.depthMask(true);
    }
    paint("trace", theme.rim, this.focus ? 0.5 : 0.85, { solid: true });
    gl.bindVertexArray(null);
  }
  /** Posição das etiquetas, em pixels da tela. */
  pins(): Pin[] {
    const W = this.w, H = this.h, m = this.vp;
    return PARTS.filter((p) => this.has(p) && this.model.anchors[p]).map((part) => {
      const [x, y, z] = this.model.anchors[part] ?? [0, 0, 0], k = m[3] * x + m[7] * y + m[11] * z + m[15];
      return { part, x: (((m[0] * x + m[4] * y + m[8] * z + m[12]) / k) * 0.5 + 0.5) * W, y: (0.5 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / k) * 0.5) * H, front: k > 0 };
    });
  }
  dispose() { this.meshes.forEach((m) => this.free(m)); this.free(this.quad); this.gl.deleteProgram(this.main); this.gl.deleteProgram(this.floor); }
}
