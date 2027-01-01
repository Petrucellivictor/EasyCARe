import Link from "next/link";
import type { Metadata } from "next";
import { safeNext } from "@/lib/redirects";
import { SignUpForm } from "../AuthForms";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Criar conta" };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = single(await searchParams);
  const back = next ? `?next=${encodeURIComponent(safeNext(next))}` : "";
  return (
    <>
      <h1 className="text-[32px] leading-[1.05] font-extrabold tracking-[-0.03em]">Crie sua conta</h1>
      <p className="mt-1 mb-6 text-sm text-slate-600">Grátis para até 2 veículos. Sem cartão de crédito.</p>
      <SignUpForm next={safeNext(next)} />
      <p className="mt-6 text-center text-sm text-slate-600">Já tem conta? <Link href={`/entrar${back}`} className="font-medium text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4 hover:decoration-accent-500">Entrar</Link></p>
    </>
  );
}
