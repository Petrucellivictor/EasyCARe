import type { CSSProperties } from "react";
import type { MaintenanceStatus } from "@/lib/maintenance/engine";

/** Cores de placa de estrada: verde, azul, amarela, laranja e vermelha. Nas claras a letra é marinho, como na sinalização. */
const SIGN: Partial<Record<MaintenanceStatus, { bg: string; ink: string }>> = {
  ok: { bg: "#0b6b45", ink: "#ffffff" }, scheduled: { bg: "#1b5fae", ink: "#ffffff" }, soon: { bg: "#f6c52e", ink: "#0e1a2b" },
  urgent: { bg: "#ff8a3c", ink: "#0e1a2b" }, overdue: { bg: "#b81d2c", ink: "#ffffff" },
};
export const SIGN_CLASS = "sign block w-full px-3 py-2.5 font-display leading-tight";
export function signStyle(status: MaintenanceStatus): CSSProperties {
  const c = SIGN[status] ?? { bg: "#47566b", ink: "#ffffff" };
  return { "--sign": c.bg, color: c.ink } as CSSProperties;
}
export function SignText({ name, due }: { name: string; due: string }) {
  return <><span className="line-clamp-2 text-[15px] font-semibold sm:text-base">{name}</span>{" "}<span className="mt-0.5 block text-[22px] font-bold sm:text-[26px]">{due}</span></>;
}
export const SignPost = () => <span aria-hidden className="h-12 w-1.5 bg-gradient-to-r from-[#8d9aae] to-[#5d6a7e] sm:h-16" />;

/** Morro, acostamento, pista e faixa. Ocupa o fundo do bloco pai, que precisa ser `relative`. `low`: pista mais estreita. */
export function RoadBackdrop({ low = false }: { low?: boolean }) {
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden">
      <svg viewBox="0 0 1200 200" preserveAspectRatio="none" className={`absolute inset-x-0 w-full ${low ? "bottom-[58px] h-20 sm:bottom-[70px] sm:h-28" : "bottom-[74px] h-24 sm:bottom-[92px] sm:h-36"}`}>
        <path d="M0 120 C160 40 300 70 420 110 S700 30 860 80 S1080 60 1200 100 V200 H0Z" fill="#163a66" />
        <path d="M0 160 C200 110 360 150 560 140 S900 120 1200 155 V200 H0Z" fill="#10294a" />
      </svg>
      <div className={`absolute inset-x-0 bottom-0 border-t-4 border-[#dfe7f1] bg-[#1c2431] ${low ? "h-[60px] sm:h-[72px]" : "h-[76px] sm:h-24"}`}>
        <div className={`absolute inset-x-0 h-1.5 animate-[lane-run_.9s_var(--ease-out-soft)_both] road-lane ${low ? "bottom-3.5" : "bottom-4 sm:bottom-5"}`} />
      </div>
    </div>
  );
}
