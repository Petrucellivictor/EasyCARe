import Link from "next/link";
import type { Metadata } from "next";
import { safeNext } from "@/lib/redirects";
import { ForgetDrafts } from "@/components/chat/ForgetDrafts";
import { SignInForm } from "../AuthForms";
import { Notice } from "@/components/ui/primitives";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Entrar" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; erro?: string }> }) {
  const { next, erro } = single(await searchParams);
  const back = next ? `?next=${encodeURIComponent(safeNext(next))}` : "";
  return (
    <>
      <ForgetDrafts />
      <h1 className="text-[32px] leading-[1.05] font-bold ">Entrar</h1>
      <p className="mt-1 mb-6 text-sm text-slate-600">Acesse sua garagem EasyCARe.</p>
      {erro && <div className="mb-4"><Notice tone="error">O link expirou ou é inválido. Solicite um novo.</Notice></div>}
      <SignInForm next={safeNext(next)} />
      <p className="mt-6 text-center text-sm text-slate-600">Ainda não tem conta? <Link href={`/cadastro${back}`} className="link">Criar conta grátis</Link></p>
    </>
  );
}
