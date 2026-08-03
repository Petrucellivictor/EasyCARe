import { apiGet, apiPatch, apiPost } from '../../../services/apiClient';
import type { Vehicle, VehicleInput } from '../../../types/vehicle.types';

export function listVehicles(): Promise<Vehicle[]> {
  return apiGet<Vehicle[]>('/vehicles');
}

export function getVehicle(id: string): Promise<Vehicle> {
  return apiGet<Vehicle>(`/vehicles/${id}`);
}

export function createVehicle(input: VehicleInput): Promise<Vehicle> {
  return apiPost<Vehicle>('/vehicles', input);
}

export function updateVehicle(id: string, input: Partial<VehicleInput>): Promise<Vehicle> {
  return apiPatch<Vehicle>(`/vehicles/${id}`, input);
}
