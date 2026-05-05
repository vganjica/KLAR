import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/authStore';
import { fetchProfile } from '@/lib/api';
import { USE_MOCK } from '@/constants/dev';
import { mockProfile } from './mocks';
import { QK } from './queryKeys';

export function useProfile() {
  const userId = useAuthStore((s) => s.user?.id ?? null);

  return useQuery({
    queryKey: QK.profile(userId),
    queryFn: () => {
      if (USE_MOCK) return Promise.resolve(mockProfile);
      if (!userId) throw new Error('Not authenticated');
      return fetchProfile(userId);
    },
    enabled: USE_MOCK || !!userId,
    staleTime: 5 * 60_000,
  });
}
