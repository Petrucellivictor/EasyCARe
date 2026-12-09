/** Marca: mostrador marinho com arco e ponteiro dourados. */
export function LogoMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <rect width="40" height="40" rx="12" fill="#0e1a2b" />
      <path d="M9 27a11 11 0 1 1 22 0" fill="none" stroke="#2c3b55" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M9 27a11 11 0 0 1 17.4-8.9" fill="none" stroke="#f2b43a" strokeWidth="3.2" strokeLinecap="round" />
      <path d="m20 27 6.5-8" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="20" cy="27" r="2.6" fill="#fff" />
    </svg>
  );
}

export function Logo({ className = "", light = false }: { className?: string; light?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark />
      <span className={`text-[19px] font-extrabold tracking-[-0.02em] ${light ? "text-white" : "text-ink"}`}>
        Easy<span className={light ? "text-[#f2b43a]" : "text-accent-600"}>CARe</span>
      </span>
    </span>
  );
}
