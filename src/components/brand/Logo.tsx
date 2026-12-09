/** Marca: mostrador de painel com ponteiro laranja. */
export function LogoMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 30 30" className={className} aria-hidden="true">
      <rect width="30" height="30" rx="8" fill="#0a0d14" />
      <circle cx="15" cy="16" r="9.5" fill="none" stroke="#2a3348" strokeWidth="3" strokeDasharray="44.8 15" transform="rotate(135 15 16)" strokeLinecap="round" />
      <circle cx="15" cy="16" r="9.5" fill="none" stroke="#5b86ff" strokeWidth="3" strokeDasharray="27 33" transform="rotate(135 15 16)" strokeLinecap="round" />
      <path d="M15 16 L20.5 11" stroke="#ff7a2f" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="15" cy="16" r="2.2" fill="#fff" />
    </svg>
  );
}

export function Logo({ className = "", light = false }: { className?: string; light?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark />
      <span className={`text-[19px] font-bold tracking-[-0.02em] ${light ? "text-white" : "text-ink"}`}>
        Easy<span className="text-[#ff7a2f]">CARe</span>
      </span>
    </span>
  );
}
