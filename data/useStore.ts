import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/authStore';
import { fetchStoreItems, redeemItem, StoreItem, RedemptionResult } from '@/lib/api';
import { USE_MOCK } from '@/constants/dev';
import { QK } from './queryKeys';

// ── Mock inventory mirrors the seed in supabase/migrations/...store_redemptions.sql ──

export const mockStoreItems: StoreItem[] = [
  { id: 'feat_smartsplit_30d', sku: 'feat_smartsplit_30d', category: 'featured',
    title: '1 Month Smart Split', subtitle: 'FULL ACCESS · NO SUBSCRIPTION',
    description: 'Unlock Smart Split for 30 days — pay smarter across all your cards.',
    cost_vc: 500, cad_value: null, tag: 'LIMITED', icon: '⚡', accent_color: '#C9AB72',
    inventory_total: null, one_per_user: false, effective_days: 30, sort_order: 1 },
  { id: 'pro_expiry_guard', sku: 'pro_expiry_guard', category: 'pro_feature',
    title: 'Expiry Guard', subtitle: 'AUTO-PROTECT',
    description: 'Auto-redeem points before they expire. Worth ~$200 / yr.',
    cost_vc: 200, cad_value: null, tag: null, icon: '🛡', accent_color: '#637DFF',
    inventory_total: null, one_per_user: false, effective_days: null, sort_order: 10 },
  { id: 'pro_ai_advisor', sku: 'pro_ai_advisor', category: 'pro_feature',
    title: 'AI Advisor', subtitle: 'UNLIMITED',
    description: 'Unlimited AI insights tailored to your accounts.',
    cost_vc: 350, cad_value: null, tag: null, icon: '🤖', accent_color: '#C9AB72',
    inventory_total: null, one_per_user: false, effective_days: null, sort_order: 11 },
  { id: 'pro_family_sharing', sku: 'pro_family_sharing', category: 'pro_feature',
    title: 'Family Sharing', subtitle: 'UP TO 5',
    description: 'Share KLAR Pro across 5 family members.',
    cost_vc: 500, cad_value: null, tag: null, icon: '👨‍👩‍👧', accent_color: '#9B59B6',
    inventory_total: null, one_per_user: false, effective_days: null, sort_order: 12 },
  { id: 'pro_themes', sku: 'pro_themes', category: 'pro_feature',
    title: 'Custom Themes', subtitle: '12 THEMES',
    description: 'Personalise the look of your KLAR terminal.',
    cost_vc: 150, cad_value: null, tag: null, icon: '🎨', accent_color: '#22C55E',
    inventory_total: null, one_per_user: false, effective_days: null, sort_order: 13 },
  { id: 'credit_5', sku: 'credit_5', category: 'bill_credit',
    title: '$5 Statement Credit', subtitle: 'ANY CARD',
    description: '$5 credit applied to any connected card on next statement.',
    cost_vc: 250, cad_value: 5, tag: 'POPULAR', icon: '🪙', accent_color: '#22C55E',
    inventory_total: null, one_per_user: false, effective_days: null, sort_order: 20 },
  { id: 'credit_15', sku: 'credit_15', category: 'bill_credit',
    title: '$15 Statement Credit', subtitle: 'ANY CARD',
    description: '$15 credit applied to any connected card on next statement.',
    cost_vc: 650, cad_value: 15, tag: null, icon: '🪙', accent_color: '#22C55E',
    inventory_total: null, one_per_user: false, effective_days: null, sort_order: 21 },
  { id: 'credit_30', sku: 'credit_30', category: 'bill_credit',
    title: '$30 Statement Credit', subtitle: 'ANY CARD',
    description: '$30 credit applied to any connected card on next statement.',
    cost_vc: 1200, cad_value: 30, tag: 'BEST VALUE', icon: '🪙', accent_color: '#22C55E',
    inventory_total: null, one_per_user: false, effective_days: null, sort_order: 22 },
];

export function useStoreItems() {
  return useQuery({
    queryKey: ['store-items'],
    queryFn: () => USE_MOCK ? Promise.resolve(mockStoreItems) : fetchStoreItems(),
    staleTime: 5 * 60_000,
  });
}

/**
 * Redeem mutation — generates an idempotency key bound to (userId, itemId,
 * minute). Same item tapped within the same minute = same key = same response.
 */
export function useRedeem() {
  const qc = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id ?? 'anon');

  return useMutation<RedemptionResult, Error, { item: StoreItem }>({
    mutationFn: async ({ item }) => {
      if (USE_MOCK) {
        // Mock-mode redemption — simulates the success path so the UI flow works
        // before backend is provisioned. Does NOT mutate any local ledger.
        await new Promise((r) => setTimeout(r, 700));
        return mockRedemptionFor(item);
      }
      const minuteBucket = Math.floor(Date.now() / 60_000);
      const key = `redeem_${userId}_${item.id}_${minuteBucket}`;
      return redeemItem(item.id, key);
    },
    onSuccess: () => {
      // Invalidate balance + dashboard so the new (debited) balance flows through
      qc.invalidateQueries({ queryKey: QK.velocoinsBalance(userId) });
      qc.invalidateQueries({ queryKey: QK.homeDashboard(userId) });
    },
  });
}

function mockRedemptionFor(item: StoreItem): RedemptionResult {
  const code =
    item.category === 'bill_credit'
      ? `KLAR-${rnd4()}-${rnd4()}`
      : item.category === 'gift_card'
      ? `GC-${rnd4()}${rnd4()}`
      : undefined;
  const expires = item.effective_days
    ? new Date(Date.now() + item.effective_days * 86_400_000).toISOString()
    : null;
  return {
    redemption: {
      id: `mock_${Date.now()}`,
      status: 'fulfilled',
      fulfillment: {
        kind: item.category === 'bill_credit' ? 'bill_credit'
            : item.category === 'gift_card' ? 'gift_card'
            : 'pro_feature',
        code,
        cad_value: item.cad_value ?? undefined,
        expires_at: expires,
        sku: item.sku,
        instruction:
          item.category === 'bill_credit'
            ? 'Applied to your next statement on any connected card.'
            : expires
              ? `Active until ${expires.slice(0, 10)}.`
              : 'Active on your account.',
      },
      balance_after: 2440 - item.cost_vc, // mock balance fallback
      item: {
        title: item.title,
        subtitle: item.subtitle,
        icon: item.icon,
        accent_color: item.accent_color,
        cad_value: item.cad_value,
      },
    },
  };
}
function rnd4() { return Math.random().toString(36).slice(2, 6).toUpperCase(); }
