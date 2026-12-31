import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { mustData } from "@/lib/db-result";
import { hashToken } from "@/lib/tokens";
import { parseSharedReport } from "@/lib/share";
import { Card, buttonClass } from "@/components/ui/primitives";
import { SharedHistoryView } from "@/components/vehicle/SharedHistoryView";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Histórico do veículo", robots: { index: false, follow: false }, referrer: "no-referrer" };

const CLOSED = {
  not_found: { title: "Histórico não encontrado", text: "O endereço pode estar incompleto. Peça um novo link a quem enviou." },
  revoked: { title: "Este link foi desativado", text: "O proprietário encerrou o compartilhamento. Se ainda tiver interesse, peça um novo link." },
  expired: { title: "Este link expirou", text: "O prazo de compartilhamento terminou. Peça um novo link ao proprietário." },
} as const;

export default async function SharedHistoryPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createClient();
  // Falha na consulta não é link inválido: a pessoa precisa saber que vale tentar de novo.
  const data: unknown = /^[A-Za-z0-9_-]{20,100}$/.test(token)
    ? mustData(await supabase.rpc("shared_vehicle_report", { p_token_hash: hashToken(token) }), "histórico compartilhado")
    : null;
  const report = parseSharedReport(data);

  if (report.status !== "ok") {
    const c = CLOSED[report.status];
    return (
      <main className="mx-auto max-w-lg px-4 py-16">
        <Card className="p-6">
          <h1 className="mb-2 text-xl font-extrabold">{c.title}</h1>
          <p className="text-sm text-slate-600">{c.text}</p>
          <Link href="/" className={buttonClass("secondary", "mt-5")}>Conhecer o EasyCARe</Link>
        </Card>
      </main>
    );
  }

  return <SharedHistoryView report={report} />;
}

