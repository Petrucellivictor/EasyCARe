import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { VehicleInput } from '../../../types/vehicle.types';
import { updateVehicle } from '../services/vehicleService';
import { VEHICLES_QUERY_KEY } from './useVehicles';

export function useUpdateVehicle(id: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: Partial<VehicleInput>) => updateVehicle(id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: VEHICLES_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ['vehicles', id] });
    },
  });
}
