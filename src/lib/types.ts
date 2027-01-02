import type { MaintenanceStatus, ConfidenceLevel, RecommendationSource } from "@/lib/maintenance/engine";

export type VehicleType = "car" | "motorcycle" | "pickup" | "van" | "truck" | "bus" | "jetski" | "boat" | "other";
export type FuelType = "gasoline" | "ethanol" | "flex" | "diesel" | "cng" | "electric" | "hybrid" | "other";
export type TransmissionType = "manual" | "automatic" | "automated" | "cvt" | "dct" | "other";
export type UsageType = "urban" | "highway" | "mixed";
export type OrgRole = "owner" | "admin" | "manager" | "driver" | "viewer";
export type PlatformRole = "user" | "support" | "moderator" | "finance" | "admin" | "super_admin";
export type PerformerType = "self" | "workshop" | "third_party";
export type VehicleSystem = "engine" | "transmission" | "brakes" | "cooling" | "suspension_steering" | "electrical" | "tires" | "other" | "high_voltage" | "hull" | "propulsion";
export type DocumentType = "photo" | "invoice" | "receipt" | "service_order" | "technical_report" | "warranty" | "registration" | "insurance" | "other";

export interface Vehicle {
  id: string;
  org_id: string;
  vehicle_type: VehicleType;
  make_name: string;
  model_name: string;
  version_name: string | null;
  version_id: string | null;
  model_id: string | null;
  manufacture_year: number | null;
  model_year: number | null;
  engine: string | null;
  fuel: FuelType | null;
  transmission: TransmissionType | null;
  category: string | null;
  plate: string | null;
  /** Inscrição da embarcação (TIE/TIEM). Só em jet ski e lancha. */
  hull_registration: string | null;
  color: string | null;
  /** Quilometragem; em jet ski e lancha, horas de motor. Mostre com `formatUsage`. */
  current_km: number;
  current_km_updated_at: string;
  weekly_km_avg: number | null;
  usage_type: UsageType;
  severe_usage: boolean;
  severe_conditions: string[];
  photo_path: string | null;
  notes: string | null;
  is_demo: boolean;
  archived_at: string | null;
  created_at: string;
}

export interface CatalogItem {
  id: string;
  code: string;
  system: VehicleSystem;
  name: string;
  description: string | null;
  applies_to: VehicleType[] | null;
  conditional_note: string | null;
  /** combustion: não serve a elétrico puro. traction_battery: só elétrico e híbrido. Nulo: todos. */
  energy: "combustion" | "traction_battery" | null;
  is_inspection: boolean;
  sort_order: number;
}

export interface IntervalRow {
  id: string;
  catalog_id: string;
  model_id: string | null;
  version_id: string | null;
  vehicle_id: string | null;
  km_interval: number | null;
  months_interval: number | null;
  severe_km_interval: number | null;
  severe_months_interval: number | null;
  usage_conditions: string | null;
  technical_notes: string | null;
  source_type: RecommendationSource;
  source_reference: string | null;
  confidence: ConfidenceLevel;
  is_active: boolean;
  updated_at: string;
}

export interface ScheduleRow {
  id: string;
  vehicle_id: string;
  catalog_id: string;
  interval_id: string | null;
  is_enabled: boolean;
  status: MaintenanceStatus;
  baseline_km: number | null;
  baseline_date: string | null;
  baseline_record_id: string | null;
  cycle_key: string | null;
  due_km: number | null;
  due_date_by_time: string | null;
  estimated_date_by_km: string | null;
  estimated_due_date: string | null;
  due_by: "km" | "time" | null;
  remaining_km: number | null;
  remaining_days: number | null;
  estimated_current_km: number | null;
  computed_at: string | null;
}

export interface MaintenanceRecord {
  id: string;
  vehicle_id: string;
  org_id: string;
  title: string;
  performed_at: string;
  km: number;
  performer_type: PerformerType;
  provider_name: string | null;
  labor_cost_cents: number;
  parts_cost_cents: number;
  total_cost_cents: number;
  description: string | null;
  notes: string | null;
  is_demo: boolean;
  created_at: string;
  voided_at: string | null;
  void_reason: string | null;
}

export interface Plan {
  id: string;
  code: string;
  name: string;
  description: string | null;
  min_vehicles: number;
  max_vehicles: number | null;
  max_members: number | null;
  storage_quota_mb: number;
  price_monthly_cents: number;
  price_yearly_cents: number;
  trial_days: number;
  ai_monthly_limit: number;
  features: Record<string, boolean>;
  is_active: boolean;
  sort_order: number;
}

// ---------- Etapa 3: oficinas, agenda e OS ----------
export type WorkshopStatus = "pending" | "approved" | "suspended";
export type WorkshopRole = "owner" | "manager" | "mechanic" | "attendant";
export type AppointmentStatus = "requested" | "confirmed" | "reschedule_proposed" | "declined" | "canceled" | "completed" | "no_show";
export type ServiceOrderStatus =
  | "scheduled" | "awaiting_dropoff" | "received" | "diagnosing" | "awaiting_approval" | "awaiting_parts"
  | "in_service" | "testing" | "completed" | "ready_for_pickup" | "delivered" | "canceled";
export type ItemApprovalStatus = "pending" | "approved" | "rejected";
export type QuoteDecision = "approved_all" | "approved_partial" | "rejected" | "clarification_requested";
export type GrantScope = "basic" | "history" | "documents";
export type ChecklistKind = "check_in" | "check_out";

export type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
/** Períodos abertos por dia, ex.: { mon: [["08:00","12:00"],["13:00","18:00"]] }. Dia ausente = fechado. */
export type OpeningHours = Partial<Record<Weekday, [string, string][]>>;

export interface Workshop {
  id: string; name: string; legal_name: string | null; cnpj: string | null; phone: string | null; email: string | null;
  street: string | null; number: string | null; district: string | null; city: string | null; state: string | null; postal_code: string | null;
  description: string | null; specialties: string[]; vehicle_types: VehicleType[]; status: WorkshopStatus; created_at: string;
  opening_hours: OpeningHours; certifications: string[]; latitude: number | null; longitude: number | null; bays: number; is_demo: boolean;
}
export interface ServiceOrderItem {
  id: string; service_order_id: string; kind: "part" | "labor"; catalog_id: string | null; description: string;
  /** Serviço pedido no agendamento que este item atende. */ requested_service_id: string | null;
  /** Item do plano desse serviço quando o vínculo foi feito (definido pelo banco). */ requested_catalog_id: string | null;
  part_brand: string | null; part_reference: string | null; quantity: number; unit_price_cents: number;
  is_additional: boolean; approval_status: ItemApprovalStatus; approved_at: string | null; created_at: string;
}
