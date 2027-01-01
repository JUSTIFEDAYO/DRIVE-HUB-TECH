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
export type ProfileRole = "user" | "partner" | "admin";
export type VerificationStatus = "unverified" | "pending" | "verified" | "rejected";
export type WithdrawalStatus = "pending" | "approved" | "paid" | "rejected";
export type DisputeStatus = "open" | "under_review" | "resolved_refund" | "resolved_release";
export type DepositStatus = "held" | "released" | "forfeited";
export type PromoDiscountType = "percentage" | "fixed_ngn";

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
  profile_id: string | null;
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
  is_suspended: boolean;
  image_url: string | null;
  caution_deposit: number;
  chauffeur_daily_rate: number;
  chauffeur_available: boolean;
  chauffeur_daily_fee: number;
  transmission: string | null;
  location: string | null;
  images: string[];
  rejection_reason: string | null;
  created_at: string;
}

export type BookingRow = Record<string, unknown> & {
  id: string;
  booking_reference: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  customer_id: string | null;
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
  promo_code: string | null;
  promo_discount_kobo: number;
  chauffeur_fee_kobo: number;
  status: BookingStatus;
  payment_status: PaymentStatus;
  paystack_reference: string | null;
  paid_at: string | null;
  completed_at: string | null;
  commission_rate: number;
  commission_amount: number;
  partner_net_amount: number;
  deposit_status: DepositStatus;
  deposit_release_at: string | null;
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

export type ProfileRow = Record<string, unknown> & {
  id: string;
  email: string | null;
  role: ProfileRole;
  verification_status: VerificationStatus;
  kyc_doc_url: string | null;
  business_name: string | null;
  is_suspended: boolean;
  rejection_reason: string | null;
  created_at: string;
};

export type PartnerWalletRow = Record<string, unknown> & {
  partner_id: string;
  available_balance: number;
  pending_balance: number;
  bank_code: string | null;
  account_number: string | null;
  account_name: string | null;
  recipient_code: string | null;
  updated_at: string;
};

export type WithdrawalRow = Record<string, unknown> & {
  id: string;
  partner_id: string;
  amount: number;
  status: WithdrawalStatus;
  admin_note: string | null;
  paystack_transfer_ref: string | null;
  created_at: string;
};

export type DisputeRow = Record<string, unknown> & {
  id: string;
  booking_id: string;
  opened_by: string;
  against_user_id: string;
  reason: string;
  status: DisputeStatus;
  resolution_note: string | null;
  created_at: string;
};

export type DisputeMessageRow = Record<string, unknown> & {
  id: string;
  dispute_id: string;
  sender_id: string;
  sender_role?: string | null;
  message: string;
  evidence_url: string | null;
  attachment_url?: string | null;
  attachment_name?: string | null;
  attachment_type?: string | null;
  created_at: string;
};

export type VehicleBlackoutDateRow = Record<string, unknown> & {
  id: string;
  vehicle_id: string;
  start_date: string;
  end_date: string;
  reason: string | null;
  created_at: string;
};

export type PromoCodeRow = Record<string, unknown> & {
  id: string;
  code: string;
  discount_type: PromoDiscountType;
  discount_value: number;
  max_uses: number | null;
  used_count: number;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
};

export type ReviewRow = Record<string, unknown> & {
  id: string;
  booking_id: string;
  vehicle_id: string;
  customer_id: string | null;
  rating: number;
  comment: string | null;
  created_at: string;
};

export type AdminAuditLogRow = Record<string, unknown> & {
  id: string;
  admin_id: string;
  action: string;
  target_type: string;
  target_id: string;
  details: Json;
  created_at: string;
};

export type BroadcastMessageRow = Record<string, unknown> & {
  id: string;
  admin_id: string;
  audience: "customers" | "partners" | "both" | "all";
  subject: string;
  body: string;
  recipient_count: number;
  created_at: string;
  expires_at: string | null;
};

export type PartnerBookingNotificationRow = Record<string, unknown> & {
  id: string;
  partner_id: string;
  booking_id: string;
  customer_name: string;
  vehicle_name: string;
  pickup_date: string;
  dropoff_date: string;
  total_ngn: number;
  is_read: boolean;
  created_at: string;
};

export type PartnerSupportMessageRow = Record<string, unknown> & {
  id: string;
  partner_id: string;
  sender_id: string;
  sender_role: "partner" | "admin";
  message: string;
  attachment_path: string | null;
  attachment_name: string | null;
  attachment_type: string | null;
  created_at: string;
};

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
      profiles: TableDefinition<ProfileRow, "id">;
      partner_wallets: TableDefinition<PartnerWalletRow, "partner_id">;
      withdrawals: TableDefinition<WithdrawalRow, "partner_id" | "amount">;
      disputes: TableDefinition<DisputeRow, "booking_id" | "opened_by" | "reason">;
      dispute_messages: TableDefinition<
        DisputeMessageRow,
        "dispute_id" | "sender_id" | "message"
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
      vehicle_blackout_dates: TableDefinition<
        VehicleBlackoutDateRow,
        "vehicle_id" | "start_date" | "end_date"
      >;
      promo_codes: TableDefinition<
        PromoCodeRow,
        "code" | "discount_type" | "discount_value"
      >;
      reviews: TableDefinition<ReviewRow, "booking_id" | "vehicle_id" | "rating">;
      admin_audit_logs: TableDefinition<
        AdminAuditLogRow,
        "admin_id" | "action" | "target_type" | "target_id"
      >;
      broadcast_messages: TableDefinition<
        BroadcastMessageRow,
        "admin_id" | "audience" | "subject" | "body"
      >;
      partner_booking_notifications: TableDefinition<
        PartnerBookingNotificationRow,
        "partner_id" | "booking_id" | "customer_name" | "vehicle_name" | "pickup_date" | "dropoff_date" | "total_ngn"
      >;
      partner_support_messages: TableDefinition<
        PartnerSupportMessageRow,
        "partner_id" | "sender_id" | "sender_role" | "message"
      >;
    };
    Views: Record<string, never>;
    Functions: {
      increment_promo_code_usage: {
        Args: { p_promo_id: string };
        Returns: boolean;
      };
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
      drivehub_profile_role: { Args: Record<string, never>; Returns: string | null };
      drivehub_is_admin: { Args: Record<string, never>; Returns: boolean };
      drivehub_is_booking_party: {
        Args: { target_booking_id: string; target_user_id: string };
        Returns: boolean;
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
