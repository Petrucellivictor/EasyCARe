"use client";
import { TriangleAlert } from "lucide-react";
import { Button, EmptyState } from "@/components/ui/primitives";

export function ListingError({ retry }: { retry: () => void }) {
  return <EmptyState icon={<TriangleAlert className="size-6" />} title="Não foi possível carregar" description="Houve uma falha ao buscar os anúncios. Tente de novo em instantes." action={<Button onClick={retry}>Tentar de novo</Button>} />;
}
