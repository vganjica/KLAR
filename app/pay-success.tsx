import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Animated, ScrollView, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { usePaymentStore, AggregateStatus } from '@/stores/paymentStore';
import { haptics } from '@/lib/haptics';
import { shareReceipt, ReceiptAllocation } from '@/lib/receipt';
import { useScreenCaptureBlock } from '@/lib/appLock';
import { BrandedIcon, IconName, IconTheme } from '@/components/ui/BrandedIcon';
import { GoldHaloBg } from '@/components/ui/GoldHaloBg';
import { Shimmer } from '@/components/ui/Shimmer';
import { LinearGradient } from 'expo-linear-gradient';

/**
 * Pay-success — outcome screen after payment-execute.
 *
 * Three render paths:
 *   • completed → green check, KLAR Coins reward, "Back to home"
 *   • partial   → amber banner with per-leg breakdown + retry CTA
 *   • failed    → red banner + "Try again"
 *
 * Closes PRODUCT_AUDIT.md tier 1.5 (silent partial failure) and tier 4.3
 * (working receipt). The reference number is the first thing the user sees
 * and stays visible at the top — that's the support-call lookup key.
 */
export default function PaySuccessScreen() {
  useScreenCaptureBlock();

  const insets = useSafeAreaInsets();
  const {
    smartSplitResult,
    referenceNumber,
    aggregateStatus,
    legStates,
    sourceBankAccount,
    paymentMode,
    clearSmartSplitResult,
    reset,
  } = usePaymentStore();

  const scale = useRef(new Animated.Value(0.5)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const glowPulse = useRef(new Animated.Value(0.2)).current;

  const [shareState, setShareState] = useState<'idle' | 'rendering' | 'error'>('idle');
  const [shareError, setShareError] = useState<string | null>(null);

  // Aggregate snapshot — favour the unified-flow store field; fall back to
  // smart-split-result (legacy) so this screen still renders on older builds.
  const aggregate: AggregateStatus = useMemo(() => {
    if (aggregateStatus !== 'idle') return aggregateStatus;
    if (!smartSplitResult) return 'completed';
    return smartSplitResult.transaction_id ? 'completed' : 'failed';
  }, [aggregateStatus, smartSplitResult]);

  const cfg = AGGREGATE_COPY[aggregate];

  const allocations = smartSplitResult?.allocations ?? [];
  const totalAlloc = allocations.reduce((s, a) => s + Number(a.amount ?? 0), 0);
  const fee = smartSplitResult?.total_fee ?? 0;
  const totalDebit = totalAlloc + fee;
  const cardCount = allocations.length;

  // 1% in KLAR Coins on full success (capped at $50).
  const coinsEarned = aggregate === 'completed'
    ? Math.min(50, Math.round(totalAlloc * 0.01 * 100) / 100)
    : 0;

  // Per-leg status — prefers the explicit legStates map over the smart-split
  // result's per-allocation status (which may be stale).
  const legByCardId = legStates;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, damping: 11, stiffness: 150 }),
      Animated.timing(opacity, { toValue: 1, duration: 500, useNativeDriver: true }),
    ]).start();

    Animated.loop(
      Animated.sequence([
        Animated.timing(glowPulse, { toValue: 1, duration: 1400, useNativeDriver: true }),
        Animated.timing(glowPulse, { toValue: 0.2, duration: 1400, useNativeDriver: true }),
      ]),
    ).start();

    haptics[aggregate === 'completed' ? 'success' : 'error']?.();
  }, [aggregate]);

  // ─── Share receipt ────────────────────────────────────────────────────────
  const handleShareReceipt = async () => {
    setShareState('rendering');
    setShareError(null);
    haptics.light();

    const receiptAllocations: ReceiptAllocation[] = allocations.map((a) => {
      const legStatus = legByCardId[a.card_id]?.status ?? 'confirmed';
      return {
        card_name: a.card_name || a.bank,
        bank: a.bank,
        last4: a.last4 || '',
        amount: Number(a.amount ?? 0),
        status: legStatus,
        failed_reason: legByCardId[a.card_id]?.failedReason ?? null,
      };
    });

    const result = await shareReceipt({
      payment: {
        reference_number: referenceNumber,
        mode: paymentMode,
        // aggregate is narrowed by the useMemo above to exclude 'idle' — safe to pass.
        aggregate_status: aggregate,
        total_amount: totalAlloc,
        fee,
        created_at: new Date().toISOString(),
        source_institution: sourceBankAccount?.institution ?? null,
        source_last4: sourceBankAccount?.account_name?.slice(-4) ?? null,
      },
      allocations: receiptAllocations,
    });

    if (result.ok) {
      setShareState('idle');
    } else {
      setShareState('error');
      setShareError(result.reason ?? 'Could not generate receipt.');
    }
  };

  const handleHome = () => {
    haptics.light();
    clearSmartSplitResult?.();
    reset();
    router.replace('/(tabs)');
  };

  const handleRetryFailed = () => {
    // For now: send the user back to the pay tab where they can re-attempt.
    // A dedicated payment-retry-init flow lands in a later sprint.
    haptics.medium();
    router.replace('/(tabs)/pay');
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom + 20 }]}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.termIcon}>⊞</Text>
          <Text style={styles.brand}>KLAR</Text>
        </View>
        <View style={styles.avatarCircle}>
          <Text style={{ fontSize: 16 }}>👤</Text>
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 18 }}>
        {/* Reference number — first thing the user sees */}
        {referenceNumber && (
          <View style={[styles.refBlock, { borderLeftColor: cfg.accent }]}>
            <Text style={styles.refLabel}>REFERENCE NUMBER</Text>
            <Text style={styles.refValue}>{referenceNumber}</Text>
            <Text style={styles.refHint}>Quote this for support — saves it on the receipt too.</Text>
          </View>
        )}

        {/* Status icon */}
        <View style={styles.checkSection}>
          <Animated.View
            style={[
              styles.glowRing,
              { opacity: glowPulse, backgroundColor: hexAlpha(cfg.accent, 0.10) },
            ]}
          />
          <Animated.View style={[styles.checkWrap, { transform: [{ scale }], opacity }]}>
            <View style={[styles.checkCircle, { borderColor: hexAlpha(cfg.accent, 0.4) }]}>
              <Text style={[styles.checkMark, { color: cfg.accent }]}>{cfg.icon}</Text>
            </View>
          </Animated.View>
        </View>

        {/* Title + subtitle */}
        <Animated.View style={[styles.titleBlock, { opacity }]}>
          <Text style={[styles.title, { color: cfg.accent }]}>{cfg.title}</Text>
          <Text style={styles.subtitle}>
            ${totalDebit.toFixed(2)} · {cardCount} {cardCount === 1 ? 'CARD' : 'CARDS'} · {cfg.subtitle}
          </Text>
        </Animated.View>

        {/* Status badges */}
        <Animated.View style={[styles.badgeRow, { opacity }]}>
          <StatusBadge label={`${countLegs(legByCardId, 'confirmed') || cardCount} CARDS PAID`} iconName="card" iconTheme="blue" />
          {aggregate === 'completed' && <StatusBadge label="SCORE PROTECTED" iconName="shield" iconTheme="green" />}
          {aggregate === 'partial' && <StatusBadge label={`${countLegs(legByCardId, 'failed') + countLegs(legByCardId, 'timeout')} NEEDS RETRY`} iconName="bell" iconTheme="amber" tone="amber" />}
          {aggregate === 'failed' && <StatusBadge label="RETRY REQUIRED" iconName="bell" iconTheme="red" tone="red" />}
        </Animated.View>

        {/* Per-leg breakdown — surfaces partial outcomes loudly */}
        {(aggregate === 'partial' || aggregate === 'failed') && allocations.length > 0 && (
          <Animated.View style={[styles.legBreakdown, { opacity, borderColor: hexAlpha(cfg.accent, 0.30) }]}>
            <Text style={styles.legBreakdownTitle}>PER-LEG STATUS</Text>
            {allocations.map((a) => {
              const ls = legByCardId[a.card_id];
              const status = ls?.status ?? 'pending';
              const isOk = status === 'confirmed';
              const isBad = status === 'failed' || status === 'timeout';
              const dotColor = isOk ? Colors.green : isBad ? Colors.red : '#637DFF';
              return (
                <View key={a.card_id} style={styles.legRow}>
                  <View style={[styles.legDot, { backgroundColor: dotColor }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.legName} numberOfLines={1}>
                      {a.card_name || a.bank}
                      {a.last4 ? <Text style={styles.legLast4}>  ····{a.last4}</Text> : null}
                    </Text>
                    {ls?.failedReason && (
                      <Text style={styles.legFailReason}>{ls.failedReason}</Text>
                    )}
                  </View>
                  <Text style={[styles.legAmount, { color: dotColor }]}>${Number(a.amount).toFixed(2)}</Text>
                  <Text style={[styles.legStatus, { color: dotColor }]}>{status.toUpperCase()}</Text>
                </View>
              );
            })}
          </Animated.View>
        )}

        {/* Rewards card — only on full success. Halo + shimmer = climax moment. */}
        {aggregate === 'completed' && (
          <Animated.View style={[styles.rewardsWrap, { opacity }]}>
            <GoldHaloBg size={320} intensity={0.85} />
            <View style={styles.rewardsCard}>
              <LinearGradient
                colors={['rgba(232,203,148,0.22)', 'rgba(201,171,114,0.06)', 'rgba(40,28,12,0.20)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <Shimmer interval={4200} duration={1400} delay={600} />
              <View style={styles.rewardsContent}>
                <Text style={styles.rewardsLabel}>EARNED</Text>
                <Text style={styles.rewardsAmount}>+{coinsEarned.toFixed(2)} KLAR Coins</Text>
              </View>
              <View style={styles.rewardsCoinChip}>
                <LinearGradient
                  colors={['#F5DDA8', '#DCBE7E', '#C9AB72']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 0, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <Text style={styles.rewardsCoinChipText}>K</Text>
              </View>
            </View>
          </Animated.View>
        )}
      </ScrollView>

      {/* CTAs */}
      <Animated.View style={[styles.ctaWrap, { opacity }]}>
        {!!shareError && <Text style={styles.errText}>{shareError}</Text>}

        {aggregate === 'partial' || aggregate === 'failed' ? (
          <Pressable
            style={({ pressed }) => [styles.cta, pressed && styles.ctaPressed]}
            onPress={handleRetryFailed}
          >
            <View style={styles.ctaShadow} />
            <View style={[styles.ctaInner, { backgroundColor: cfg.accent }]}>
              <Text style={styles.ctaText}>{aggregate === 'partial' ? 'RETRY FAILED LEGS' : 'TRY AGAIN'}</Text>
            </View>
          </Pressable>
        ) : (
          <Pressable
            style={({ pressed }) => [styles.cta, pressed && styles.ctaPressed]}
            onPress={handleHome}
          >
            <View style={styles.ctaShadow} />
            <View style={styles.ctaInner}>
              <Text style={styles.ctaText}>BACK TO HOME</Text>
            </View>
          </Pressable>
        )}

        <Pressable
          style={styles.receiptBtn}
          onPress={handleShareReceipt}
          disabled={shareState === 'rendering'}
        >
          {shareState === 'rendering' ? (
            <ActivityIndicator size="small" color={Colors.text.secondary} />
          ) : (
            <>
              <Text style={styles.receiptIcon}>🧾</Text>
              <Text style={styles.receiptText}>SHARE RECEIPT (PDF)</Text>
            </>
          )}
        </Pressable>
      </Animated.View>
    </View>
  );
}

/* ─── helpers ─────────────────────────────────────────────────────────────── */

function StatusBadge({ label, iconName, iconTheme, tone = 'gray' }: {
  label: string;
  iconName: IconName;
  iconTheme: IconTheme;
  tone?: 'gray' | 'amber' | 'red';
}) {
  const color =
    tone === 'amber' ? '#F59E0B' :
    tone === 'red' ? Colors.red : 'rgba(241,245,255,0.85)';
  const bg =
    tone === 'amber' ? 'rgba(245,158,11,0.10)' :
    tone === 'red' ? 'rgba(244,63,94,0.10)' : 'rgba(255,255,255,0.04)';
  const border =
    tone === 'amber' ? 'rgba(245,158,11,0.25)' :
    tone === 'red' ? 'rgba(244,63,94,0.25)' : 'rgba(255,255,255,0.08)';
  return (
    <View style={[styles.statusBadge, { backgroundColor: bg, borderColor: border }]}>
      <BrandedIcon name={iconName} theme={iconTheme} size={28} />
      <Text style={[styles.statusText, { color }]}>{label}</Text>
    </View>
  );
}

function countLegs(legs: Record<string, { status: string }>, want: string): number {
  return Object.values(legs).filter((l) => l.status === want).length;
}

function hexAlpha(_color: string, alpha: number): string {
  // Minimal helper — accepts any string and produces a CSS rgba(...) for our
  // hex inputs. For rgb(...) inputs it would need parsing; we only feed it
  // tokens from `cfg.accent` which are #RRGGBB.
  if (_color.startsWith('#') && _color.length === 7) {
    const r = parseInt(_color.slice(1, 3), 16);
    const g = parseInt(_color.slice(3, 5), 16);
    const b = parseInt(_color.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  return `rgba(34,197,94,${alpha})`;
}

const AGGREGATE_COPY: Record<
  AggregateStatus,
  { title: string; subtitle: string; icon: string; accent: string }
> = {
  completed: {
    title: 'Payment Sent',
    subtitle: 'CONFIRMED',
    icon: '✓',
    accent: '#22C55E',
  },
  partial: {
    title: 'Partial Success',
    subtitle: 'SOME LEGS NEED RETRY',
    icon: '!',
    accent: '#F59E0B',
  },
  failed: {
    title: 'Payment Failed',
    subtitle: 'NO MONEY MOVED',
    icon: '✗',
    accent: '#F43F5E',
  },
  processing: {
    title: 'Processing…',
    subtitle: 'WAITING FOR CONFIRMATION',
    icon: '⟳',
    accent: '#637DFF',
  },
  idle: {
    title: 'Payment Sent',
    subtitle: 'CONFIRMED',
    icon: '✓',
    accent: '#22C55E',
  },
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#08090D', paddingHorizontal: 20, gap: 14 },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  termIcon: { fontSize: 14, color: Colors.gold },
  brand: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 18, color: Colors.gold, letterSpacing: 1 },
  avatarCircle: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center', justifyContent: 'center',
  },

  /* Reference number block — first impression on the screen */
  refBlock: {
    backgroundColor: 'rgba(201,171,114,0.06)',
    borderLeftWidth: 3,
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 4,
  },
  refLabel: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    letterSpacing: 1.6,
    color: 'rgba(241,245,255,0.5)',
  },
  refValue: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 18,
    color: Colors.gold,
    letterSpacing: 1.5,
    fontWeight: '700',
  },
  refHint: {
    fontFamily: 'DMSans-Regular',
    fontSize: 10,
    color: 'rgba(241,245,255,0.45)',
  },

  /* Status icon */
  checkSection: { alignItems: 'center', justifyContent: 'center', height: 130 },
  glowRing: { position: 'absolute', width: 160, height: 160, borderRadius: 80 },
  checkWrap: { alignItems: 'center' },
  checkCircle: {
    width: 100, height: 100, borderRadius: 50,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 2,
    alignItems: 'center', justifyContent: 'center',
  },
  checkMark: { fontSize: 38 },

  titleBlock: { alignItems: 'center', gap: 6 },
  title: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 36 },
  subtitle: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 10,
    color: Colors.text.tertiary,
    letterSpacing: 1.5,
  },

  /* Status badges */
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
  },
  statusText: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 10,
    letterSpacing: 1,
  },

  /* Per-leg breakdown for partial / failed */
  legBreakdown: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 10,
  },
  legBreakdownTitle: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    letterSpacing: 1.6,
    color: 'rgba(241,245,255,0.5)',
  },
  legRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  legDot: { width: 7, height: 7, borderRadius: 3.5 },
  legName: { fontFamily: 'DMSans-SemiBold', fontSize: 13, color: 'rgba(241,245,255,0.9)' },
  legLast4: { fontFamily: 'JetBrainsMono-Regular', fontSize: 10, color: 'rgba(241,245,255,0.5)' },
  legFailReason: {
    fontFamily: 'DMSans-Regular',
    fontSize: 10,
    color: Colors.red,
    marginTop: 2,
  },
  legAmount: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 13,
    minWidth: 56,
    textAlign: 'right',
  },
  legStatus: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 8,
    letterSpacing: 1,
    minWidth: 60,
    textAlign: 'right',
  },

  /* Rewards card — climax moment with halo + shimmer */
  rewardsWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
  },
  rewardsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(201,171,114,0.4)',
    overflow: 'hidden',
    shadowColor: Colors.gold,
    shadowOpacity: 0.45,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 8,
  },
  rewardsContent: { gap: 4, flex: 1 },
  rewardsLabel: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    color: Colors.gold,
    letterSpacing: 2,
  },
  rewardsAmount: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 22,
    color: Colors.gold,
    lineHeight: 28,
  },
  rewardsCoinChip: {
    width: 44, height: 44, borderRadius: 22,
    alignItems: 'center', justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: Colors.gold,
    shadowOpacity: 0.6,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  rewardsCoinChipText: {
    fontFamily: 'DMSans-Bold',
    fontSize: 18,
    color: '#06080E',
    zIndex: 2,
  },

  /* CTA */
  ctaWrap: { gap: 12, paddingTop: 4 },
  cta: { position: 'relative' },
  ctaPressed: { transform: [{ translateY: 3 }] },
  ctaShadow: {
    position: 'absolute',
    top: 4, left: 4, right: -4, bottom: -4,
    backgroundColor: Colors.gold, borderRadius: 6, opacity: 0.35,
  },
  ctaInner: {
    backgroundColor: Colors.gold,
    borderRadius: 6,
    paddingVertical: 18,
    alignItems: 'center',
  },
  ctaText: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 13,
    letterSpacing: 2,
    color: '#08090D',
    fontWeight: '700',
  },

  receiptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  receiptIcon: { fontSize: 16 },
  receiptText: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 10,
    color: Colors.text.secondary,
    letterSpacing: 1.5,
  },

  errText: {
    fontFamily: 'DMSans-Bold',
    fontSize: 12,
    color: Colors.red,
    textAlign: 'center',
  },
});
