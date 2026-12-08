import type { AddonCode, CityZone, ServiceTierType } from "@/types/pricing";

export type VehicleCategory =
  | "standard_sedan"
  | "executive_sedan"
  | "suv"
  | "luxury_suv"
  | "escort_hilux";

export type BookingStatus =
  | "pending"
  | "confirmed"
  | "in_progress"
  | "completed"
  | "cancelled";

export type PaymentStatus = "unpaid" | "paid" | "failed" | "refunded";

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

type TableDefinition<Row, RequiredInsertKeys extends keyof Row> = {
  Row: Row;
  Insert: Pick<Row, RequiredInsertKeys> & Partial<Omit<Row, RequiredInsertKeys>>;
  Update: Partial<Row>;
  Relationships: [];
};

export type FleetPartnerRow = Record<string, unknown> & {
  id: string;
  company_name: string;
  contact_name: string;
  phone: string;
  email: string;
  is_verified: boolean;
  city: string;
  created_at: string;
}

export type ServiceTierRow = Record<string, unknown> & {
  id: string;
  tier_type: ServiceTierType;
  name: string;
  description: string;
  base_daily_rate_kobo: number;
  requires_driver_license: boolean;
  includes_security_detail: boolean;
  is_active: boolean;
}

export type VehicleRow = Record<string, unknown> & {
  id: string;
  partner_id: string;
  name: string;
  category: VehicleCategory;
  allowed_tiers: ServiceTierType[];
  daily_rate_kobo: number;
  plate_number: string;
  home_zone: CityZone;
  is_verified: boolean;
  is_available: boolean;
  image_url: string | null;
  created_at: string;
}

export type BookingRow = Record<string, unknown> & {
  id: string;
  booking_reference: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  service_tier: ServiceTierType;
  vehicle_id: string;
  pickup_zone: CityZone;
  dropoff_zone: CityZone;
  start_date: string;
  end_date: string;
  days_count: number;
  addons: Json;
  subtotal_kobo: number;
  intercity_surcharge_kobo: number;
  addons_total_kobo: number;
  total_kobo: number;
  status: BookingStatus;
  payment_status: PaymentStatus;
  paystack_reference: string | null;
  paid_at: string | null;
  created_at: string;
}

export type WebhookEventRow = Record<string, unknown> & {
  id: string;
  provider: string;
  event_id: string;
  event_type: string;
  payload: Json;
  processed_at: string;
}

export interface Database {
  public: {
    Tables: {
      fleet_partners: TableDefinition<
        FleetPartnerRow,
        "company_name" | "contact_name" | "phone" | "email" | "city"
      >;
      service_tiers: TableDefinition<
        ServiceTierRow,
        "tier_type" | "name" | "description" | "base_daily_rate_kobo"
      >;
      vehicles: TableDefinition<
        VehicleRow,
        | "partner_id"
        | "name"
        | "category"
        | "allowed_tiers"
        | "daily_rate_kobo"
        | "plate_number"
        | "home_zone"
      >;
      bookings: TableDefinition<
        BookingRow,
        | "booking_reference"
        | "customer_name"
        | "customer_email"
        | "customer_phone"
        | "service_tier"
        | "vehicle_id"
        | "pickup_zone"
        | "dropoff_zone"
        | "start_date"
        | "end_date"
        | "days_count"
        | "subtotal_kobo"
        | "total_kobo"
      >;
      webhook_events: TableDefinition<
        WebhookEventRow,
        "event_id" | "event_type" | "payload"
      >;
    };
    Views: Record<string, never>;
    Functions: {
      process_paystack_webhook: {
        Args: {
          p_event_id: string;
          p_event_type: string;
          p_payload: Json;
          p_paystack_reference: string;
          p_amount_kobo: number;
        };
        Returns: string;
      };
    };
    Enums: {
      service_tier_type: ServiceTierType;
      vehicle_category: VehicleCategory;
      booking_status: BookingStatus;
      payment_status: PaymentStatus;
      city_zone: CityZone;
    };
    CompositeTypes: Record<string, never>;
  };
}

export type { AddonCode };
