import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionAuth } from "@/lib/auth";
import { safeNext } from "@/lib/redirects";
import { ClearDrafts } from "@/components/chat/ClearDrafts";
import { SubmitButton } from "@/components/ui/form";
import { MfaForm } from "../../AuthForms";
import { signOut } from "../../actions";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Verificação em duas etapas" };

async function leave() {
  "use server";
  await signOut("local");
}

export default async function MfaPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((single(await searchParams)).next);
  const auth = await getSessionAuth();
  if (!auth) redirect(`/entrar?next=${encodeURIComponent(next)}`);
  if (!auth.needsMfa) redirect(next);
  return (
    <>
      <h1 className="text-[32px] leading-[1.05] font-extrabold tracking-[-0.03em]">Verificação em duas etapas</h1>
      <p className="mt-1 mb-6 text-sm text-slate-600">Digite o código exibido no seu aplicativo autenticador.</p>
      <MfaForm next={next} />
      <ClearDrafts><form action={leave} className="mt-4"><SubmitButton variant="secondary" className="w-full" pendingText="Saindo…">Sair e usar outra conta</SubmitButton></form></ClearDrafts>
    </>
  );
}
