import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { buttonClass } from "@/components/ui/primitives";
import { todayIso } from "@/lib/format";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-surface">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-rail/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="inline-flex min-h-11 items-center"><Logo light /></Link>
          <nav className="flex items-center gap-1 sm:gap-2" aria-label="Principal">
            <Link href="/anuncios" className="inline-flex min-h-11 items-center rounded-[10px] px-2.5 text-sm font-semibold text-white/80 transition hover:bg-white/10 hover:text-white sm:px-4">Anúncios</Link>
            <Link href="/entrar" className="inline-flex min-h-11 items-center rounded-[10px] px-2.5 text-sm font-semibold text-white/80 transition hover:bg-white/10 hover:text-white sm:px-4">Entrar</Link>
            <Link href="/cadastro" className={buttonClass("accent", "max-sm:hidden")}>Criar conta grátis</Link>
          </nav>
        </div>
      </header>
      {children}
      <footer className="border-t border-slate-200 py-10 text-sm text-slate-500">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6">
          <span>© {todayIso().slice(0, 4)} EasyCARe</span>
          <nav className="flex flex-wrap gap-x-5" aria-label="Rodapé"><Link href="/anuncios" className="inline-flex min-h-11 items-center hover:text-ink">Anúncios</Link><Link href="/termos" className="inline-flex min-h-11 items-center hover:text-ink">Termos de Uso</Link><Link href="/privacidade" className="inline-flex min-h-11 items-center hover:text-ink">Privacidade</Link></nav>
        </div>
      </footer>
    </div>
  );
}
