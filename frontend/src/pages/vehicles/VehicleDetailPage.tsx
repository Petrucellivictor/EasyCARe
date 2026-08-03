import { Link, useParams } from 'react-router-dom';
import { Button } from '../../components/atoms/Button';
import { Spinner } from '../../components/atoms/Spinner';
import { ErrorState } from '../../components/molecules/ErrorState';
import { useVehicle } from '../../features/vehicles/hooks/useVehicle';
import { FUEL_TYPE_LABELS, TRANSMISSION_TYPE_LABELS, VEHICLE_TYPE_LABELS } from '../../types/vehicle.types';

interface FieldProps {
  label: string;
  value: string;
  mono?: boolean;
}

function Field({ label, value, mono = false }: FieldProps) {
  return (
    <div>
      <dt className="text-caption text-text-muted">{label}</dt>
      <dd className={`text-body text-text ${mono ? 'font-mono' : ''}`}>{value}</dd>
    </div>
  );
}

export function VehicleDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data: vehicle, isLoading, isError, refetch } = useVehicle(id);

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <Link to="/veiculos" className="text-body text-primary">
        ← Meus veículos
      </Link>

      {isLoading && (
        <div className="mt-8">
          <Spinner label="Carregando veículo…" />
        </div>
      )}

      {isError && (
        <div className="mt-8">
          <ErrorState message="Não foi possível carregar este veículo." onRetry={() => void refetch()} />
        </div>
      )}

      {vehicle && (
        <>
          <div className="mt-6 flex items-center justify-between gap-4">
            <h1 className="text-h1 text-text">
              {vehicle.brand} {vehicle.model}
            </h1>
            <Button as={Link} to={`/veiculos/${vehicle.id}/editar`} variant="primary">
              Editar
            </Button>
          </div>

          <dl className="mt-6 grid grid-cols-2 gap-4 rounded-2xl border border-border bg-surface p-6">
            <Field label="Tipo" value={VEHICLE_TYPE_LABELS[vehicle.vehicle_type]} />
            <Field label="Ano" value={String(vehicle.year)} />
            <Field label="Combustível" value={FUEL_TYPE_LABELS[vehicle.fuel_type]} />
            <Field label="Câmbio" value={TRANSMISSION_TYPE_LABELS[vehicle.transmission_type]} />
            {vehicle.engine && <Field label="Motorização" value={vehicle.engine} />}
            <Field label="KM atual" value={`${vehicle.current_km.toLocaleString('pt-BR')} km`} mono />
            {vehicle.avg_weekly_km !== null && (
              <Field
                label="KM médio semanal"
                value={`${vehicle.avg_weekly_km.toLocaleString('pt-BR')} km`}
                mono
              />
            )}
          </dl>
        </>
      )}
    </main>
  );
}
