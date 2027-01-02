import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { TwinShot } from "@/components/twin/TwinShot";
import { buttonClass } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Página não encontrada" };

export default async function NotFound() {
  await connection(); // a CSP usa nonce por visita
  return (
    <main className="bg-[radial-gradient(70%_55%_at_50%_35%,#14305a_0,#07111f_100%)] flex min-h-dvh flex-col items-center justify-center px-5 py-12 text-center text-white">
      <Link href="/" aria-label="EasyCARe, página inicial" className="inline-flex min-h-11 items-center"><Logo light /></Link>
      <TwinShot type="car" tone="night" yaw={2.5} className="mt-8 h-[190px] w-full max-w-[460px]" />
      <p className="num mt-8 text-sm font-semibold text-[#2ec4b6]">404</p>
      <h1 className="mt-2 text-[30px] leading-tight font-bold  sm:text-[40px]">Esta página não existe</h1>
      <p className="mt-3 max-w-md text-white/70">O endereço pode ter mudado ou ter sido digitado errado. Seus veículos e registros continuam no lugar.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link href="/app" className={buttonClass("accent", "h-12 px-6")}>Ir para o meu painel</Link>
        <Link href="/" className="inline-flex h-12 items-center rounded-[10px] px-6 text-sm font-bold text-white ring-1 ring-white/20 transition hover:bg-white/10">Página inicial</Link>
      </div>
    </main>
  );
}
