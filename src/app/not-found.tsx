import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { Silhouette } from "@/components/vehicle/Silhouette";
import { buttonClass } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Página não encontrada" };

export default async function NotFound() {
  await connection(); // a CSP usa nonce por visita
  return (
    <main className="studio-night flex min-h-dvh flex-col items-center justify-center px-5 py-12 text-center text-white">
      <Link href="/" aria-label="EasyCARe, página inicial" className="inline-flex min-h-11 items-center"><Logo light /></Link>
      <Silhouette type="car" tone="night" className="mt-8 w-full max-w-[320px]" />
      <p className="num mt-8 text-sm font-semibold text-[#2ec4b6]">404</p>
      <h1 className="mt-2 text-[30px] leading-tight font-extrabold tracking-[-0.03em] sm:text-[40px]">Esta página não existe</h1>
      <p className="mt-3 max-w-md text-white/70">O endereço pode ter mudado ou ter sido digitado errado. Seus veículos e registros continuam no lugar.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link href="/app" className={buttonClass("accent", "h-12 px-6")}>Ir para o meu painel</Link>
        <Link href="/" className="inline-flex h-12 items-center rounded-[13px] px-6 text-sm font-bold text-white ring-1 ring-white/20 transition hover:bg-white/10">Página inicial</Link>
      </div>
    </main>
  );
}
