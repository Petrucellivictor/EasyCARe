"use client";
import { useEffect } from "react";
import { LogIn, TriangleAlert } from "lucide-react";
import { loginHref, sessionNeed } from "@/lib/session-ended";
import { Button, EmptyState, LinkButton } from "./primitives";

/** Tela de falha com "tentar de novo". O código ajuda o suporte a achar o erro no registro do servidor. */
export function ErrorPanel({ error, retry, home, homeLabel }: { error: unknown; retry: () => void; home: string; homeLabel: string }) {
  useEffect(() => { console.error(error); }, [error]);
  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;
  const need = sessionNeed(error);
  if (need) {
    const next = typeof window === "undefined" ? home : window.location.pathname + window.location.search;
    return (
      <div>
        <h1 className="sr-only">{need === "login" ? "Sua sessão terminou" : "Confirme o código"}</h1>
        <EmptyState icon={<LogIn className="size-6" />} title={need === "login" ? "Sua sessão terminou" : "Falta o código do autenticador"}
          description="O que você acabou de enviar não foi gravado. Continue para voltar a esta mesma página."
          action={<LinkButton href={loginHref(need, next)}>{need === "login" ? "Entrar de novo" : "Confirmar o código"}</LinkButton>} />
      </div>
    );
  }
  return (
    <div>
      <h1 className="sr-only">Algo deu errado</h1>
      <EmptyState icon={<TriangleAlert className="size-6" />} title="Não foi possível abrir esta página"
        description="A falha foi do nosso lado. O que já estava salvo não mudou, mas o que você estava preenchendo pode não ter sido gravado. Tente de novo em instantes."
        action={<div className="flex flex-wrap justify-center gap-2"><Button onClick={() => retry()}>Tentar de novo</Button><LinkButton href={home} variant="secondary">{homeLabel}</LinkButton></div>} />
      {digest && <p className="mt-3 text-center text-[13px] text-slate-500">Se continuar, informe este código ao suporte: <span className="num">{digest}</span></p>}
    </div>
  );
}
