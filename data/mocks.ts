// Centralised mock fixtures. ONLY referenced from data/use* hooks.
// Screens never import from here — they consume hooks.
//
// When USE_MOCK = false, hooks bypass these entirely and hit the backend.

import { Colors } from '@/constants/colors';
import { HomeDashboardData, Profile } from '@/lib/supabase';

export const mockProfile: Profile = {
  id: '00000000-0000-0000-0000-000000000000',
  phone: '+14165551234',
  full_name: 'Alex Sharma',
  province: 'ON',
  postal_code: 'M5V 3A8',
  street_address: '221B Baker Street',
  city: 'Toronto',
  date_of_birth: '1995-04-12',
  goals: ['pay_smarter', 'protect_points'],
  onboarding_complete: true,
  kyc_complete: true,
  expo_push_token: null,
  pipeda_consent_at: new Date().toISOString(),
  referral_code: 'velo_alex_8824',
  referred_by: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

export const mockDashboard: HomeDashboardData = {
  profile: mockProfile,
  credit_cards: [
    {
      id: 'c1', user_id: mockProfile.id, flinks_connection_id: null,
      bank_brand: 'TD', card_name: 'Cash Back Visa', last4: '4821', network: 'visa',
      balance: 1120, credit_limit: 5000, available: 3880, utilization_pct: 22.4,
      apr: 22.99, min_payment: 35, min_payment_source: 'parsed',
      due_date: '2026-05-04', status: 'active', last_fetched_at: new Date().toISOString(),
      created_at: '', updated_at: '',
    },
    {
      id: 'c2', user_id: mockProfile.id, flinks_connection_id: null,
      bank_brand: 'Capital One', card_name: 'Savor Rewards', last4: '9920', network: 'mastercard',
      balance: 894, credit_limit: 4000, available: 3106, utilization_pct: 22.4,
      apr: 22.99, min_payment: 25, min_payment_source: 'calculated',
      due_date: '2026-05-10', status: 'active', last_fetched_at: new Date().toISOString(),
      created_at: '', updated_at: '',
    },
    {
      id: 'c3', user_id: mockProfile.id, flinks_connection_id: null,
      bank_brand: 'BMO', card_name: 'World Elite', last4: '1102', network: 'mastercard',
      balance: 426, credit_limit: 8000, available: 7574, utilization_pct: 5.3,
      apr: 20.99, min_payment: 40, min_payment_source: 'parsed',
      due_date: '2026-05-19', status: 'active', last_fetched_at: new Date().toISOString(),
      created_at: '', updated_at: '',
    },
  ],
  bank_accounts: [
    {
      id: 'b1',
      user_id: mockProfile.id,
      flinks_connection_id: 'mock-flinks-1',
      bank_brand: 'TD',
      account_name: 'TD Unlimited Chequing',
      account_type: 'chequing',
      last4: '7321',
      balance: 4280.50,
      available: 4180.50,
      is_primary: true,
      status: 'active',
      created_at: '',
      updated_at: new Date().toISOString(),
    },
  ],
  loyalty_accounts: [
    {
      id: 'l1', user_id: mockProfile.id, program: 'aeroplan',
      points_balance: 24500, cad_value: 367.50, expiry_date: '2026-05-16',
      last_activity_at: null, data_source: 'flinks_inferred', status: 'active',
      created_at: '', updated_at: '',
    },
    {
      id: 'l2', user_id: mockProfile.id, program: 'pc_optimum',
      points_balance: 82000, cad_value: 82.00, expiry_date: null,
      last_activity_at: null, data_source: 'flinks_inferred', status: 'active',
      created_at: '', updated_at: '',
    },
    {
      id: 'l3', user_id: mockProfile.id, program: 'scene_plus',
      points_balance: 5160, cad_value: 51.60, expiry_date: null,
      last_activity_at: null, data_source: 'flinks_inferred', status: 'active',
      created_at: '', updated_at: '',
    },
  ],
  ai_insights: [],
  velocoins_balance: 2440,
  subscription: null,
};

// Local partners — until partner_offers table + edge fn exist.
export interface LocalPartner {
  id: string;
  name: string;
  category: 'coffee' | 'food' | 'salon' | 'fitness' | 'finance' | 'retail';
  city: string;
  neighbourhood?: string;
  multiplier: number;
  distanceKm?: number;
  reward: { kind: 'free' | 'vc' | 'discount'; label: string };
  promoCode?: string;
  blurb?: string;
  featured?: boolean;
  gradient: [string, string];
  initial: string;
}

export const mockLocalPartners: LocalPartner[] = [
  {
    id: 'madeleines', name: "Madeleine's Bakery", category: 'food',
    city: 'Toronto', neighbourhood: 'Kensington Market',
    multiplier: 2, distanceKm: 1.2,
    reward: { kind: 'discount', label: '15% off' }, promoCode: 'VELO15',
    blurb: 'Earn 2× KLAR Coins · Use code VELO15 for 15% off',
    featured: true, gradient: ['#7B4F2A', '#3A2515'], initial: 'M',
  },
  {
    id: 'ritual', name: 'Ritual Coffee Roasters', category: 'coffee',
    city: 'Toronto', neighbourhood: 'Queen West', multiplier: 2, distanceKm: 2.4,
    reward: { kind: 'vc', label: '+50 VC' },
    gradient: ['#3D2B1F', '#1A1108'], initial: 'R',
  },
  {
    id: 'maison-coupole', name: 'Maison Coupole', category: 'salon',
    city: 'Montreal', neighbourhood: 'Plateau', multiplier: 2,
    reward: { kind: 'vc', label: '+75 VC' },
    gradient: ['#5A4A6B', '#1F1828'], initial: 'M',
  },
  {
    id: 'better-being', name: 'The Better Being Co.', category: 'fitness',
    city: 'Vancouver', neighbourhood: 'Yaletown', multiplier: 2,
    reward: { kind: 'free', label: 'FREE' },
    blurb: 'First class on us when you pay with any connected card',
    gradient: ['#1F4E5A', '#0A1F26'], initial: 'B',
  },
  {
    id: 'north-mortgage', name: 'North Mortgage Group', category: 'finance',
    city: 'Toronto', multiplier: 2,
    reward: { kind: 'free', label: 'FREE' },
    blurb: 'Free consultation · Save up to $4,200 on rate negotiation',
    gradient: ['#1B2A5A', '#0A1228'], initial: 'N',
  },
  {
    id: 'olive-pearl', name: 'Olive & Pearl', category: 'retail',
    city: 'Toronto', neighbourhood: 'Yorkville', multiplier: 2, distanceKm: 4.1,
    reward: { kind: 'vc', label: '+100 VC' },
    gradient: ['#6B4A3D', '#28181A'], initial: 'O',
  },
  {
    id: 'nordic-spa', name: 'Le Nordik Spa', category: 'salon',
    city: 'Chelsea, QC', multiplier: 3,
    reward: { kind: 'discount', label: '20% off' }, promoCode: 'VELONORDIK',
    gradient: ['#2A4A5A', '#0F1E26'], initial: 'N',
  },
  {
    id: 'pilot-coffee', name: 'Pilot Coffee', category: 'coffee',
    city: 'Toronto', neighbourhood: 'Leslieville', multiplier: 2, distanceKm: 3.8,
    reward: { kind: 'vc', label: '+40 VC' },
    gradient: ['#2A2018', '#100A05'], initial: 'P',
  },
];

export const mockCreditScore = { score: 742, change_30d: 12, bureau: 'equifax' as const };
