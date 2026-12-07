# DriveHub (DriveHub Mobility Ltd.) — Technical Architecture & Execution Plan

## 1. System Overview & Stack

**DriveHub** is a mobility, executive fleet, and security-escort booking platform operating across **Akure** and **Ondo City** (Ondo State, Nigeria), including inter-city **Akure ↔ Ondo City** routes.

### Technology Stack
- **Framework**: Next.js (App Router, TypeScript)
- **Styling**: Tailwind CSS
- **Database & Auth**: Supabase (PostgreSQL + Row Level Security)
- **Payments**: Paystack (NGN / kobo, server-side verification + HMAC-SHA512 webhooks)
- **Testing & Linting**: Vitest, ESLint
- **Deployment**: Vercel (`drivehub-web`)

### Brand Palette
| Token | Hex | Usage |
|---|---|---|
| Deep Navy | `#0F172A` | Primary headers, navigation, hero backgrounds, primary text |
| Warm Amber | `#F59E0B` | Primary CTAs, highlights, active tier accents |
| Crisp Slate / White | `#F8FAFC` / `#FFFFFF` | Page backgrounds, cards, surface containers |
| Emerald | `#10B981` | Verification status badges (vetted drivers, verified partners, paid status) |

---

## 2. Folder & File Ownership Map

To enable parallel development without merge conflicts, files are strictly partitioned between **Backend/API/Database (Codex)** and **UI/Components/Pages (Cursor)**.

| Owner | Path / Pattern | Responsibility |
|---|---|---|
| **Codex (Backend)** | `supabase/migrations/*.sql` | PostgreSQL schema, enums, indexes, RLS policies |
| **Codex (Backend)** | `supabase/seed.sql` | Akure & Ondo City zones, service tiers, fleet partners, vehicles |
| **Codex (Backend)** | `src/lib/supabase/server.ts` | Server-side Supabase client (anon & service-role helpers) |
| **Codex (Backend)** | `src/lib/supabase/client.ts` | Browser Supabase client |
| **Codex (Backend)** | `src/lib/pricing.ts` | Pure integer-kobo dynamic pricing engine |
| **Codex (Backend)** | `src/lib/paystack.ts` | Paystack REST client + HMAC-SHA512 webhook signature verifier |
| **Codex (Backend)** | `src/app/api/bookings/route.ts` | `POST` create booking (computes server-side price, inserts `pending` booking) |
| **Codex (Backend)** | `src/app/api/paystack/verify/route.ts` | `POST` server-side Paystack transaction verification & booking fulfillment |
| **Codex (Backend)** | `src/app/api/webhooks/paystack/route.ts` | `POST` HMAC-SHA512 verified webhook handler with idempotent `webhook_events` |
| **Codex (Backend)** | `tests/pricing.test.ts` | Vitest unit tests for `src/lib/pricing.ts` |
| **Codex (Backend)** | `tests/paystack.test.ts` | Vitest unit tests for signature verification & idempotency logic |
| **Shared** | `src/types/database.ts` | TypeScript types mirroring PostgreSQL tables & enums |
| **Shared** | `src/types/pricing.ts` | Shared pricing input/output contracts |
| **Cursor (Frontend)** | `src/app/layout.tsx`, `src/app/globals.css` | Root layout, Tailwind theme tokens, DriveHub brand palette |
| **Cursor (Frontend)** | `src/app/page.tsx` | Landing page & service tier selector |
| **Cursor (Frontend)** | `src/app/book/page.tsx` | Interactive booking configurator (zone, vehicle, dates, add-ons) |
| **Cursor (Frontend)** | `src/app/checkout/[bookingId]/page.tsx` | Checkout summary & Paystack payment trigger |
| **Cursor (Frontend)** | `src/app/bookings/[bookingId]/page.tsx` | Booking confirmation & receipt view |
| **Cursor (Frontend)** | `src/components/**` | Reusable UI components (Navbar, VehicleCard, ZoneSelector, PriceBreakdown, VerificationBadge) |

---

## 3. Supabase PostgreSQL Schema & Seed Plan

