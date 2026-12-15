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
  | 'airport_pickup_dropoff'
  | 'interstate_travel'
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
  chauffeurDailyFeeKobo?: number;
  promoDiscountKobo?: number;
  cautionDepositKobo?: number;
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
  promoDiscountKobo: number;
  cautionDepositKobo: number;
}
