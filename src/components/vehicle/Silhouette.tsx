import type { VehicleType } from "@/lib/types";

/** Perfis laterais desenhados para cada tipo de veículo (viewBox 240×100, chão em y=90). */
const SHAPES: Record<VehicleType, { body: string; glass: string; wheels: number[]; r: number }> = {
  car: { body: "M8 72 L12 54 Q16 47 30 45 L70 41 L100 23 Q108 18 120 18 L160 18 Q172 18 182 26 L206 43 Q228 47 232 57 L232 72 Z", glass: "M106 27 L94 41 L146 41 L146 27 Z M152 27 L152 41 L198 41 L180 28 Z", wheels: [62, 186], r: 17 },
  pickup: { body: "M6 72 L8 50 Q10 44 22 44 L118 44 L118 22 Q118 16 126 16 L170 16 Q180 16 188 26 L204 42 Q228 45 232 56 L232 72 Z", glass: "M128 24 L128 40 L166 40 L166 24 Z M172 24 L172 40 L198 40 L184 25 Z", wheels: [58, 186], r: 18 },
  van: { body: "M8 72 L8 22 Q8 12 20 12 L170 12 Q184 12 194 24 L216 46 Q232 50 232 60 L232 72 Z", glass: "M20 22 L20 40 L62 40 L62 22 Z M70 22 L70 40 L120 40 L120 22 Z M128 22 L128 40 L172 40 L172 22 Z M178 22 L178 40 L206 40 L188 23 Z", wheels: [54, 190], r: 17 },
  truck: { body: "M6 72 L6 10 L150 10 L150 72 Z M156 72 L156 26 Q156 18 166 18 L200 18 Q212 18 218 30 L232 48 L232 72 Z", glass: "M166 26 L166 44 L206 44 L198 28 Z", wheels: [40, 112, 200], r: 16 },
  bus: { body: "M6 74 L6 14 Q6 6 16 6 L216 6 Q232 6 234 22 L234 74 Z", glass: "M16 16 L16 38 L48 38 L48 16 Z M54 16 L54 38 L86 38 L86 16 Z M92 16 L92 38 L124 38 L124 16 Z M130 16 L130 38 L162 38 L162 16 Z M168 16 L168 38 L200 38 L200 16 Z M206 16 L206 50 L226 50 L226 16 Z", wheels: [46, 192], r: 16 },
  motorcycle: { body: "M96 52 L140 52 L134 70 L104 70 Z M92 40 Q112 26 140 32 L146 46 L96 46 Z M142 38 L190 40 Q197 41 192 47 L142 47 Z M134 61 L190 69 L188 75 L132 67 Z M82 25 L89 24 L56 73 L49 70 Z M70 22 L92 17 L95 24 L74 29 Z M96 47 L146 47 L140 53 L98 53 Z", glass: "M73 13 L86 8 L91 17 L78 20 Z", wheels: [52, 188], r: 22 },
  jetski: { body: "M10 68 Q24 82 60 84 L196 84 Q224 82 234 62 L196 58 L170 44 L150 30 L140 32 L148 50 L92 50 L84 44 L40 46 L28 58 L12 60 Z", glass: "M150 30 L158 22 L170 36 L172 44 L160 42 Z M44 47 L84 45 L92 51 L40 54 Z", wheels: [], r: 0 },
  boat: { body: "M6 54 L14 78 Q20 86 36 86 L176 86 Q212 82 236 46 L140 48 L96 48 L92 54 Z", glass: "M118 48 L142 24 L152 24 L160 47 Z M40 54 L40 44 L64 44 L68 54 Z", wheels: [], r: 0 },
  other: { body: "M8 72 L12 54 Q16 47 30 45 L70 41 L100 23 Q108 18 120 18 L160 18 Q172 18 182 26 L206 43 Q228 47 232 57 L232 72 Z", glass: "M106 27 L94 41 L146 41 L146 27 Z M152 27 L152 41 L198 41 L180 28 Z", wheels: [62, 186], r: 17 },
};

/**
 * Ilustração do veículo em "estúdio": carroceria prata, vidros marinho, rodas escuras
 * e farol dourado. Fica bem sobre fundo claro e escuro; `tone` só ajusta a sombra.
 */
/** Ilustrações em 3/4 enviadas pelo Victor (public/vehicles). Tipos sem arte própria usam o perfil vetorial. */
const ART: Partial<Record<VehicleType, string>> = {
  car: "/vehicles/car.webp",
  motorcycle: "/vehicles/motorcycle.webp",
  truck: "/vehicles/truck.webp",
  bus: "/vehicles/bus.webp",
};

export function Silhouette({ type, tone = "auto", className = "" }: { type: VehicleType; tone?: "auto" | "night"; className?: string }) {
  const art = ART[type];
  if (art) {
    // Mesma proporção do desenho vetorial (240×100) para não mudar o layout; a arte fica contida.
    // eslint-disable-next-line @next/next/no-img-element -- arte estática local, já otimizada em WebP
    return <img src={art} alt="" aria-hidden="true" draggable={false} loading="lazy" decoding="async" className={`select-none ${className}`} style={{ aspectRatio: "240 / 100", objectFit: "contain", objectPosition: "bottom" }} />;
  }
  const s = SHAPES[type];
  const wy = type === "motorcycle" ? 72 : 76;
  const moto = type === "motorcycle";
  return (
    <svg viewBox="0 0 240 100" className={className} aria-hidden="true">
      <ellipse cx="120" cy="94" rx="112" ry="4.5" fill="#0b1220" opacity={tone === "night" ? 0.45 : 0.16} />
      <path d={s.body} fill={moto ? "#2c3b55" : "#e6eaf0"} stroke={moto ? "#2ec4b6" : "#c3cbd6"} strokeWidth="1.5" strokeLinejoin="round" />
      <path d={s.glass} fill="#1b2638" />
      {s.wheels.map((x) => (
        <g key={x}>
          <circle cx={x} cy={wy} r={s.r} fill="#141b26" />
          <circle cx={x} cy={wy} r={s.r * 0.58} fill="#aeb6c2" />
          <circle cx={x} cy={wy} r={s.r * 0.2} fill="#5b6472" />
        </g>
      ))}
    </svg>
  );
}
