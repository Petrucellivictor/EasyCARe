"use client";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * Faixa de abas que rola para o lado. Traz a aba ativa para a vista e esmaece a borda
 * onde ainda há abas escondidas, para ficar claro que a faixa continua.
 */
export function ScrollNav({ label, activeKey, className = "", children }: { label: string; activeKey?: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fade = () => {
      const left = el.scrollLeft > 4, right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      el.style.maskImage = left || right ? `linear-gradient(to right, ${left ? "transparent, #000 40px" : "#000"}, ${right ? "#000 calc(100% - 40px), transparent" : "#000"})` : "";
    };
    // Só a faixa rola; scrollIntoView moveria também a página.
    const on = el.querySelector<HTMLElement>("[aria-current]:not([aria-current=false])");
    if (on) el.scrollLeft += on.getBoundingClientRect().left - el.getBoundingClientRect().left - (el.clientWidth - on.offsetWidth) / 2;
    fade();
    el.addEventListener("scroll", fade, { passive: true });
    const ro = new ResizeObserver(fade);
    ro.observe(el);
    return () => { el.removeEventListener("scroll", fade); ro.disconnect(); };
  }, [activeKey]);
  return <nav ref={ref} aria-label={label} className={`no-print relative overflow-x-auto [scrollbar-width:none] ${className}`}>{children}</nav>;
}
