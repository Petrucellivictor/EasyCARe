import { Link } from 'react-router-dom';
import { Button } from '../../components/atoms/Button';
import { Skeleton } from '../../components/atoms/Skeleton';
import { EmptyState } from '../../components/molecules/EmptyState';
import { ErrorState } from '../../components/molecules/ErrorState';
import { VehicleCard } from '../../features/vehicles/components/VehicleCard';
import { useVehicles } from '../../features/vehicles/hooks/useVehicles';

export function VehicleListPage() {
  const { data: vehicles, isLoading, isError, refetch } = useVehicles();

  return (
    <main className="mx-auto max-w-container px-6 py-10">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-h1 text-text">Meus veículos</h1>
        <Button as={Link} to="/veiculos/novo" variant="primary">
          Cadastrar veículo
        </Button>
      </div>

      <div className="mt-8">
        {isLoading && (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((key) => (
              <Skeleton key={key} className="h-64" />
            ))}
          </div>
        )}

        {isError && <ErrorState message="Não foi possível carregar seus veículos." onRetry={() => void refetch()} />}

        {vehicles && vehicles.length === 0 && (
          <EmptyState
            title="Nenhum veículo cadastrado ainda"
            description="Cadastre seu primeiro veículo para começar a organizar o histórico de manutenção."
            action={
              <Button as={Link} to="/veiculos/novo" variant="primary">
                Cadastrar veículo
              </Button>
            }
          />
        )}

        {vehicles && vehicles.length > 0 && (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {vehicles.map((vehicle) => (
              <VehicleCard key={vehicle.id} vehicle={vehicle} />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
