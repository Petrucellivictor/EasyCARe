import { useQuery } from '@tanstack/react-query';
import { getVehicle } from '../services/vehicleService';

export function useVehicle(id: string | undefined) {
  return useQuery({
    queryKey: ['vehicles', id] as const,
    queryFn: () => {
      if (!id) {
        throw new Error('useVehicle chamado sem id.');
      }
      return getVehicle(id);
    },
    enabled: Boolean(id),
  });
}
