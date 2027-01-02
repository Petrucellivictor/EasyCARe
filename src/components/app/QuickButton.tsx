"use client";
import type { ReactNode } from "react";
import { openQuick, type QuickVehicle } from "./quick-event";

/** Botão que abre o registro rápido, já no veículo certo quando `vehicle` vem. */
export function QuickButton({ vehicle, className, children }: { vehicle?: QuickVehicle; className: string; children: ReactNode }) {
  return <button type="button" aria-haspopup="dialog" onClick={() => openQuick(vehicle)} className={className}>{children}</button>;
}
