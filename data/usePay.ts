import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/authStore';
import { initPayment, executePayment, PaymentAllocationInput, PaymentExecuteResult } from '@/lib/api';
import { QK } from './queryKeys';

interface InitArgs {
  amount: number;
  allocations: PaymentAllocationInput[];
  sourceAccountId?: string;
  smartSplitUsed?: boolean;
  idempotencyKey: string;
}

export function useInitPayment() {
  return useMutation({
    mutationFn: (args: InitArgs) =>
      initPayment(args.amount, args.allocations, {
        sourceAccountId: args.sourceAccountId,
        smartSplitUsed: args.smartSplitUsed,
        idempotencyKey: args.idempotencyKey,
      }),
  });
}

export function useExecutePayment() {
  const qc = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id ?? null);

  return useMutation<PaymentExecuteResult, Error, { paymentId: string; idempotencyKey: string }>({
    mutationFn: ({ paymentId, idempotencyKey }) => executePayment(paymentId, idempotencyKey),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK.homeDashboard(userId) });
      qc.invalidateQueries({ queryKey: QK.cards(userId) });
      qc.invalidateQueries({ queryKey: QK.velocoinsBalance(userId) });
    },
  });
}

/** Bind one idempotency key to a (userId, amount, minute) so retries collapse. */
export function paymentIdempotencyKey(userId: string | null, amount: number): string {
  const minute = Math.floor(Date.now() / 60_000);
  return `pay_${userId ?? 'anon'}_${amount}_${minute}`;
}
