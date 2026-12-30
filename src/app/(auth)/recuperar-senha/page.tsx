import Link from "next/link";
import { connection } from "next/server";
import { ResetRequestForm } from "../AuthForms";

export default async function ForgotPage() {
  await connection(); // página gerada na visita, para receber o nonce da política de conteúdo
  return (
    <>
      <h1 className="text-[32px] leading-[1.05] font-extrabold tracking-[-0.03em]">Recuperar senha</h1>
      <p className="mt-1 mb-6 text-sm text-slate-600">Enviaremos um link seguro para redefinir sua senha.</p>
      <ResetRequestForm />
      <p className="mt-6 text-center text-sm"><Link href="/entrar" className="text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4 hover:decoration-accent-500">Voltar para entrar</Link></p>
    </>
  );
}
