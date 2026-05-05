import { useQuery } from '@tanstack/react-query';
import { USE_MOCK } from '@/constants/dev';
import { LocalPartner, mockLocalPartners } from './mocks';
import { QK } from './queryKeys';
import { supabase } from '@/lib/supabase';

/**
 * Local partner offers. Backend table not yet created — TODO Sprint 4.4
 * (see ROADMAP.md). Currently always falls back to mocks; flipping USE_MOCK
 * doesn't help here until `partner_offers` table + edge fn ship.
 */
export function useLocalPartners(city: string | null) {
  return useQuery({
    queryKey: QK.localPartners(city),
    queryFn: async (): Promise<LocalPartner[]> => {
      if (USE_MOCK) return mockLocalPartners;

      // Backend not yet implemented — schema lives in ROADMAP §4.4
      // Once ready, swap to:
      //   const { data, error } = await supabase.from('partner_offers')...
      const { data } = await supabase
        .from('partner_offers' as never)
        .select('*')
        .eq('is_active', true);
      return (data as LocalPartner[]) ?? mockLocalPartners;
    },
    staleTime: 10 * 60_000,
  });
}
