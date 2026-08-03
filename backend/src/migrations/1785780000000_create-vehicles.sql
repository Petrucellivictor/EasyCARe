-- Up Migration

CREATE TABLE vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_owner_id UUID NOT NULL REFERENCES vehicle_owners(id) ON DELETE CASCADE,
  vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('car', 'motorcycle', 'truck', 'bus')),
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  year INTEGER NOT NULL CHECK (year BETWEEN 1900 AND 2100),
  fuel_type TEXT NOT NULL
    CHECK (fuel_type IN ('gasoline', 'ethanol', 'flex', 'diesel', 'gnv', 'electric', 'hybrid')),
  transmission_type TEXT NOT NULL CHECK (transmission_type IN ('manual', 'automatic', 'cvt')),
  engine TEXT,
  current_km INTEGER NOT NULL CHECK (current_km >= 0),
  avg_weekly_km INTEGER CHECK (avg_weekly_km IS NULL OR avg_weekly_km >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX vehicles_vehicle_owner_id_idx ON vehicles (vehicle_owner_id) WHERE deleted_at IS NULL;

CREATE TRIGGER vehicles_set_updated_at
  BEFORE UPDATE ON vehicles
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- Down Migration

DROP TABLE IF EXISTS vehicles;
