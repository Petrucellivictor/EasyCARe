import type { VehicleType } from "@/lib/types";

/** Perfis laterais desenhados para cada tipo de veículo (viewBox 240×100, chão em y=90). */
const SHAPES: Record<VehicleType, { body: string; glass: string; wheels: number[]; r: number }> = {
  car: { body: "M8 72 L12 54 Q16 47 30 45 L70 41 L100 23 Q108 18 120 18 L160 18 Q172 18 182 26 L206 43 Q228 47 232 57 L232 72 Z", glass: "M106 27 L94 41 L146 41 L146 27 Z M152 27 L152 41 L198 41 L180 28 Z", wheels: [62, 186], r: 17 },
  pickup: { body: "M6 72 L8 50 Q10 44 22 44 L118 44 L118 22 Q118 16 126 16 L170 16 Q180 16 188 26 L204 42 Q228 45 232 56 L232 72 Z", glass: "M128 24 L128 40 L166 40 L166 24 Z M172 24 L172 40 L198 40 L184 25 Z", wheels: [58, 186], r: 18 },
  van: { body: "M8 72 L8 22 Q8 12 20 12 L170 12 Q184 12 194 24 L216 46 Q232 50 232 60 L232 72 Z", glass: "M20 22 L20 40 L62 40 L62 22 Z M70 22 L70 40 L120 40 L120 22 Z M128 22 L128 40 L172 40 L172 22 Z M178 22 L178 40 L206 40 L188 23 Z", wheels: [54, 190], r: 17 },
  truck: { body: "M6 72 L6 10 L150 10 L150 72 Z M156 72 L156 26 Q156 18 166 18 L200 18 Q212 18 218 30 L232 48 L232 72 Z", glass: "M166 26 L166 44 L206 44 L198 28 Z", wheels: [40, 112, 200], r: 16 },
  bus: { body: "M6 74 L6 14 Q6 6 16 6 L216 6 Q232 6 234 22 L234 74 Z", glass: "M16 16 L16 38 L48 38 L48 16 Z M54 16 L54 38 L86 38 L86 16 Z M92 16 L92 38 L124 38 L124 16 Z M130 16 L130 38 L162 38 L162 16 Z M168 16 L168 38 L200 38 L200 16 Z M206 16 L206 50 L226 50 L226 16 Z", wheels: [46, 192], r: 16 },
  motorcycle: { body: "M96 52 L140 52 L134 70 L104 70 Z M92 40 Q112 26 140 32 L146 46 L96 46 Z M142 38 L190 40 Q197 41 192 47 L142 47 Z M134 61 L190 69 L188 75 L132 67 Z M82 25 L89 24 L56 73 L49 70 Z M70 22 L92 17 L95 24 L74 29 Z M96 47 L146 47 L140 53 L98 53 Z", glass: "M73 13 L86 8 L91 17 L78 20 Z", wheels: [52, 188], r: 22 },
  other: { body: "M8 72 L12 54 Q16 47 30 45 L70 41 L100 23 Q108 18 120 18 L160 18 Q172 18 182 26 L206 43 Q228 47 232 57 L232 72 Z", glass: "M106 27 L94 41 L146 41 L146 27 Z M152 27 L152 41 L198 41 L180 28 Z", wheels: [62, 186], r: 17 },
};

export function Silhouette({ type, tone = "auto", className = "" }: { type: VehicleType; tone?: "auto" | "night"; className?: string }) {
  const s = SHAPES[type];
  const night = tone === "night";
  const wy = type === "motorcycle" ? 72 : 76;
  return (
    <svg viewBox="0 0 240 100" className={className} aria-hidden="true">
      <ellipse cx="120" cy="94" rx="112" ry="4" fill={night ? "#000" : "var(--color-slate-200)"} opacity={night ? 0.35 : 1} />
      <path d={s.body} fill={night ? "#151b29" : "var(--color-slate-100)"} stroke={night ? "#2c3650" : "var(--color-slate-400)"} strokeWidth="2.5" strokeLinejoin="round" />
      <path d={s.glass} fill={night ? "#1c2a57" : "var(--color-brand-100)"} stroke={night ? "#5b86ff" : "var(--color-brand-500)"} strokeWidth="1.6" />
      {s.wheels.map((x) => (
        <g key={x}>
          <circle cx={x} cy={wy} r={s.r} fill={night ? "#07090e" : "var(--color-surface)"} stroke={night ? "#3a4560" : "var(--color-ink)"} strokeWidth="5" />
          <circle cx={x} cy={wy} r={s.r * 0.32} fill={night ? "#3a4560" : "var(--color-slate-400)"} />
        </g>
      ))}
    </svg>
  );
}
