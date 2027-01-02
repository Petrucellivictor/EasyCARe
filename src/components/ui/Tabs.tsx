import Link from "next/link";
import { ScrollNav } from "./ScrollNav";

export interface TabItem { key: string; href: string; label: string; count?: number | null }

/** Abas que trocam de endereço; a marca da atual desliza de uma para a outra. Uma linha só: no celular a faixa rola para o lado. */
export function Tabs({ label, items, active, className = "" }: { label: string; items: TabItem[]; active: string; className?: string }) {
  const mark = `aba-${label.normalize("NFD").replace(/[^a-zA-Z]/g, "").toLowerCase()}`;
  return (
    <ScrollNav label={label} activeKey={active} className={`-mx-4 mb-6 px-4 sm:mx-0 sm:px-0 ${className}`}>
      <ul className="flex min-w-max gap-1">
        {items.map((t) => {
          const on = t.key === active;
          return (
            <li key={t.key}>
              <Link href={t.href} aria-current={on ? "page" : undefined}
                className={`relative inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl px-3.5 text-[15px] whitespace-nowrap transition-colors focus-visible:-outline-offset-2 ${on ? "font-semibold text-ink" : "font-medium text-slate-600 hover:text-ink"}`}>
                {on && <span aria-hidden className="absolute inset-0 rounded-xl bg-slate-200" style={{ viewTransitionName: mark }} />}
                <span className="relative">{t.label}</span>{t.count != null && t.count > 0 && <span className={`num relative rounded-md px-1.5 text-[13px] font-semibold ${on ? "bg-brand-600 text-white" : "bg-slate-200 text-slate-700"}`}>{t.count}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </ScrollNav>
  );
}
