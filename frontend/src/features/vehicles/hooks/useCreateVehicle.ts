import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createVehicle } from '../services/vehicleService';
import { VEHICLES_QUERY_KEY } from './useVehicles';

export function useCreateVehicle() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createVehicle,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: VEHICLES_QUERY_KEY });
    },
  });
}
