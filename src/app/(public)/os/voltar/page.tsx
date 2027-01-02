import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, buttonClass } from "@/components/ui/primitives";
import { CLAIM_COOKIE, LINK_TOKEN } from "@/lib/walk-in";

export const metadata: Metadata = { title: "Voltar à ordem de serviço", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Volta ao link da OS depois de entrar ou criar a conta. O endereço da OS vem do cookie, nunca da URL. */
export default async function ReturnToOrderPage() {
  const token = (await cookies()).get(CLAIM_COOKIE)?.value;
  if (token && LINK_TOKEN.test(token)) redirect(`/os/${token}`);
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <Card className="p-6"><h1 className="mb-2 text-xl font-bold">Abra de novo o link da oficina</h1><p className="text-[15px] text-slate-600">Sua conta está pronta. Para pedir o veículo, abra neste aparelho o link da ordem de serviço que a oficina mandou.</p><Link href="/app" className={buttonClass("secondary", "mt-5")}>Ir para a minha garagem</Link></Card>
    </main>
  );
}
