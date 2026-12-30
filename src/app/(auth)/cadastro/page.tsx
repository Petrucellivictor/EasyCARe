import Link from "next/link";
import type { Metadata } from "next";
import { SignUpForm } from "../AuthForms";

export const metadata: Metadata = { title: "Criar conta" };

export default function SignUpPage() {
  return (
    <>
      <h1 className="text-[32px] leading-[1.05] font-extrabold tracking-[-0.03em]">Crie sua conta</h1>
      <p className="mt-1 mb-6 text-sm text-slate-600">Grátis para até 2 veículos. Sem cartão de crédito.</p>
      <SignUpForm />
      <p className="mt-6 text-center text-sm text-slate-600">Já tem conta? <Link href="/entrar" className="font-medium text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4 hover:decoration-accent-500">Entrar</Link></p>
    </>
  );
}
