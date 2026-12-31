"use client";
import type { ReactNode } from "react";
import { clearDrafts } from "@/lib/chat-draft";

/** Envolve um formulário de saída: ao enviar, apaga os rascunhos de conversa deste navegador. */
export function ClearDrafts({ children }: { children: ReactNode }) {
  return <div onSubmit={clearDrafts}>{children}</div>;
}
