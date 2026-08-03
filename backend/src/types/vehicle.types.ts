import { z } from 'zod';

export const vehicleTypeSchema = z.enum(['car', 'motorcycle', 'truck', 'bus']);
export type VehicleType = z.infer<typeof vehicleTypeSchema>;

export const fuelTypeSchema = z.enum([
  'gasoline',
  'ethanol',
  'flex',
  'diesel',
  'gnv',
  'electric',
  'hybrid',
]);
export type FuelType = z.infer<typeof fuelTypeSchema>;

export const transmissionTypeSchema = z.enum(['manual', 'automatic', 'cvt']);
export type TransmissionType = z.infer<typeof transmissionTypeSchema>;

const currentYear = new Date().getFullYear();

export const createVehicleSchema = z.object({
  vehicle_type: vehicleTypeSchema,
  brand: z.string().trim().min(1, 'Marca é obrigatória').max(100),
  model: z.string().trim().min(1, 'Modelo é obrigatório').max(100),
  year: z.coerce.number().int().min(1900).max(currentYear + 1),
  fuel_type: fuelTypeSchema,
  transmission_type: transmissionTypeSchema,
  engine: z.string().trim().max(50).optional(),
  current_km: z.coerce.number().int().min(0),
  avg_weekly_km: z.coerce.number().int().min(0).optional(),
});
export type CreateVehicleInput = z.infer<typeof createVehicleSchema>;

export const updateVehicleSchema = createVehicleSchema.partial();
export type UpdateVehicleInput = z.infer<typeof updateVehicleSchema>;
