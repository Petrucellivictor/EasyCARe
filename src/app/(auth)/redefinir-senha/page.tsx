import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionAuth } from "@/lib/auth";
import { NewPasswordForm } from "../AuthForms";

export const metadata: Metadata = { title: "Nova senha" };

export default async function ResetPage() {
  const auth = await getSessionAuth();
  if (!auth) redirect("/entrar?erro=link");
  if (auth.needsMfa) redirect("/entrar/mfa?next=/redefinir-senha");
  return (
    <>
      <h1 className="text-[32px] leading-[1.05] font-extrabold tracking-[-0.03em]">Nova senha</h1>
      <p className="mt-1 mb-6 text-sm text-slate-600">Defina uma nova senha para sua conta.</p>
      <NewPasswordForm />
    </>
  );
}
