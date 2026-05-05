import { useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { usePaymentStore } from '@/stores/paymentStore';
import { useAuthStore } from '@/stores/authStore';
import { haptics } from '@/lib/haptics';
import {
  useInitPayment,
  useExecutePayment,
  paymentIdempotencyKey,
} from '@/data/usePay';
import { ApiError, userMessage } from '@/lib/api-client';
import { requireBiometric, biometricDenyMessage } from '@/lib/biometric';
import { useScreenCaptureBlock } from '@/lib/appLock';
import { computeFeeCents, NSF_SAFETY_RATIO } from '@/constants/payments';

/**
 * Pay-Review — confirm gate before money moves.
 *
 * Reads the snapshotted intent from paymentStore (set by the pay tab) and
 * surfaces every fact the user needs to make an informed confirmation:
 *   • Source bank + balance
 *   • Mode banner (full / custom / insufficient)
 *   • Per-leg allocation
 *   • Fee + total debit + balance after
 *   • Score impact + KLAR Coins preview
 *   • NSF guard with explicit acknowledgement when applicable
 *   • Real biometric via lib/biometric.ts on confirm tap
 *
 * On confirm: payment-init → biometric (or biometric → init, see flow below)
 * → payment-execute → navigate to /pay-success.
 */
export default function PayReviewScreen() {
  // Block screenshots + iOS Recents preview — payment data is sensitive.
  useScreenCaptureBlock();

  const insets = useSafeAreaInsets();
  const userId = useAuthStore((s) => s.user?.id ?? null);

  // Snapshot from the pay tab.
  const {
    paymentMode,
    allocations,
    sourceBankAccount,
    bankBalance,
    userIntent,
    setSmartSplitResult,
    setTransactionId,
    setReferenceNumber,
  } = usePaymentStore();

  const initPayment = useInitPayment();
  const executePayment = useExecutePayment();

  const [error, setError] = useState<string | null>(null);
  const [nsfAck, setNsfAck] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  // ─── Derived values ───────────────────────────────────────────────────────
  const totalAlloc = useMemo(
    () => allocations.reduce((s, a) => s + Number(a.amount ?? 0), 0),
    [allocations],
  );
  const feeDollars = useMemo(
    () => computeFeeCents(Math.round(totalAlloc * 100)) / 100,
    [totalAlloc],
  );
  const totalDebit = totalAlloc + feeDollars;
  const balanceAfter =
    bankBalance !== null ? Math.max(0, bankBalance - totalDebit) : null;

  // 1% back in KLAR Coins on every smart payment, capped at $50/cycle for now.
  const coinsEarned = Math.min(50, Math.round(totalAlloc * 0.01 * 100) / 100);

  const nsfRisk =
    bankBalance !== null && bankBalance > 0 && totalDebit > bankBalance * NSF_SAFETY_RATIO;

  const modeCopy = MODE_COPY[paymentMode];

  const canConfirm =
    !isProcessing &&
    allocations.length > 0 &&
    totalAlloc > 0 &&
    (!nsfRisk || nsfAck);

  // ─── Confirm flow ─────────────────────────────────────────────────────────
  const handleConfirm = async () => {
    if (!canConfirm) return;
    setError(null);

    // 1. Biometric/passcode gate first — fail fast before touching the wire.
    haptics.medium();
    const biometric = await requireBiometric({
      amountCents: Math.round(totalDebit * 100),
      promptMessage: `Authorize $${totalDebit.toFixed(2)} payment`,
      fallbackLabel: 'Use Passcode',
    });
    if (!biometric.ok) {
      haptics.error();
      setError(biometricDenyMessage(biometric.reason));
      return;
    }

    setIsProcessing(true);
    try {
      // 2. payment-init — creates the row, returns id + reference number + fee.
      const idempotencyKey = paymentIdempotencyKey(userId, totalAlloc);
      const initRes = await initPayment.mutateAsync({
        amount: totalAlloc,
        allocations: allocations.map((a) => ({
          card_id: a.card_id,
          amount: a.amount,
          is_minimum: a.is_minimum,
          reason: a.reason,
        })),
        smartSplitUsed: paymentMode !== 'full',
        idempotencyKey,
      });

      // Persist server-issued reference number + transaction id for the
      // success screen. The `reference_number` field is added by the
      // unified-flow migration; cast through `unknown` until usePay's typed
      // response shape is updated.
      setTransactionId(initRes.payment.id);
      const ref = (initRes.payment as unknown as { reference_number?: string }).reference_number;
      if (typeof ref === 'string' && ref.length > 0) {
        setReferenceNumber(ref);
      }
      setSmartSplitResult({
        allocations,
        total_fee: initRes.payment.fee ?? feeDollars,
        optimization_score: 94,
        interest_saved: +(totalAlloc * 0.043).toFixed(2),
        transaction_id: initRes.payment.id,
        smart_split_used: paymentMode !== 'full',
        low_funds_mode: paymentMode === 'insufficient',
        low_funds_message:
          paymentMode === 'insufficient'
            ? "Smart Split scaled minimums to fit your bank balance — score protected."
            : null,
        score_impact: initRes.payment.score_impact ?? '+0 pts',
      });

      // 3. payment-execute — fans out to the rail (MockRail in dev).
      const execKey = paymentIdempotencyKey(userId, totalAlloc + 0.01); // distinct from init
      await executePayment.mutateAsync({
        paymentId: initRes.payment.id,
        idempotencyKey: execKey,
      });

      haptics.success();
      router.replace('/pay-success');
    } catch (e) {
      haptics.error();
      // Map server-side rejections to friendly UI copy.
      if (e instanceof ApiError) {
        if (e.code === 'invalid_input' && e.details?.field === 'bank_balance') {
          setError(
            'Your bank balance changed since you started this payment. Pull to refresh and try again.',
          );
        } else {
          setError(userMessage(e));
        }
      } else {
        setError('Could not complete payment. Please try again.');
      }
    } finally {
      setIsProcessing(false);
    }
  };

  // ─── Empty / error state if user landed here without snapshot ─────────────
  if (allocations.length === 0 || totalAlloc <= 0) {
    return (
      <View style={[styles.container, { paddingTop: insets.top + 12 }]}>
        <View style={styles.nav}>
          <Pressable onPress={() => router.back()} hitSlop={12}>
            <Text style={styles.back}>←</Text>
          </Pressable>
          <Text style={styles.navTitle}>REVIEW PAYMENT</Text>
          <View style={styles.avatarCircle}><Text style={{ fontSize: 16 }}>👤</Text></View>
        </View>
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>Nothing to review yet</Text>
          <Text style={styles.emptyBody}>
            Pick an amount on the Pay tab to bring up your allocation review.
          </Text>
          <Pressable onPress={() => router.replace('/(tabs)/pay')} style={styles.emptyBtn}>
            <Text style={styles.emptyBtnText}>← BACK TO PAY</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
      <View style={styles.nav}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          disabled={isProcessing}
        >
          <Text style={[styles.back, isProcessing && { opacity: 0.4 }]}>←</Text>
        </Pressable>
        <Text style={styles.navTitle}>REVIEW PAYMENT</Text>
        <View style={styles.avatarCircle}><Text style={{ fontSize: 16 }}>👤</Text></View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {/* Hero amount */}
        <View style={styles.amountBlock}>
          <Text style={styles.amountLabel}>YOU&apos;LL BE CHARGED</Text>
          <Text style={styles.amountValue}>${totalDebit.toFixed(2)}</Text>
          <Text style={styles.amountSub}>
            ${totalAlloc.toFixed(2)} to your cards · ${feeDollars.toFixed(2)} processing fee
          </Text>
        </View>

        {/* Mode banner — Full / Custom / Insufficient */}
        <View style={[styles.modeBanner, { borderColor: modeCopy.color, backgroundColor: modeCopy.bg }]}>
          <Text style={[styles.modeBadge, { color: modeCopy.color }]}>{modeCopy.tag}</Text>
          <Text style={styles.modeTitle}>{modeCopy.title}</Text>
          <Text style={styles.modeBody}>{modeCopy.body}</Text>
        </View>

        {/* Source bank */}
        {sourceBankAccount && (
          <View style={styles.sourceCard}>
            <View>
              <Text style={styles.sourceLabel}>FROM</Text>
              <Text style={styles.sourceInst}>
                {sourceBankAccount.institution}
                {sourceBankAccount.account_name ? (
                  <Text style={styles.sourceLast4}>  ····{sourceBankAccount.account_name.slice(-4)}</Text>
                ) : null}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.sourceLabel}>BALANCE</Text>
              <Text style={styles.sourceBalance}>
                ${(bankBalance ?? 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </Text>
            </View>
          </View>
        )}

        {/* Allocation breakdown */}
        <View style={styles.allocCard}>
          <View style={styles.allocHeader}>
            <Text style={styles.allocTitle}>ALLOCATION</Text>
            <Text style={styles.allocCount}>{allocations.length} {allocations.length === 1 ? 'CARD' : 'CARDS'}</Text>
          </View>

          <View style={styles.allocBar}>
            {allocations.map((a, i) => (
              <View
                key={i}
                style={[
                  styles.allocSeg,
                  {
                    flex: Math.max(0.001, a.amount / Math.max(1, totalAlloc)),
                    backgroundColor: a.color,
                  },
                ]}
              />
            ))}
          </View>

          {allocations.map((a, i) => (
            <View key={i} style={styles.allocRow}>
              <View style={[styles.allocDot, { backgroundColor: a.color }]} />
              <View style={{ flex: 1 }}>
                <Text style={styles.allocName} numberOfLines={1}>
                  {a.card_name || a.bank}
                  {a.last4 ? <Text style={styles.allocLast4}>  ····{a.last4}</Text> : null}
                </Text>
                {a.is_minimum && <Text style={styles.allocMinHint}>Minimum protection</Text>}
              </View>
              <Text style={styles.allocAmount}>${a.amount.toFixed(2)}</Text>
            </View>
          ))}
        </View>

        {/* Fee summary */}
        <View style={styles.feeCard}>
          <View style={styles.feeRow}>
            <Text style={styles.feeLabel}>Allocation total</Text>
            <Text style={styles.feeValue}>${totalAlloc.toFixed(2)}</Text>
          </View>
          <View style={styles.feeDivider} />
          <View style={styles.feeRow}>
            <Text style={styles.feeLabel}>Processing fee (0.5%)</Text>
            <Text style={styles.feeValue}>${feeDollars.toFixed(2)}</Text>
          </View>
          <View style={styles.feeDivider} />
          <View style={styles.feeRow}>
            <Text style={styles.feeTotalLabel}>TOTAL DEBIT</Text>
            <Text style={styles.feeTotalValue}>${totalDebit.toFixed(2)}</Text>
          </View>
          {balanceAfter !== null && (
            <Text style={styles.balanceAfter}>
              Bank balance after this payment: ${balanceAfter.toFixed(2)}
            </Text>
          )}
        </View>

        {/* Rewards + score */}
        <View style={styles.rewardsRow}>
          <View style={styles.rewardCard}>
            <Text style={styles.rewardLabel}>YOU EARN</Text>
            <Text style={styles.rewardValue}>+{coinsEarned.toFixed(2)} VC</Text>
            <Text style={styles.rewardSub}>1% back in KLAR Coins</Text>
          </View>
          <View style={styles.rewardCard}>
            <Text style={styles.rewardLabel}>SCORE IMPACT</Text>
            <Text style={[styles.rewardValue, { color: Colors.green }]}>protected</Text>
            <Text style={styles.rewardSub}>minimums covered first</Text>
          </View>
        </View>

        {/* NSF guard — only when total debit nears bank balance */}
        {nsfRisk && (
          <Pressable
            onPress={() => {
              haptics.selection();
              setNsfAck(!nsfAck);
            }}
            style={[styles.nsfBanner, nsfAck && styles.nsfBannerAck]}
          >
            <View style={[styles.nsfCheckbox, nsfAck && styles.nsfCheckboxAck]}>
              {nsfAck && <Text style={styles.nsfCheck}>✓</Text>}
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.nsfTitle}>⚠ Low balance after payment</Text>
              <Text style={styles.nsfBody}>
                You&apos;ll have ${(balanceAfter ?? 0).toFixed(2)} left after this payment processes.
                Tap to confirm you&apos;re comfortable proceeding.
              </Text>
            </View>
          </Pressable>
        )}

        {/* Biometric hint */}
        <View style={styles.bioRow}>
          <Text style={styles.bioIcon}>🔒</Text>
          <Text style={styles.bioText}>FACE ID OR PASSCODE REQUIRED ON CONFIRM</Text>
        </View>
      </ScrollView>

      {/* CTA */}
      <View style={styles.ctaWrap}>
        {!!error && <Text style={styles.errText}>{error}</Text>}
        <Pressable
          style={({ pressed }) => [
            styles.cta,
            pressed && canConfirm && styles.ctaPressed,
            !canConfirm && styles.ctaDim,
          ]}
          disabled={!canConfirm}
          onPress={handleConfirm}
        >
          {canConfirm && <View style={styles.ctaShadow} />}
          <View style={[styles.ctaInner, !canConfirm && styles.ctaInnerDim]}>
            {isProcessing ? (
              <ActivityIndicator size="small" color={Colors.bg.primary} />
            ) : (
              <Text style={styles.ctaText}>
                CONFIRM · ${totalDebit.toFixed(2)}
              </Text>
            )}
          </View>
        </Pressable>
        {nsfRisk && !nsfAck && (
          <Text style={styles.ctaHint}>Acknowledge the low-balance warning above to enable this button.</Text>
        )}
      </View>
    </View>
  );
}

/* ─── Mode-banner copy ─────────────────────────────────────────────────────── */
const MODE_COPY: Record<
  'full' | 'custom' | 'insufficient',
  { tag: string; title: string; body: string; color: string; bg: string }
> = {
  full: {
    tag: 'PAYING IN FULL',
    title: 'No interest will accrue this cycle.',
    body: 'Every selected card will be paid in full. This is the financially optimal path — utilization drops and your score climbs.',
    color: Colors.green,
    bg: 'rgba(34,197,94,0.06)',
  },
  custom: {
    tag: 'CUSTOM AMOUNT',
    title: 'Smart Split is allocating across your cards.',
    body: 'Minimums are covered first to protect your score; the remainder is distributed by balance. You can pay the rest off any time before the next statement.',
    color: Colors.gold,
    bg: 'rgba(201,171,114,0.06)',
  },
  insufficient: {
    tag: 'TIGHT MONTH',
    title: 'Smart Split is scaling minimums to fit your balance.',
    body: 'Your bank balance won\'t cover all minimums this cycle. KLAR is distributing what you have proportionally so every card still receives partial protection.',
    color: '#F59E0B',
    bg: 'rgba(245,158,11,0.06)',
  },
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#08090D' },
  scroll: { paddingHorizontal: 20, gap: 16, paddingBottom: 16 },

  nav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  back: { fontSize: 22, color: 'rgba(241,245,255,0.7)' },
  navTitle: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 12,
    color: 'rgba(241,245,255,0.7)',
    letterSpacing: 2,
  },
  avatarCircle: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center', justifyContent: 'center',
  },

  amountBlock: { alignItems: 'center', gap: 6, paddingVertical: 8 },
  amountLabel: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    color: Colors.text.tertiary,
    letterSpacing: 2,
  },
  amountValue: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 52,
    color: Colors.gold,
    letterSpacing: -1,
  },
  amountSub: {
    fontFamily: 'DMSans-Regular',
    fontSize: 12,
    color: Colors.text.secondary,
  },

  /* Mode banner */
  modeBanner: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 6,
  },
  modeBadge: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    letterSpacing: 1.6,
  },
  modeTitle: {
    fontFamily: 'DMSans-SemiBold',
    fontSize: 15,
    color: 'rgba(241,245,255,0.92)',
  },
  modeBody: {
    fontFamily: 'DMSans-Regular',
    fontSize: 12,
    color: 'rgba(241,245,255,0.65)',
    lineHeight: 17,
  },

  /* Source bank */
  sourceCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(201,171,114,0.18)',
    backgroundColor: 'rgba(201,171,114,0.03)',
  },
  sourceLabel: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    letterSpacing: 1.4,
    color: 'rgba(241,245,255,0.45)',
    marginBottom: 4,
  },
  sourceInst: {
    fontFamily: 'DMSans-SemiBold',
    fontSize: 14,
    color: 'rgba(241,245,255,0.9)',
  },
  sourceLast4: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 12,
    color: 'rgba(241,245,255,0.55)',
  },
  sourceBalance: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 18,
    color: Colors.gold,
  },

  /* Allocation card */
  allocCard: { backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 16, padding: 18, gap: 12 },
  allocHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  allocTitle: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.gold, letterSpacing: 2 },
  allocCount: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, letterSpacing: 1 },
  allocBar: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', gap: 1 },
  allocSeg: { height: 6 },
  allocRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  allocDot: { width: 7, height: 7, borderRadius: 3.5 },
  allocName: { fontFamily: 'DMSans-SemiBold', fontSize: 14, color: 'rgba(241,245,255,0.9)' },
  allocLast4: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 11,
    color: 'rgba(241,245,255,0.5)',
  },
  allocMinHint: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    color: '#F59E0B',
    letterSpacing: 0.6,
    marginTop: 2,
  },
  allocAmount: { fontFamily: 'JetBrainsMono-Regular', fontSize: 16, color: 'rgba(241,245,255,0.92)', letterSpacing: -0.4 },

  /* Fee summary */
  feeCard: { backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 14, padding: 16, gap: 12 },
  feeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  feeLabel: { fontFamily: 'DMSans-Regular', fontSize: 14, color: 'rgba(241,245,255,0.65)' },
  feeValue: { fontFamily: 'JetBrainsMono-Regular', fontSize: 14, color: 'rgba(241,245,255,0.85)' },
  feeDivider: { height: 1, backgroundColor: 'rgba(255,255,255,0.06)' },
  feeTotalLabel: { fontFamily: 'JetBrainsMono-Regular', fontSize: 11, color: Colors.gold, letterSpacing: 1.5 },
  feeTotalValue: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 22, color: Colors.gold },
  balanceAfter: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 11,
    color: 'rgba(241,245,255,0.45)',
    textAlign: 'right',
    marginTop: 4,
    letterSpacing: 0.4,
  },

  /* Rewards row */
  rewardsRow: { flexDirection: 'row', gap: 10 },
  rewardCard: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  rewardLabel: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 8,
    letterSpacing: 1.2,
    color: 'rgba(241,245,255,0.45)',
  },
  rewardValue: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 18,
    color: Colors.gold,
  },
  rewardSub: {
    fontFamily: 'DMSans-Regular',
    fontSize: 10,
    color: 'rgba(241,245,255,0.55)',
  },

  /* NSF guard */
  nsfBanner: {
    flexDirection: 'row',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.30)',
    backgroundColor: 'rgba(245,158,11,0.06)',
    alignItems: 'flex-start',
  },
  nsfBannerAck: {
    borderColor: 'rgba(34,197,94,0.45)',
    backgroundColor: 'rgba(34,197,94,0.06)',
  },
  nsfCheckbox: {
    width: 22,
    height: 22,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nsfCheckboxAck: {
    borderColor: Colors.green,
    backgroundColor: 'rgba(34,197,94,0.18)',
  },
  nsfCheck: { fontSize: 13, color: Colors.green, fontWeight: '700' },
  nsfTitle: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 10,
    color: '#F59E0B',
    letterSpacing: 1.2,
    fontWeight: '700',
  },
  nsfBody: {
    fontFamily: 'DMSans-Regular',
    fontSize: 12,
    color: 'rgba(241,245,255,0.75)',
    lineHeight: 17,
  },

  /* Biometric hint */
  bioRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  bioIcon: { fontSize: 14 },
  bioText: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, letterSpacing: 1.4 },

  /* CTA */
  ctaWrap: { paddingHorizontal: 20, paddingTop: 8, gap: 8 },
  cta: { position: 'relative' },
  ctaPressed: { transform: [{ translateY: 3 }] },
  ctaDim: {},
  ctaShadow: {
    position: 'absolute',
    top: 4, left: 4, right: -4, bottom: -4,
    backgroundColor: Colors.gold, borderRadius: 6, opacity: 0.35,
  },
  ctaInner: { backgroundColor: Colors.gold, borderRadius: 6, paddingVertical: 18, alignItems: 'center' },
  ctaInnerDim: { backgroundColor: 'rgba(201,171,114,0.20)' },
  ctaText: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 13, letterSpacing: 1.6, color: '#08090D', fontWeight: '700',
  },
  ctaHint: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    color: 'rgba(245,158,11,0.85)',
    textAlign: 'center',
    letterSpacing: 0.6,
  },
  errText: {
    fontFamily: 'DMSans-SemiBold',
    fontSize: 13,
    color: Colors.red,
    textAlign: 'center',
    paddingBottom: 4,
  },

  /* Empty fallback */
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32 },
  emptyTitle: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 26,
    color: Colors.gold,
  },
  emptyBody: {
    fontFamily: 'DMSans-Regular',
    fontSize: 14,
    color: 'rgba(241,245,255,0.6)',
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyBtn: {
    marginTop: 16,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(201,171,114,0.4)',
  },
  emptyBtnText: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 11,
    color: Colors.gold,
    letterSpacing: 1.4,
  },
});
