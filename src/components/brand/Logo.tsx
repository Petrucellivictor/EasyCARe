export function LogoMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="ec-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3b6cf5" />
          <stop offset="1" stopColor="#1d4ed8" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill="url(#ec-g)" />
      {/* velocímetro + check: cuidado inteligente */}
      <path d="M9 25a11 11 0 1 1 22 0" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="3" strokeLinecap="round" />
      <path d="M9 25a11 11 0 0 1 15.5-10" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <path d="M15.5 24.5l3.2 3.2 7-7.5" fill="none" stroke="#f97316" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ className = "", light = false }: { className?: string; light?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark />
      <span className={`text-lg font-semibold tracking-tight ${light ? "text-white" : "text-ink"}`}>
        Easy<span className="text-brand-500">CAR</span><span className={light ? "text-white/80" : "text-slate-500"}>e</span>
      </span>
    </span>
  );
}
