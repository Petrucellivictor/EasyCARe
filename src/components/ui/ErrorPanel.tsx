"use client";
import { useEffect } from "react";
import { TriangleAlert } from "lucide-react";
import { Button, EmptyState, LinkButton } from "./primitives";

/** Tela de falha com "tentar de novo". O código ajuda o suporte a achar o erro no registro do servidor. */
export function ErrorPanel({ error, retry, home, homeLabel }: { error: unknown; retry: () => void; home: string; homeLabel: string }) {
  useEffect(() => { console.error(error); }, [error]);
  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;
  return (
    <div>
      <h1 className="sr-only">Algo deu errado</h1>
      <EmptyState icon={<TriangleAlert className="size-6" />} title="Não foi possível abrir esta página"
        description="A falha foi do nosso lado e os seus dados continuam salvos. Tente de novo em instantes."
        action={<div className="flex flex-wrap justify-center gap-2"><Button onClick={() => retry()}>Tentar de novo</Button><LinkButton href={home} variant="secondary">{homeLabel}</LinkButton></div>} />
      {digest && <p className="mt-3 text-center text-xs text-slate-500">Se continuar, informe este código ao suporte: <span className="num">{digest}</span></p>}
    </div>
  );
}
