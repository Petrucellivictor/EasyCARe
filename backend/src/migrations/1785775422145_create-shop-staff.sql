-- Up Migration

CREATE TABLE shop_staff (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  repair_shop_id UUID NOT NULL REFERENCES repair_shops(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'attendant', 'mechanic')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX shop_staff_repair_shop_id_idx ON shop_staff (repair_shop_id);

CREATE TRIGGER shop_staff_set_updated_at
  BEFORE UPDATE ON shop_staff
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- Down Migration

DROP TABLE IF EXISTS shop_staff;
