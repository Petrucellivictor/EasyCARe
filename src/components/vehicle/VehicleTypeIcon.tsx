import { Bus, Sailboat, Waves, Car, Motorbike, Truck, Van, CarFront, Caravan } from "lucide-react";
import type { VehicleType } from "@/lib/types";

export function VehicleTypeIcon({ type, className = "size-5" }: { type: VehicleType; className?: string }) {
  const Icon = { car: Car, motorcycle: Motorbike, pickup: CarFront, van: Van, truck: Truck, bus: Bus, jetski: Waves, boat: Sailboat, other: Caravan }[type];
  return <Icon className={className} aria-hidden />;
}
