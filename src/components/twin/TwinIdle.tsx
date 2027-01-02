"use client";
import { useEffect, useRef, useState } from "react";
import { prefersLessMotion } from "@/lib/reading-prefs";
import type { VehicleType } from "@/lib/types";
import { partColors } from "./look";

/** O veículo girando devagar, só como ambiente. Cores de exemplo, sem dado nenhum: por isso fica fora da leitura de tela. */
export function TwinIdle({ type = "car", className = "" }: { type?: VehicleType; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || !el.clientWidth) return; // escondido no celular
    let gone = false, stop = () => {};
    void import("./stage").then(({ TwinStage, NIGHT }) => {
      if (gone) return;
      const s = new TwinStage(el, { type, electric: false, look: NIGHT, still: prefersLessMotion(), sway: true, inset: 40, onPins: () => {}, onLost: () => setOn(false) });
      s.paint(partColors([{ system: "engine", status: "soon" }, { system: "brakes", status: "ok" }, { system: "cooling", status: "ok" }, { system: "transmission", status: "scheduled" }], false));
      stop = () => s.dispose(); setOn(true);
    }).catch(() => {});
    return () => { gone = true; stop(); };
  }, [type]);
  return <canvas ref={ref} aria-hidden className={`touch-pan-y transition-opacity duration-1000 ${on ? "opacity-100" : "opacity-0"} ${className}`} />;
}
