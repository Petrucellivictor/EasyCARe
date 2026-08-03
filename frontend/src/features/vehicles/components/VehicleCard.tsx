import { Bike, Bus, Car, Truck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { VEHICLE_TYPE_LABELS, type Vehicle } from '../../../types/vehicle.types';

const VEHICLE_TYPE_ICONS = {
  car: Car,
  motorcycle: Bike,
  truck: Truck,
  bus: Bus,
} as const;

interface VehicleCardProps {
  vehicle: Vehicle;
}

export function VehicleCard({ vehicle }: VehicleCardProps) {
  const Icon = VEHICLE_TYPE_ICONS[vehicle.vehicle_type];

  return (
    <Link
      to={`/veiculos/${vehicle.id}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-surface transition-all duration-300 hover:-translate-y-1 hover:shadow-lg"
    >
      <div className="flex h-32 items-center justify-center bg-primary-light text-primary">
        <Icon aria-hidden="true" className="h-12 w-12" />
      </div>
      <div className="flex flex-col gap-1 p-4">
        <span className="text-caption text-text-muted">{VEHICLE_TYPE_LABELS[vehicle.vehicle_type]}</span>
        <h3 className="text-h3 text-text">
          {vehicle.brand} {vehicle.model}
        </h3>
        <p className="text-body text-text-muted">{vehicle.year}</p>
        <p className="text-data-highlight mt-2 font-mono text-primary">
          {vehicle.current_km.toLocaleString('pt-BR')} km
        </p>
      </div>
    </Link>
  );
}
