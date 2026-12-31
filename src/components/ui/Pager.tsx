import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatNumber } from "@/lib/format";
import { buttonClass } from "./primitives";

/** Rodapé de lista paginada: diz o trecho mostrado e o total. Some quando tudo cabe em uma página. */
export function Pager({ page, pages, size, total, href }: { page: number; pages: number; size: number; total: number; href: (page: number) => string }) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Páginas" className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
      <span>Mostrando <span className="num">{formatNumber((page - 1) * size + 1)} a {formatNumber(Math.min(page * size, total))}</span> de <span className="num">{formatNumber(total)}</span></span>
      <span className="flex flex-wrap items-center gap-2">
        {page > 1 && <Link href={href(page - 1)} className={buttonClass("secondary")}><ChevronLeft className="size-4" aria-hidden /> Anterior</Link>}
        <span className="num" aria-label={`Página ${page} de ${pages}`}>{page}/{pages}</span>
        {page < pages && <Link href={href(page + 1)} className={buttonClass("secondary")}>Próxima <ChevronRight className="size-4" aria-hidden /></Link>}
      </span>
    </nav>
  );
}

/** Endereço da mesma lista em outra página, mantendo os filtros. */
export function pageHref(path: string, params: Record<string, string | undefined>, page: number): string {
  const qs = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => Boolean(e[1])));
  if (page > 1) qs.set("p", String(page));
  return qs.size ? `${path}?${qs}` : path;
}
