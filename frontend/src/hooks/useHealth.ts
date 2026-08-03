import { useQuery } from '@tanstack/react-query';
import { apiGet } from '../services/apiClient';

interface HealthStatus {
  status: 'ok';
}

export function useHealth() {
  return useQuery({
    queryKey: ['health'],
    queryFn: () => apiGet<HealthStatus>('/health'),
    retry: false,
  });
}
