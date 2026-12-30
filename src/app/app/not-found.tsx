import { connection } from "next/server";
import { SearchX } from "lucide-react";
import { EmptyState, LinkButton } from "@/components/ui/primitives";

export default async function NotFound() {
  await connection();
  return (
    <>
      <h1 className="sr-only">Página não encontrada</h1>
      <EmptyState icon={<SearchX className="size-6" />} title="Não encontramos o que você procura"
        description="O item pode ter sido removido ou pertence a outra conta. Se você participa de mais de uma, troque em Conta e membros."
        action={<div className="flex flex-wrap justify-center gap-2"><LinkButton href="/app">Voltar ao início</LinkButton><LinkButton href="/app/conta" variant="secondary">Trocar de conta</LinkButton></div>} />
    </>
  );
}
