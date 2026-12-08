import Link from "next/link";
import { ResetRequestForm } from "../AuthForms";

export default function ForgotPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Recuperar senha</h1>
      <p className="mt-1 mb-6 text-sm text-slate-600">Enviaremos um link seguro para redefinir sua senha.</p>
      <ResetRequestForm />
      <p className="mt-6 text-center text-sm"><Link href="/entrar" className="text-brand-700 hover:underline">Voltar para entrar</Link></p>
    </>
  );
}