### 3.1 Enums
```sql
CREATE TYPE service_tier_type AS ENUM (
  'chauffeur',
  'self_drive',
  'escort_convoy'
);

CREATE TYPE vehicle_category AS ENUM (
  'standard_sedan',
  'executive_sedan',
  'suv',
  'luxury_suv',
  'escort_hilux'
);

CREATE TYPE booking_status AS ENUM (
  'pending',
  'confirmed',
  'in_progress',
  'completed',
  'cancelled'
);

CREATE TYPE payment_status AS ENUM (
  'unpaid',
  'paid',
  'failed',
  'refunded'
);

CREATE TYPE city_zone AS ENUM (
  'akure_alagbaka',
  'akure_ijapo',
  'akure_oba_adesida',
  'akure_airport',
  'ondo_city_yaba',
  'ondo_city_oka',
  'ondo_city_unimed'
);
```

### 3.2 Tables

1. **`fleet_partners`**
   - `id` (`uuid`, PK, default `gen_random_uuid()`)
   - `company_name` (`text`, not null)
   - `contact_name` (`text`, not null)
   - `phone` (`text`, not null)
   - `email` (`text`, unique, not null)
   - `is_verified` (`boolean`, default `false`)
   - `city` (`text`, not null) — `'Akure'` or `'Ondo City'`
   - `created_at` (`timestamptz`, default `now()`)

2. **`service_tiers`**
   - `id` (`uuid`, PK, default `gen_random_uuid()`)
   - `tier_type` (`service_tier_type`, unique, not null)
   - `name` (`text`, not null)
   - `description` (`text`, not null)
   - `base_daily_rate_kobo` (`bigint`, not null)
   - `requires_driver_license` (`boolean`, default `false`)
   - `includes_security_detail` (`boolean`, default `false`)
   - `is_active` (`boolean`, default `true`)

3. **`vehicles`**
   - `id` (`uuid`, PK, default `gen_random_uuid()`)
   - `partner_id` (`uuid`, FK → `fleet_partners.id`, not null)
   - `name` (`text`, not null) — e.g., `"Toyota Camry 2022"`, `"Toyota Prado TXL"`
   - `category` (`vehicle_category`, not null)
   - `allowed_tiers` (`service_tier_type[]`, not null)
   - `daily_rate_kobo` (`bigint`, not null)
   - `plate_number` (`text`, unique, not null)
   - `home_zone` (`city_zone`, not null)
   - `is_verified` (`boolean`, default `false`)
   - `is_available` (`boolean`, default `true`)
   - `image_url` (`text`)
   - `created_at` (`timestamptz`, default `now()`)

4. **`bookings`**
   - `id` (`uuid`, PK, default `gen_random_uuid()`)
   - `booking_reference` (`text`, unique, not null) — e.g., `DH-2026-XXXXXX`
   - `customer_name` (`text`, not null)
   - `customer_email` (`text`, not null)
   - `customer_phone` (`text`, not null)
   - `service_tier` (`service_tier_type`, not null)
   - `vehicle_id` (`uuid`, FK → `vehicles.id`, not null)
   - `pickup_zone` (`city_zone`, not null)
   - `dropoff_zone` (`city_zone`, not null)
   - `start_date` (`date`, not null)
   - `end_date` (`date`, not null)
   - `days_count` (`integer`, not null)
   - `addons` (`jsonb`, default `'[]'::jsonb`)
   - `subtotal_kobo` (`bigint`, not null)
   - `intercity_surcharge_kobo` (`bigint`, default `0`)
   - `addons_total_kobo` (`bigint`, default `0`)
   - `total_kobo` (`bigint`, not null)
   - `status` (`booking_status`, default `'pending'`)
   - `payment_status` (`payment_status`, default `'unpaid'`)
   - `paystack_reference` (`text`, unique)
   - `paid_at` (`timestamptz`)
   - `created_at` (`timestamptz`, default `now()`)

5. **`webhook_events`** (Idempotency)
   - `id` (`uuid`, PK, default `gen_random_uuid()`)
   - `provider` (`text`, not null, default `'paystack'`)
   - `event_id` (`text`, unique, not null) — Paystack event ID or `event + reference` key
   - `event_type` (`text`, not null)
   - `payload` (`jsonb`, not null)
   - `processed_at` (`timestamptz`, default `now()`)

