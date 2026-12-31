"use client";
import { useEffect } from "react";
import "./globals.css";
import { buttonClass } from "@/components/ui/primitives";

/** Última defesa: substitui o layout inteiro, por isso traz o próprio html e relê o tema salvo. */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
    try {
      const t = localStorage.getItem("ec-theme");
      if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
    } catch { /* sem armazenamento local: segue o tema do sistema */ }
  }, [error]);
  return (
    <html lang="pt-BR">
      <body className="flex min-h-dvh items-center justify-center px-5 text-center">
        <title>Algo deu errado · EasyCARe</title>
        <main className="max-w-md">
          <h1 className="text-[28px] leading-tight font-extrabold tracking-[-0.025em]">Algo deu errado</h1>
          <p className="mt-3 text-slate-600">O EasyCARe não conseguiu abrir. O que já estava salvo não mudou, mas o que você estava preenchendo pode não ter sido gravado. Tente de novo em instantes.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => retry()} className={buttonClass("primary")}>Tentar de novo</button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- recarrega tudo: o layout raiz falhou */}
            <a href="/" className={buttonClass("secondary")}>Página inicial</a>
          </div>
        </main>
      </body>
    </html>
  );
}
