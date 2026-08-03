import { useQuery } from '@tanstack/react-query';
import { listVehicles } from '../services/vehicleService';

export const VEHICLES_QUERY_KEY = ['vehicles'] as const;

export function useVehicles() {
  return useQuery({
    queryKey: VEHICLES_QUERY_KEY,
    queryFn: listVehicles,
  });
}
