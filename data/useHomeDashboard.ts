import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/authStore';
import { fetchHomeDashboard } from '@/lib/api';
import { USE_MOCK } from '@/constants/dev';
import { mockDashboard } from './mocks';
import { QK } from './queryKeys';

/**
 * The home dashboard — atomic snapshot via the get_home_dashboard RPC.
 * Single query, single cache entry; the RPC is the right server-side join.
 */
export function useHomeDashboard() {
  const userId = useAuthStore((s) => s.user?.id ?? null);

  return useQuery({
    queryKey: QK.homeDashboard(userId),
    queryFn: () => {
      if (USE_MOCK) return Promise.resolve(mockDashboard);
      if (!userId) throw new Error('Not authenticated');
      return fetchHomeDashboard(userId);
    },
    enabled: USE_MOCK || !!userId,
    staleTime: 60_000,
  });
}
