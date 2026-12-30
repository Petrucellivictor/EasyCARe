import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getContext } from "@/lib/auth";
import { isDocumentKind, OrderDocument } from "@/components/workshop/OrderDocument";

export const metadata: Metadata = { title: "Documento da OS" };

export default async function CustomerDocumentPage({ params }: { params: Promise<{ id: string; tipo: string }> }) {
  const { id, tipo } = await params;
  if (!z.uuid().safeParse(id).success || !isDocumentKind(tipo)) notFound();
  const ctx = await getContext();
  const { data } = await ctx.supabase.from("service_orders").select("id, vehicles(org_id)").eq("id", id).maybeSingle();
  const org = (data as unknown as { vehicles: { org_id: string } | null } | null)?.vehicles?.org_id;
  if (!org || !ctx.memberships.some((m) => m.org_id === org)) notFound();
  return <OrderDocument supabase={ctx.supabase} id={id} kind={tipo} back={`/app/agendamentos/os/${id}`} customerName={ctx.profile?.full_name} />;
}
