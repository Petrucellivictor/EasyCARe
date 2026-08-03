import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button } from '../../components/atoms/Button';
import { Input } from '../../components/atoms/Input';
import { Select } from '../../components/atoms/Select';
import { FormField } from '../../components/molecules/FormField';
import { useCreateVehicle } from '../../features/vehicles/hooks/useCreateVehicle';
import { useUpdateVehicle } from '../../features/vehicles/hooks/useUpdateVehicle';
import { useVehicle } from '../../features/vehicles/hooks/useVehicle';
import { ApiRequestError } from '../../types/api.types';
import {
  FUEL_TYPE_LABELS,
  TRANSMISSION_TYPE_LABELS,
  VEHICLE_TYPE_LABELS,
  type FuelType,
  type TransmissionType,
  type VehicleType,
} from '../../types/vehicle.types';

export function VehicleFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEditMode = Boolean(id);
  const navigate = useNavigate();

  const { data: existingVehicle, isLoading: isLoadingVehicle } = useVehicle(id);
  const createVehicle = useCreateVehicle();
  const updateVehicle = useUpdateVehicle(id ?? '');

  const [vehicleType, setVehicleType] = useState<VehicleType>('car');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('');
  const [fuelType, setFuelType] = useState<FuelType>('flex');
  const [transmissionType, setTransmissionType] = useState<TransmissionType>('manual');
  const [engine, setEngine] = useState('');
  const [currentKm, setCurrentKm] = useState('');
  const [avgWeeklyKm, setAvgWeeklyKm] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (existingVehicle) {
      setVehicleType(existingVehicle.vehicle_type);
      setBrand(existingVehicle.brand);
      setModel(existingVehicle.model);
      setYear(String(existingVehicle.year));
      setFuelType(existingVehicle.fuel_type);
      setTransmissionType(existingVehicle.transmission_type);
      setEngine(existingVehicle.engine ?? '');
      setCurrentKm(String(existingVehicle.current_km));
      setAvgWeeklyKm(
        existingVehicle.avg_weekly_km !== null ? String(existingVehicle.avg_weekly_km) : '',
      );
    }
  }, [existingVehicle]);

  const isSubmitting = createVehicle.isPending || updateVehicle.isPending;

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);

    const input = {
      vehicle_type: vehicleType,
      brand,
      model,
      year: Number(year),
      fuel_type: fuelType,
      transmission_type: transmissionType,
      engine: engine || undefined,
      current_km: Number(currentKm),
      avg_weekly_km: avgWeeklyKm ? Number(avgWeeklyKm) : undefined,
    };

    try {
      if (isEditMode && id) {
        await updateVehicle.mutateAsync(input);
        void navigate(`/veiculos/${id}`);
      } else {
        const created = await createVehicle.mutateAsync(input);
        void navigate(`/veiculos/${created.id}`);
      }
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Não foi possível salvar o veículo.');
    }
  }

  if (isEditMode && isLoadingVehicle) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-10">
        <p className="text-body text-text-muted">Carregando veículo…</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <h1 className="text-h1 text-text">{isEditMode ? 'Editar veículo' : 'Cadastrar veículo'}</h1>

      <form
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
        className="mt-8 flex flex-col gap-5"
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField label="Tipo" htmlFor="vehicle_type">
            <Select
              id="vehicle_type"
              value={vehicleType}
              onChange={(event) => setVehicleType(event.target.value as VehicleType)}
            >
              {Object.entries(VEHICLE_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField label="Ano" htmlFor="year">
            <Input
              id="year"
              type="number"
              required
              value={year}
              onChange={(event) => setYear(event.target.value)}
            />
          </FormField>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <FormField label="Marca" htmlFor="brand">
            <Input id="brand" required value={brand} onChange={(event) => setBrand(event.target.value)} />
          </FormField>

          <FormField label="Modelo" htmlFor="model">
            <Input id="model" required value={model} onChange={(event) => setModel(event.target.value)} />
          </FormField>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <FormField label="Combustível" htmlFor="fuel_type">
            <Select
              id="fuel_type"
              value={fuelType}
              onChange={(event) => setFuelType(event.target.value as FuelType)}
            >
              {Object.entries(FUEL_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField label="Câmbio" htmlFor="transmission_type">
            <Select
              id="transmission_type"
              value={transmissionType}
              onChange={(event) => setTransmissionType(event.target.value as TransmissionType)}
            >
              {Object.entries(TRANSMISSION_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </FormField>
        </div>

        <FormField label="Motorização (opcional)" htmlFor="engine">
          <Input
            id="engine"
            placeholder="Ex: 1.0, 2.0 Turbo"
            value={engine}
            onChange={(event) => setEngine(event.target.value)}
          />
        </FormField>

        <div className="grid gap-5 sm:grid-cols-2">
          <FormField label="KM atual" htmlFor="current_km">
            <Input
              id="current_km"
              type="number"
              min={0}
              required
              value={currentKm}
              onChange={(event) => setCurrentKm(event.target.value)}
            />
          </FormField>

          <FormField label="KM médio semanal (opcional)" htmlFor="avg_weekly_km">
            <Input
              id="avg_weekly_km"
              type="number"
              min={0}
              value={avgWeeklyKm}
              onChange={(event) => setAvgWeeklyKm(event.target.value)}
            />
          </FormField>
        </div>

        {error && (
          <p role="alert" className="text-body rounded-lg bg-danger/10 px-4 py-3 text-danger">
            {error}
          </p>
        )}

        <Button type="submit" variant="primary" disabled={isSubmitting} className="w-full">
          {isSubmitting ? 'Salvando…' : 'Salvar veículo'}
        </Button>
      </form>
    </main>
  );
}
