import type { WorkshopStatus } from "@/lib/types";

/** Suspensa pela equipe. A oficina de conta excluída também fica com esta situação, mas não foi suspensa (anonymize_user troca o nome). */
export const isSuspended = (w: { name: string; status: WorkshopStatus } | null | undefined): boolean => w?.status === "suspended" && w.name !== "Oficina encerrada";
