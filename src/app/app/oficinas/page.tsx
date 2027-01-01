import type { Metadata } from "next";
import { getContext } from "@/lib/auth";
import { Notice, PageHeader } from "@/components/ui/primitives";
import { Directory } from "@/components/workshop/Directory";
import { readFilters, searchWorkshops, type WorkshopResult } from "@/lib/workshop-search";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Encontrar oficinas" };

export default async function WorkshopsSearchPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const filters = readFilters(single(await searchParams));
  const ctx = await getContext();
  let list: WorkshopResult[] = [];
  let failed = false;
  try { list = await searchWorkshops(ctx.supabase, filters); } catch { failed = true; }
  return (
    <>
      <PageHeader title="Encontrar oficinas" description="Oficinas analisadas pela equipe EasyCARe. Ao agendar, você escolhe o que a oficina pode ver do seu veículo." />
      {failed ? <Notice tone="error">Não foi possível buscar as oficinas agora. Atualize a página em instantes.</Notice> : <Directory filters={filters} initial={list} now={new Date().toISOString()} />}
    </>
  );
}
