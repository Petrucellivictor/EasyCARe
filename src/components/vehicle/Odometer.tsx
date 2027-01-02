"use client";
import { useEffect, useState } from "react";

/** Odômetro com dígitos que giram até o valor (respeita "reduzir movimento" via CSS global). */
export function Odometer({ km, unit = "km", digits = unit === "h" ? 5 : 6, className = "" }: { km: number | null; unit?: "km" | "h"; digits?: number; className?: string }) {
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => { const t = requestAnimationFrame(() => setShown(km)); return () => cancelAnimationFrame(t); }, [km]);
  const value = Math.max(0, Math.round(km ?? 0));
  const str = String(Math.round(shown ?? 0)).padStart(Math.max(digits, String(value).length), "0");
  return (
    <span role="img" aria-label={km == null ? (unit === "h" ? "Horas de motor não informadas" : "Quilometragem não informada") : `${value.toLocaleString("pt-BR")} ${unit === "h" ? "horas de motor" : "km"}`} className={`num inline-flex items-end gap-[2px] font-semibold leading-none ${className}`}>
      {str.split("").map((d, i) => (
        <span key={i} aria-hidden className="block h-[1.3em] w-[0.82em] overflow-hidden rounded-[4px] bg-[linear-gradient(#050c16,#1a3353_50%,#050c16)] text-center text-[#eef6fd]">
          <span className="block pt-[0.15em] transition-transform duration-500 ease-out-soft" style={{ transform: `translateY(-${Number(d) * 1.3}em)`, transitionDelay: `${i * 25}ms` }}>
            {"0123456789".split("").map((n) => <span key={n} className="block h-[1.3em]">{n}</span>)}
          </span>
        </span>
      ))}
      <span aria-hidden className="ml-1.5 text-[0.62em] font-medium opacity-75">{unit}</span>
    </span>
  );
}
