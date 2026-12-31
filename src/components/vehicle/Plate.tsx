/** Placa no padrão Mercosul (faixa azul "BRASIL"). Placas antigas aparecem com hífen. */
export function Plate({ plate, size = "md", className = "" }: { plate: string | null | undefined; size?: "sm" | "md" | "lg"; className?: string }) {
  if (!plate) return <span className={`text-sm text-slate-500 ${className}`}>Sem placa</span>;
  const old = /^[A-Z]{3}[0-9]{4}$/.test(plate);
  const text = old ? `${plate.slice(0, 3)}-${plate.slice(3)}` : plate;
  const dims = { sm: "w-[84px] text-[13px] leading-[18px]", md: "w-[98px] text-[15px] leading-[21px]", lg: "w-[124px] text-[19px] leading-[27px]" }[size];
  return (
    <span className={`inline-flex shrink-0 flex-col overflow-hidden rounded-[5px] border-[1.5px] border-[#1b1f27] bg-white align-middle ${dims} ${className}`} role="img" aria-label={`Placa ${text}`}>
      <span aria-hidden className="bg-[#1e40af] text-center text-[7px] leading-[9px] font-bold tracking-[0.14em] text-white">BRASIL</span>
      <span aria-hidden className="num text-center font-semibold tracking-[0.06em] text-[#0b0d12]">{text}</span>
    </span>
  );
}
