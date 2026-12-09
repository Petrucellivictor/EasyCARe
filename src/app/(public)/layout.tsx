import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { buttonClass } from "@/components/ui/primitives";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-surface">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-rail/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/"><Logo light /></Link>
          <nav className="flex items-center gap-2">
            <Link href="/entrar" className="inline-flex min-h-11 items-center rounded-[13px] px-4 text-sm font-semibold text-white/80 transition hover:bg-white/10 hover:text-white">Entrar</Link>
            <Link href="/cadastro" className={buttonClass("primary")}>Criar conta grátis</Link>
          </nav>
        </div>
      </header>
      {children}
      <footer className="border-t border-slate-200 py-10 text-sm text-slate-500">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6">
          <span>© {new Date().getFullYear()} EasyCARe</span>
          <nav className="flex gap-4"><Link href="/termos" className="hover:text-ink">Termos de Uso</Link><Link href="/privacidade" className="hover:text-ink">Privacidade</Link></nav>
        </div>
      </footer>
    </div>
  );
}
