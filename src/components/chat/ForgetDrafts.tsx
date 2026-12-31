"use client";
import { useEffect } from "react";
import { forgetDrafts } from "@/lib/chat-draft";

/** Na entrada de cada pessoa, apaga os rascunhos deixados por outra. Sem `userId` (tela de login), apaga todos os desta aba. */
export function ForgetDrafts({ userId }: { userId?: string }) {
  useEffect(() => forgetDrafts(userId), [userId]);
  return null;
}
