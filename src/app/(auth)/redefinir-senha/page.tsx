import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { NewPasswordForm } from "../AuthForms";

export default async function ResetPage() {
  if (!(await getSessionUser())) redirect("/entrar?erro=link");
  return (
    <>
      <h1 className="text-[32px] leading-[1.05] font-extrabold tracking-[-0.03em]">Nova senha</h1>
      <p className="mt-1 mb-6 text-sm text-slate-600">Defina uma nova senha para sua conta.</p>
      <NewPasswordForm />
    </>
  );
}
