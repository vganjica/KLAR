import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/authStore';
import { supabase } from '@/lib/supabase';
import { USE_MOCK } from '@/constants/dev';
import { mockCreditScore } from './mocks';
import { QK } from './queryKeys';

export interface CreditScoreData {
  score: number;
  change_30d: number;
  bureau: 'equifax' | 'transunion';
}

/**
 * Latest Equifax score for the user. Reads from credit_scores table
 * (created in 20260101000002_financial_ads.sql).
 */
export function useCreditScore() {
  const userId = useAuthStore((s) => s.user?.id ?? null);

  return useQuery({
    queryKey: QK.creditScore(userId),
    queryFn: async (): Promise<CreditScoreData | null> => {
      if (USE_MOCK) return mockCreditScore;
      if (!userId) return null;

      const { data, error } = await supabase
        .from('credit_scores')
        .select('score, bureau, fetched_at')
        .eq('user_id', userId)
        .order('fetched_at', { ascending: false })
        .limit(2);
      if (error || !data || data.length === 0) return null;

      const latest = data[0];
      const prior = data[1];
      const change = prior ? latest.score - prior.score : 0;
      return { score: latest.score, change_30d: change, bureau: latest.bureau as 'equifax' | 'transunion' };
    },
    enabled: USE_MOCK || !!userId,
    staleTime: 24 * 60 * 60_000, // refreshes monthly anyway
  });
}
