"use client";
import { useEffect, useRef, useState } from "react";
import type { MaintenanceStatus } from "@/lib/maintenance/engine";
import type { VehicleType } from "@/lib/types";
import { Silhouette } from "@/components/vehicle/Silhouette";
import { partColors, useLight } from "./look";

/** Retrato parado do veículo em raio-X, com as peças na cor da situação. Enfeite: a situação está escrita ao lado. */
export function TwinShot({ type, electric = false, items = [], yaw = 0.62, solid = false, tone, className = "" }: {
  type: VehicleType; electric?: boolean; items?: { system: string; status: MaintenanceStatus }[]; yaw?: number; solid?: boolean; tone?: "night"; className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"wait" | "ok" | "off">("wait");
  const light = useLight() && tone !== "night";
  const key = JSON.stringify(items.map((i) => [i.system, i.status]));
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let cancel = () => {}, gone = false;
    const colors = partColors((JSON.parse(key) as [string, MaintenanceStatus][]).map(([system, status]) => ({ system, status })), light);
    // Só desenha o que está perto da tela: a garagem de uma frota pode ter centenas.
    const seen = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      seen.disconnect();
      void import("./shot").then(({ shoot }) => { if (!gone) cancel = shoot({ target: el, type, electric, colors, light, yaw, solid, done: (ok) => { if (!gone) setState(ok ? "ok" : "off"); } }); }, () => setState("off"));
    }, { rootMargin: "200px" });
    seen.observe(el);
    return () => { gone = true; seen.disconnect(); cancel(); };
  }, [type, electric, light, yaw, solid, key]);
  if (state === "off") return <Silhouette type={type} tone={tone} className={className} />;
  return <canvas ref={ref} aria-hidden className={`block transition-opacity duration-500 ${state === "ok" ? "opacity-100" : "opacity-0"} ${className}`} />;
}
