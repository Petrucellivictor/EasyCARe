import type { VehicleType } from "@/lib/types";
import { Silhouette } from "./Silhouette";

/** As ilustrações de carro, ônibus e caminhão olham para a esquerda. Na estrada todos seguem para a direita. */
const FACES_LEFT: VehicleType[] = ["car", "bus", "truck"];

export function RoadVehicle({ type, className = "w-full" }: { type: VehicleType; className?: string }) {
  return <Silhouette type={type} tone="night" className={`${className} ${FACES_LEFT.includes(type) ? "-scale-x-100" : ""}`} />;
}
