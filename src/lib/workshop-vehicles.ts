import type { ServiceOrderStatus, VehicleType } from "@/lib/types";

/** Linha de workshop_vehicles(): veículo com ao menos uma OS na oficina. */
export interface WorkshopVehicle {
  vehicle_id: string; vehicle_type: VehicleType; make_name: string; model_name: string; model_year: number | null; plate: string | null; hull_registration: string | null; customer_name: string | null; customer_phone: string | null;
  orders: number; open_orders: number; last_order_id: string; last_number: number; last_status: ServiceOrderStatus; last_at: string; has_access: boolean;
}
