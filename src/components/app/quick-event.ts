import type { VehicleType } from "@/lib/types";

export interface QuickVehicle { id: string; name: string; plate: string | null; km: number | null; type: VehicleType }

/**
 * Abre o registro rápido de qualquer tela. O painel fica no layout do app e escuta este evento. Quem conhece o veículo
 * manda os dados dele: a lista do layout é só da conta em uso, e trocar de veículo em silêncio gravaria a km no errado.
 */
export const QUICK_EVENT = "ec:registro-rapido";
export const openQuick = (vehicle?: QuickVehicle) => window.dispatchEvent(new CustomEvent<QuickVehicle | undefined>(QUICK_EVENT, { detail: vehicle }));