### 3.3 Row Level Security (RLS)
- Enable RLS on all 5 tables.
- **`service_tiers`**, **`vehicles`**, **`fleet_partners`**: Public `SELECT` for active/verified records (`is_active = true` / `is_verified = true`). Writes restricted to `service_role`.
- **`bookings`**: Public `INSERT` and `SELECT` scoped by `booking_reference` / `id` (or authenticated user email if auth is added); `UPDATE` restricted to `service_role` (API routes & webhooks).
- **`webhook_events`**: All access restricted to `service_role` only.

### 3.4 Seed Plan (`supabase/seed.sql`)
- **Service Tiers**:
  - `chauffeur`: Chauffeur-Driven Rentals (vetted driver, airport runs, business, daily city movement)
  - `self_drive`: Self-Drive Rentals (verified daily/weekly rentals for eligible drivers)
  - `escort_convoy`: Escort & Convoy Services (coordinated security escort & VIP convoy across Ondo State)
- **Fleet Partners**: 2 verified partners (one based in Akure, one in Ondo City).
- **Vehicles**: 6–8 seeded vehicles covering `standard_sedan`, `executive_sedan`, `suv`, `luxury_suv`, and `escort_hilux` stationed across `akure_alagbaka`, `akure_airport`, `ondo_city_yaba`, and `ondo_city_oka`.

---

## 4. Dynamic Pricing Engine Contract (`src/lib/pricing.ts`)

All monetary calculations **must** use integer **kobo** (`100 kobo = 1 NGN`). Floating-point arithmetic is strictly prohibited for currency totals.

### 4.1 TypeScript Interfaces
```typescript
export type ServiceTierType = 'chauffeur' | 'self_drive' | 'escort_convoy';

export type CityZone =
  | 'akure_alagbaka'
  | 'akure_ijapo'
  | 'akure_oba_adesida'
  | 'akure_airport'
  | 'ondo_city_yaba'
  | 'ondo_city_oka'
  | 'ondo_city_unimed';

export type AddonCode =
  | 'airport_meet_greet'
  | 'extra_security_detail'
  | 'child_seat'
  | 'fuel_full_tank';

export interface PricingInput {
  serviceTier: ServiceTierType;
  vehicleDailyRateKobo: number; // positive integer
  startDate: string;            // ISO YYYY-MM-DD
  endDate: string;              // ISO YYYY-MM-DD
  pickupZone: CityZone;
  dropoffZone: CityZone;
  addons: AddonCode[];
}

export interface PricingLineItem {
  code: string;
  label: string;
  amountKobo: number; // integer
}

export interface PricingBreakdown {
  daysCount: number;
  baseTotalKobo: number;
  weeklyDiscountKobo: number;     // 10% off baseTotalKobo for self_drive >= 7 days
  intercitySurchargeKobo: number; // flat surcharge when crossing Akure <-> Ondo City
  addonsTotalKobo: number;
  totalKobo: number;              // exact integer sum
  totalNgn: number;               // totalKobo / 100
  lineItems: PricingLineItem[];
}
```

### 4.2 Pricing & Conversion Rules
- `100 kobo = 1 NGN`.
- **Duration (`daysCount`)**: Inclusive or 24-hour day count between `startDate` and `endDate` (minimum `1` day; throw `Error` if `endDate < startDate` or invalid date).
- **Weekly Self-Drive Discount**: When `serviceTier === 'self_drive'` and `daysCount >= 7`, apply a `10%` discount on `baseTotalKobo` using `Math.floor((baseTotalKobo * 10) / 100)`.
- **Inter-City Route Surcharge**: If `pickupZone` starts with `akure_` and `dropoffZone` starts with `ondo_city_` (or vice versa), add a flat inter-city surcharge (e.g., `25_000_00` kobo = ₦25,000).
- **Add-ons**: Fixed integer kobo amounts per booking (deduplicated).
- **Total**: `totalKobo = baseTotalKobo - weeklyDiscountKobo + intercitySurchargeKobo + addonsTotalKobo`.

