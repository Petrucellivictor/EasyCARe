import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireWorkshop } from "@/lib/workshop";
import { isDocumentKind, OrderDocument } from "@/components/workshop/OrderDocument";

export const metadata: Metadata = { title: "Documento da OS" };

export default async function WorkshopDocumentPage({ params }: { params: Promise<{ id: string; tipo: string }> }) {
  const { id, tipo } = await params;
  if (!z.uuid().safeParse(id).success || !isDocumentKind(tipo)) notFound();
  const w = await requireWorkshop();
  const { data } = await w.supabase.from("service_orders").select("id").eq("id", id).eq("workshop_id", w.workshop.id).maybeSingle();
  if (!data) notFound();
  return <OrderDocument supabase={w.supabase} id={id} kind={tipo} back={`/app/oficina/os/${id}`} />;
}
