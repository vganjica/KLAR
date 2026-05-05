import { createClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import 'react-native-url-polyfill/auto';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error(
    'Missing Supabase env vars. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in your .env file.'
  );
}

// SecureStore unavailable on web; fall back to AsyncStorage.
const ExpoSecureStoreAdapter = Platform.OS === 'web'
  ? AsyncStorage
  : {
      getItem: (key: string) => SecureStore.getItemAsync(key),
      setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
      removeItem: (key: string) => SecureStore.deleteItemAsync(key),
    };

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: ExpoSecureStoreAdapter,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// ── Database Types — aligned with supabase/migrations/20260101000000_init.sql ──
//
// Writes go through edge functions. These types describe the read surface.

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          phone: string | null;
          full_name: string | null;
          province: string | null;
          postal_code: string | null;
          street_address: string | null;
          city: string | null;
          date_of_birth: string | null;
          goals: string[];
          onboarding_complete: boolean;
          kyc_complete: boolean;
          expo_push_token: string | null;
          pipeda_consent_at: string | null;
          referral_code: string | null;
          referred_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['profiles']['Row']> & { id: string };
        Update: Partial<Database['public']['Tables']['profiles']['Row']>;
      };

      flinks_connections: {
        Row: {
          id: string;
          user_id: string;
          institution: string;
          request_id: string | null;
          status: string;
          last_refresh_at: string | null;
          error_code: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never; Update: never;
      };

      credit_cards: {
        Row: {
          id: string;
          user_id: string;
          flinks_connection_id: string | null;
          bank_brand: string;
          card_name: string;
          last4: string;
          network: string | null;
          balance: number;
          credit_limit: number | null;
          available: number | null;
          utilization_pct: number | null;
          apr: number;
          min_payment: number;
          min_payment_source: string;
          due_date: string | null;
          status: string;
          last_fetched_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never; Update: never;
      };

      bank_accounts: {
        Row: {
          id: string;
          user_id: string;
          flinks_connection_id: string | null;
          bank_brand: string;
          account_name: string;
          account_type: string;
          last4: string;
          balance: number;
          available: number | null;
          is_primary: boolean;
          status: string;
          created_at: string;
          updated_at: string;
        };
        Insert: never; Update: never;
      };

      loyalty_accounts: {
        Row: {
          id: string;
          user_id: string;
          program: string;
          points_balance: number;
          cad_value: number;
          expiry_date: string | null;
          last_activity_at: string | null;
          data_source: string;
          status: string;
          created_at: string;
          updated_at: string;
        };
        Insert: never; Update: never;
      };

      payment_transactions: {
        Row: {
          id: string;
          user_id: string;
          total_amount: number;
          fee: number;
          allocation_json: AllocationItem[];
          smart_split_used: boolean;
          status: string;
          vopay_ref: string | null;
          score_impact: string | null;
          failure_reason: string | null;
          confirmed_at: string | null;
          sent_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never; Update: never;
      };

      velocoins_ledger: {
        Row: {
          id: string;
          user_id: string;
          amount: number;
          reason: string;
          reference_id: string | null;
          metadata: Record<string, unknown> | null;
          created_at: string;
        };
        Insert: never; Update: never;
      };

      subscriptions: {
        Row: {
          user_id: string;
          status: string;
          plan: string | null;
          is_pro: boolean;
          trial_ends_at: string | null;
          current_period_end: string | null;
          cancelled_at: string | null;
          revenuecat_user_id: string | null;
          product_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never; Update: never;
      };

      ai_insights: {
        Row: {
          id: string;
          user_id: string;
          kind: string;
          headline: string;
          body: string | null;
          cta_label: string | null;
          cta_route: string | null;
          cad_value: number | null;
          is_dismissed: boolean;
          generated_at: string;
          expires_at: string | null;
        };
        Insert: never; Update: never;
      };

      notifications: {
        Row: {
          id: string;
          user_id: string;
          kind: string;
          title: string;
          body: string | null;
          data: Record<string, unknown> | null;
          is_read: boolean;
          delivered_at: string | null;
          created_at: string;
        };
        Insert: never; Update: never;
      };
    };
    Functions: {
      get_home_dashboard: {
        Args: { p_user_id: string };
        Returns: HomeDashboardData;
      };
    };
  };
};

// ── Convenience row types ──────────────────────────────────────────────────────

export type Profile           = Database['public']['Tables']['profiles']['Row'];
export type FlinksConnection  = Database['public']['Tables']['flinks_connections']['Row'];
export type CreditCard        = Database['public']['Tables']['credit_cards']['Row'];
export type BankAccount       = Database['public']['Tables']['bank_accounts']['Row'];
export type LoyaltyAccount    = Database['public']['Tables']['loyalty_accounts']['Row'];
export type PaymentTransaction = Database['public']['Tables']['payment_transactions']['Row'];
export type VelocoinsLedger   = Database['public']['Tables']['velocoins_ledger']['Row'];
export type Subscription      = Database['public']['Tables']['subscriptions']['Row'];
export type AiInsight         = Database['public']['Tables']['ai_insights']['Row'];
export type Notification      = Database['public']['Tables']['notifications']['Row'];

// ── Composite dashboard returned by get_home_dashboard RPC ─────────────────────

export interface HomeDashboardData {
  profile: Profile;
  credit_cards: CreditCard[];
  bank_accounts: BankAccount[];
  loyalty_accounts: LoyaltyAccount[];
  ai_insights: AiInsight[];
  velocoins_balance: number;
  subscription: Subscription | null;
}

// ── Smart split allocation ─────────────────────────────────────────────────────

export interface AllocationItem {
  card_id: string;
  card_name: string;
  last4: string;
  bank: string;
  color?: string;
  amount: number;
  is_minimum: boolean;
  reason: string;
}