### 4.3 Vitest Edge Cases (`tests/pricing.test.ts`)
1. Same-day rental (`startDate === endDate`) → `daysCount = 1`.
2. Invalid date range (`endDate < startDate`) → throws validation error.
3. Non-integer or negative `vehicleDailyRateKobo` → throws validation error.
4. Intra-city Akure (`akure_airport` → `akure_alagbaka`) → `intercitySurchargeKobo === 0`.
5. Inter-city (`akure_alagbaka` ↔ `ondo_city_yaba`) → `intercitySurchargeKobo > 0`.
6. Self-drive 6 days vs. 7 days → 10% discount applies only at `>= 7` days, integer-floored.
7. Duplicate add-ons in input array → deduplicated cleanly.

---

## 5. Paystack Integration Flow

```mermaid
sequenceDiagram
    participant U as User (/checkout/[bookingId])
    participant API as Next.js API
    participant PS as Paystack
    participant DB as Supabase (Postgres)

    U->>API: POST /api/bookings (booking payload)
    API->>API: Calculate totalKobo via pricing.ts
    API->>DB: Insert booking (status: pending, payment_status: unpaid)
    API-->>U: Return bookingId & totalKobo

    U->>PS: Initialize Paystack inline/redirect with paystack_reference
    PS-->>U: Payment callback (reference)
    U->>API: POST /api/paystack/verify { bookingId, reference }
    API->>PS: GET /transaction/verify/{reference}
    PS-->>API: status=success, amount=totalKobo
    API->>DB: Update booking (status: confirmed, payment_status: paid)
    API-->>U: Redirect to /bookings/[bookingId]

    PS->>API: POST /api/webhooks/paystack (x-paystack-signature)
    API->>API: Verify HMAC-SHA512 using PAYSTACK_WEBHOOK_SECRET
    API->>DB: Insert into webhook_events (event_id)
    alt Duplicate event_id
        API-->>PS: 200 OK (already processed)
    else New event_id
        API->>DB: Update booking (status: confirmed, payment_status: paid)
        API-->>PS: 200 OK
    end
```

### Key Security & Idempotency Rules
- **Server-Side Amount Authority**: `total_kobo` is always computed on the server via `src/lib/pricing.ts` and never trusted from the client.
- **`POST /api/paystack/verify`**: Verifies `data.status === 'success'`, `data.currency === 'NGN'`, and `data.amount === booking.total_kobo` before marking the booking `paid` and `confirmed`.
- **`POST /api/webhooks/paystack`**: Reads raw request body, computes `crypto.createHmac('sha512', PAYSTACK_WEBHOOK_SECRET).update(rawBody).digest('hex')`, and compares with `x-paystack-signature` using `crypto.timingSafeEqual`. Inserts into `webhook_events` with a unique `event_id` constraint to guarantee idempotent fulfillment.

---

## 6. Sequential Milestones

1. **Milestone 1 — Project & Environment Setup**
   - Initialize Next.js (App Router, TypeScript, Tailwind CSS, ESLint, Vitest).
   - Configure `.env.example` and Vercel project (`drivehub-web`).
2. **Milestone 2 — Database Schema & Seed (Codex)**
   - Create `supabase/migrations/001_initial_schema.sql` with enums, tables, and RLS.
   - Create `supabase/seed.sql` with Akure & Ondo City zones, partners, tiers, and vehicles.
3. **Milestone 3 — Pricing Engine & Unit Tests (Codex)**
   - Implement `src/types/pricing.ts` and `src/lib/pricing.ts`.
   - Write and pass `tests/pricing.test.ts` via Vitest.
4. **Milestone 4 — Booking & Paystack Backend (Codex)**
   - Implement `src/lib/supabase/server.ts`, `src/lib/paystack.ts`.
   - Implement `/api/bookings`, `/api/paystack/verify`, and `/api/webhooks/paystack`.
   - Write and pass `tests/paystack.test.ts`.
5. **Milestone 5 — Frontend UI & Booking Flow (Cursor)**
   - Implement brand palette (`#0F172A`, `#F59E0B`, `#F8FAFC`, `#10B981`) in `globals.css`.
   - Build landing page, `/book` configurator, `/checkout/[bookingId]`, and `/bookings/[bookingId]`.
6. **Milestone 6 — End-to-End Verification & Deployment**
   - Run `npm run lint`, `npx vitest run`, and `npm run build`.
   - Test Paystack test-mode checkout & webhook delivery, then deploy to Vercel.
