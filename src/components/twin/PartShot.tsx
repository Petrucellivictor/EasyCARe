"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { MaintenanceStatus } from "@/lib/maintenance/engine";
import { partColors, partOf, useLight } from "./look";

/** A peça do sistema em 3D, na cor da situação. `fallback` aparece sem WebGL ou quando o sistema não tem peça própria. */
export function PartShot({ system, status, fallback, className = "" }: { system: string; status: MaintenanceStatus; fallback: ReactNode; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null), light = useLight(), part = partOf(system);
  const [state, setState] = useState<"wait" | "ok" | "off">("wait");
  useEffect(() => {
    const el = ref.current;
    if (!el || !part) return;
    let gone = false, cancel = () => {};
    const seen = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      seen.disconnect();
      void import("./shot").then(({ shoot }) => { if (!gone) cancel = shoot({ target: el, type: "car", electric: false, part, colors: partColors([{ system, status }], light), light, yaw: 0, done: (ok) => { if (!gone) setState(ok ? "ok" : "off"); } }); }, () => setState("off"));
    }, { rootMargin: "200px" });
    seen.observe(el);
    return () => { gone = true; seen.disconnect(); cancel(); };
  }, [system, status, part, light]);
  if (!part || state === "off") return fallback;
  return <canvas ref={ref} aria-hidden className={`block shrink-0 transition-opacity duration-500 ${state === "ok" ? "opacity-100" : "opacity-0"} ${className}`} />;
}
