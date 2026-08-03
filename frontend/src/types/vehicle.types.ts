export type VehicleType = 'car' | 'motorcycle' | 'truck' | 'bus';
export type FuelType = 'gasoline' | 'ethanol' | 'flex' | 'diesel' | 'gnv' | 'electric' | 'hybrid';
export type TransmissionType = 'manual' | 'automatic' | 'cvt';

export interface Vehicle {
  id: string;
  vehicle_owner_id: string;
  vehicle_type: VehicleType;
  brand: string;
  model: string;
  year: number;
  fuel_type: FuelType;
  transmission_type: TransmissionType;
  engine: string | null;
  current_km: number;
  avg_weekly_km: number | null;
  created_at: string;
  updated_at: string;
}

export interface VehicleInput {
  vehicle_type: VehicleType;
  brand: string;
  model: string;
  year: number;
  fuel_type: FuelType;
  transmission_type: TransmissionType;
  engine?: string;
  current_km: number;
  avg_weekly_km?: number;
}

export const VEHICLE_TYPE_LABELS: Record<VehicleType, string> = {
  car: 'Carro',
  motorcycle: 'Moto',
  truck: 'Caminhão',
  bus: 'Ônibus',
};

export const FUEL_TYPE_LABELS: Record<FuelType, string> = {
  gasoline: 'Gasolina',
  ethanol: 'Etanol',
  flex: 'Flex',
  diesel: 'Diesel',
  gnv: 'GNV',
  electric: 'Elétrico',
  hybrid: 'Híbrido',
};

export const TRANSMISSION_TYPE_LABELS: Record<TransmissionType, string> = {
  manual: 'Manual',
  automatic: 'Automático',
  cvt: 'CVT',
};
