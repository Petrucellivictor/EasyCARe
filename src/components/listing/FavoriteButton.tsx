"use client";
import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { Heart } from "lucide-react";
import { ErrorText } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/primitives";
import { orSessionError } from "@/lib/session-ended";
import { setFavorite } from "@/app/app/classificados/actions";

export function FavoriteButton({ id, title, initial, loggedIn, variant = "card" }: { id: string; title: string; initial: boolean; loggedIn: boolean; variant?: "card" | "button" }) {
  const [saved, setSaved] = useState(initial);
  const [on, setOn] = useOptimistic(saved);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const cls = variant === "button" ? buttonClass("secondary")
    : "relative z-10 grid size-11 place-items-center rounded-full bg-panel/90 text-ink shadow-sm backdrop-blur transition hover:scale-105 active:scale-95";
  const icon = <Heart className={`size-[18px] ${on ? "fill-accent-500 text-accent-600" : ""}`} aria-hidden />;
  if (!loggedIn) {
    return <Link href={`/entrar?next=/app/classificados/${id}`} aria-label={`Entrar para salvar: ${title}`} className={cls}>{icon}{variant === "button" && " Salvar"}</Link>;
  }
  return (
    <>
      <button type="button" aria-pressed={on} aria-label={`${on ? "Tirar dos favoritos" : "Salvar nos favoritos"}: ${title}`} disabled={pending} className={cls}
        onClick={() => start(async () => {
          const next = !on;
          setOn(next); setError(null);
          const r = await orSessionError(setFavorite(id, next));
          if (r?.error) setError(r.error); else setSaved(next);
        })}>{icon}{variant === "button" && (on ? " Salvo" : " Salvar")}</button>
      {error && <span role="alert" className="relative z-10 text-[13px] text-status-overdue-ink"><ErrorText message={error} /></span>}
    </>
  );
}
