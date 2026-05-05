import { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { usePaymentStore } from '@/stores/paymentStore';
import { haptics } from '@/lib/haptics';
import { BankLogo } from '@/components/ui/BankLogo';
import { SourceBankCard } from '@/components/SourceBankCard';
import { AmountSlider, SliderMarker } from '@/components/AmountSlider';
import { useHomeDashboard } from '@/data/useHomeDashboard';
import { useCreditScore } from '@/data/useCreditScore';
import { deriveDashboardViewModel } from '@/data/dashboardViewModel';
import { derivePaymentMode, shouldShowAllocationPreview, PaymentMode } from '@/data/paymentMode';
import { useScreenCaptureBlock } from '@/lib/appLock';
import { computeFeeCents, NSF_SAFETY_RATIO } from '@/constants/payments';

/**
 * Pay tab — unified flow.
 *
 * Default action is Pay-In-Full (sum of statement balances). The slider lets
 * the user drop below total to a custom amount; the allocation preview only
 * appears when they do. If their bank can't cover their intent, the screen
 * flips to Insufficient mode and Smart Split takes over silently.
 *
 * This screen never calls payment-init. It snapshots intent to the store
 * and routes to /pay-review, which handles biometric + the actual init call.
 */
export default function PayScreen() {
  // Block screenshots + iOS Recents preview while the user reviews balances.
  useScreenCaptureBlock();

  const insets = useSafeAreaInsets();
  const { data: dashboard, refetch: refetchDashboard, isFetching, isLoading, error: dashboardError } = useHomeDashboard();
  const { data: creditScoreData } = useCreditScore();

  const setStoreSelectedCards = usePaymentStore((s) => s.setSelectedCards);
  const setStoreAllocations = usePaymentStore((s) => s.setAllocations);
  const setStoreSourceBank = usePaymentStore((s) => s.setSourceBankAccount);
  const setStoreBankBalance = usePaymentStore((s) => s.setBankBalance);
  const setStoreTotals = usePaymentStore((s) => s.setTotals);
  const setStoreUserIntent = usePaymentStore((s) => s.setUserIntent);
  const setStorePaymentMode = usePaymentStore((s) => s.setPaymentMode);

  const vm = useMemo(
    () => deriveDashboardViewModel(dashboard, creditScoreData?.score ?? null, null),
    [dashboard, creditScoreData?.score],
  );
  const cards = vm.cards;
  const credit_score = creditScoreData?.score ?? 0;

  // ─── Source bank account ────────────────────────────────────────────────────
  // For now we pick the first connected chequing account. When users can have
  // multiple, this becomes a picker — `pay-card-select.tsx` already exists for
  // that route.
  const sourceBank = useMemo(() => {
    const accounts = dashboard?.bank_accounts ?? [];
    return accounts.find((a) => a.account_type === 'chequing') ?? accounts[0] ?? null;
  }, [dashboard?.bank_accounts]);
  // Prefer `available` (post-pending) for NSF math; fall back to `balance`.
  const bankBalance = sourceBank
    ? Number(sourceBank.available ?? sourceBank.balance ?? 0)
    : null;

  // ─── Card selection ─────────────────────────────────────────────────────────
  const [selected, setSelected] = useState<string[]>(() => cards.map((c) => c.id));

  // Reset selection when cards list changes (e.g., bank reconnect adds a card).
  useEffect(() => {
    setSelected((prev) => {
      const valid = prev.filter((id) => cards.some((c) => c.id === id));
      // If selection became empty after a refresh, default to all cards.
      return valid.length === 0 ? cards.map((c) => c.id) : valid;
    });
  }, [cards.length]);

  const selectedCards = useMemo(
    () => cards.filter((c) => selected.includes(c.id)),
    [cards, selected],
  );

  // Totals from the *selected* subset.
  const totalStatement = useMemo(
    () => selectedCards.reduce((s, c) => s + c.balance, 0),
    [selectedCards],
  );
  const totalMinimum = useMemo(
    () => selectedCards.reduce((s, c) => s + c.min, 0),
    [selectedCards],
  );

  // ─── User intent (defaults to Pay-In-Full) ─────────────────────────────────
  const [userIntent, setUserIntent] = useState<number>(totalStatement);
  const [touchedSlider, setTouchedSlider] = useState(false);

  // Reset to Pay-In-Full whenever the selection or totals change, unless the
  // user has explicitly moved the slider this session.
  useEffect(() => {
    if (!touchedSlider) setUserIntent(totalStatement);
  }, [totalStatement, touchedSlider]);

  // Worst-case fee — passed into mode derivation so NSF math is conservative.
  const inputFeeDollars = computeFeeCents(Math.round(userIntent * 100)) / 100;

  // Mode + allocation — single source of truth for the rest of the screen.
  const modeResult = useMemo(
    () =>
      derivePaymentMode({
        bankBalance: bankBalance ?? 0,
        totalStatement,
        totalMinimum,
        userAmount: userIntent,
        cards: selectedCards,
        fee: inputFeeDollars,
      }),
    [bankBalance, totalStatement, totalMinimum, userIntent, selectedCards, inputFeeDollars],
  );

  // Display fee — based on what actually moves (effectiveAmount), not slider intent.
  // Prevents the "$0.00 + $12.20 fee" bug when funds are insufficient.
  const feeDollars = computeFeeCents(Math.round(modeResult.effectiveAmount * 100)) / 100;

  // ─── NSF + insufficient-funds banner state ─────────────────────────────────
  const totalDebit = modeResult.totalDebit;
  const nsfRisk =
    bankBalance !== null && bankBalance > 0 && totalDebit > bankBalance * NSF_SAFETY_RATIO;
  const insufficient = modeResult.mode === 'insufficient';

  // ─── Slider markers ────────────────────────────────────────────────────────
  const markers: SliderMarker[] = useMemo(() => {
    const m: SliderMarker[] = [];
    if (totalMinimum > 0 && totalMinimum < totalStatement) {
      m.push({ valueCents: Math.round(totalMinimum * 100), label: 'MIN', tone: 'amber' });
    }
    if (totalStatement > 0) {
      m.push({ valueCents: Math.round(totalStatement * 100), label: 'STATEMENT', tone: 'gold' });
    }
    if (bankBalance && bankBalance > 0 && bankBalance - inputFeeDollars < totalStatement) {
      m.push({
        valueCents: Math.round(Math.max(0, bankBalance - inputFeeDollars) * 100),
        label: 'BANK',
        tone: 'red',
      });
    }
    return m;
  }, [totalMinimum, totalStatement, bankBalance, inputFeeDollars]);

  // Warning when user unchecks a card whose minimum is due in ≤3 days.
  // We surface, never block — users own their money.
  const [dueWarning, setDueWarning] = useState<string | null>(null);

  const isImminentDue = (dueText: string | null | undefined): boolean => {
    if (!dueText) return false;
    const m = dueText.match(/(\d+)\s*day/i);
    if (!m) return false;
    const days = parseInt(m[1], 10);
    return Number.isFinite(days) && days <= 3;
  };

  // ─── Toggle a card in/out of the selection ────────────────────────────────
  const toggleBill = (id: string) => {
    haptics.selection();
    setTouchedSlider(false); // re-default to full when selection changes
    setSelected((prev) => {
      const isCurrentlySelected = prev.includes(id);
      if (isCurrentlySelected) {
        const card = cards.find((c) => c.id === id);
        if (card && isImminentDue(card.due)) {
          setDueWarning(`${card.name} minimum is due soon — unchecking puts your score at risk.`);
        } else {
          setDueWarning(null);
        }
        return prev.filter((b) => b !== id);
      }
      setDueWarning(null);
      return [...prev, id];
    });
  };

  // ─── Hero "Pay in Full" CTA — quick-set userIntent to totalStatement ──────
  const handlePayInFull = () => {
    haptics.medium();
    setTouchedSlider(false);
    setUserIntent(totalStatement);
  };

  // ─── Continue → review screen ─────────────────────────────────────────────
  // Production gates: card selected, intent > 0, bank connected, not navigating.
  const [isNavigating, setIsNavigating] = useState(false);
  const canContinue =
    !isNavigating &&
    selectedCards.length > 0 &&
    modeResult.effectiveAmount > 0 &&
    sourceBank !== null;

  const handleContinue = () => {
    if (!canContinue) return;
    setIsNavigating(true); // prevent double-tap → double push
    haptics.medium();

    // Snapshot for the review screen. Both legacy and unified shapes so the
    // downstream review screen can read either while we migrate.
    if (sourceBank) {
      setStoreSourceBank({
        id: sourceBank.id,
        institution: sourceBank.bank_brand ?? 'Bank',
        account_name: sourceBank.account_name ?? null,
        balance_current: bankBalance,
      });
    }
    setStoreBankBalance(bankBalance);
    setStoreTotals({ totalStatement, totalMinimum });
    setStoreUserIntent(modeResult.effectiveAmount);
    setStorePaymentMode(modeResult.mode);
    setStoreSelectedCards(
      selectedCards.map(
        (c) =>
          ({
            id: c.id,
            bank_brand: c.bank,
            card_name: c.name,
            last4: c.last4,
            balance: c.balance,
            min_payment: c.min,
            due_date: null,
            apr: null,
            user_id: '',
            created_at: null,
            updated_at: null,
          } as any),
      ),
    );
    setStoreAllocations(
      modeResult.allocations.map((a) => {
        const card = selectedCards.find((c) => c.id === a.id);
        return {
          card_id: a.id,
          bank: card?.bank ?? a.label,
          card_name: card?.name ?? '',
          last4: card?.last4 ?? '',
          amount: a.amount,
          is_minimum: card ? a.amount <= card.min : false,
          reason: card && a.amount <= card.min ? 'Min protection' : 'Balance optimization',
          color: a.color,
        };
      }),
    );

    router.push('/pay-review');
    // Reset after a short delay so a back-nav lets them tap Continue again.
    setTimeout(() => setIsNavigating(false), 800);
  };

  // ─── Render ────────────────────────────────────────────────────────────────

  // Loading — first paint while data fetches. Prevents flash-of-broken-state.
  if (isLoading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }, styles.centered]}>
        <ActivityIndicator size="large" color={Colors.gold} />
        <Text style={styles.centeredHint}>Loading your accounts…</Text>
      </View>
    );
  }

  // Error — Supabase or network failure. User-actionable copy + retry.
  if (dashboardError) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }, styles.centered]}>
        <Text style={styles.centeredTitle}>Couldn't load your accounts</Text>
        <Text style={styles.centeredHint}>
          We couldn't reach our servers. Check your connection and try again.
        </Text>
        <Pressable onPress={() => refetchDashboard()} style={styles.retryBtn}>
          <Text style={styles.retryBtnText}>RETRY</Text>
        </Pressable>
      </View>
    );
  }

  // No bank — clean empty state. Pay flow is impossible without a source.
  if (!sourceBank) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={styles.termIcon}>⊞</Text>
            <Text style={styles.brand}>KLAR PAY</Text>
          </View>
        </View>
        <View style={styles.centered}>
          <Text style={styles.centeredTitle}>Connect a bank to begin</Text>
          <Text style={styles.centeredHint}>
            KLAR pays your credit cards from a Canadian chequing account. Connect one
            to see your statement balances and start saving.
          </Text>
          <Pressable
            onPress={() => router.push('/(auth)/bank-detection' as any)}
            style={styles.retryBtn}
          >
            <Text style={styles.retryBtnText}>CONNECT BANK</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.termIcon}>⊞</Text>
          <Text style={styles.brand}>KLAR PAY</Text>
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {/* Source bank — what the money is coming FROM */}
        <SourceBankCard
          institution={sourceBank?.bank_brand ?? 'No bank connected'}
          accountLast4={sourceBank?.last4 ?? null}
          balanceCents={bankBalance !== null ? Math.round(bankBalance * 100) : null}
          lastFetchedAt={sourceBank?.updated_at ?? null}
          refreshing={isFetching}
          onRefresh={() => refetchDashboard()}
        />

        {/* Hero "Pay in Full" CTA — the encouraged path */}
        {totalStatement > 0 && (
          <Pressable
            onPress={handlePayInFull}
            disabled={modeResult.mode === 'full' || insufficient}
            style={({ pressed }) => [
              styles.heroBtn,
              modeResult.mode === 'full' && styles.heroBtnActive,
              insufficient && styles.heroBtnDim,
              pressed && !insufficient && styles.heroPressed,
            ]}
          >
            <View style={styles.heroLeft}>
              <Text style={styles.heroLabel}>
                {modeResult.mode === 'full' ? '✓ PAYING IN FULL' : 'PAY IN FULL'}
              </Text>
              <Text style={styles.heroSub}>
                {insufficient
                  ? "Bank can't cover full statement — Smart Split active below"
                  : 'Clear every statement balance · no interest accrues'}
              </Text>
            </View>
            <Text style={[styles.heroAmount, insufficient && styles.heroAmountDim]}>
              ${totalStatement.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </Text>
          </Pressable>
        )}

        {/* Custom amount slider */}
        {totalStatement > 0 && (
          <View style={styles.sliderBlock}>
            <View style={styles.sliderHeader}>
              <Text style={styles.sliderTitle}>OR PAY A CUSTOM AMOUNT</Text>
              <ModeBadge mode={modeResult.mode} />
            </View>
            <AmountSlider
              valueCents={Math.round(userIntent * 100)}
              minCents={0}
              maxCents={Math.round(totalStatement * 100)}
              markers={markers}
              onChange={(cents) => {
                setTouchedSlider(true);
                setUserIntent(cents / 100);
              }}
            />
            <Text style={styles.sliderReason}>{modeResult.reason}</Text>
          </View>
        )}

        {/* Allocation preview — only when not in Pay-In-Full */}
        {shouldShowAllocationPreview(modeResult.mode) && modeResult.allocations.length > 0 && (
          <View style={styles.splitCard}>
            <View style={styles.splitHeader}>
              <View style={styles.splitTitleBlock}>
                <Text style={styles.splitTitle}>SMART SPLIT™{'\n'}ALLOCATION</Text>
                <Text style={styles.splitDesc}>Minimums covered first · score protected</Text>
              </View>
              <View style={styles.scoreBadge}>
                <Svg width={12} height={12} viewBox="0 0 24 24" fill="none">
                  <Path
                    d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z"
                    fill={Colors.green}
                    stroke={Colors.green}
                    strokeWidth={1.5}
                    strokeLinejoin="round"
                  />
                  <Path
                    d="M8 12l3 3 5-6"
                    stroke="#FFFFFF"
                    strokeWidth={2.4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
                <Text style={styles.scoreBadgeText}>
                  Score {credit_score ? `stays at ${credit_score}` : 'protected'}
                </Text>
              </View>
            </View>

            <View style={styles.allocBar}>
              {modeResult.allocations.map((a) => (
                <View
                  key={a.id}
                  style={[styles.allocSeg, { flex: Math.max(0.001, a.pct), backgroundColor: a.color }]}
                />
              ))}
            </View>
            <View style={styles.allocLegend}>
              {modeResult.allocations.map((a) => (
                <View key={a.id} style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: a.color }]} />
                  <Text style={styles.legendText}>
                    {a.label.toUpperCase()}
                    {'\n'}
                    {a.pct.toFixed(1)}%
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* NSF risk banner — appears when totalDebit > 95% of bank balance */}
        {nsfRisk && (
          <View style={styles.nsfBanner}>
            <Text style={styles.nsfTitle}>⚠ LOW BANK BALANCE AFTER PAYMENT</Text>
            <Text style={styles.nsfBody}>
              You'll have $
              {Math.max(0, (bankBalance ?? 0) - totalDebit).toLocaleString('en-CA', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}{' '}
              left in your account after this payment. Confirm on the next screen.
            </Text>
          </View>
        )}

        {/* Bills list — toggleable */}
        <View style={styles.section}>
          <View style={styles.sectionAccent} />
          <Text style={styles.sectionLabel}>SELECT BILLS TO PAY</Text>
          {cards.length > 0 && (
            <Text style={styles.sectionCount}>
              {selected.length}/{cards.length} SELECTED
            </Text>
          )}
        </View>

        {/* Due-date warning banner — shows when user unchecks a near-due card */}
        {dueWarning && (
          <View style={styles.dueWarn}>
            <Text style={styles.dueWarnIcon}>⚠</Text>
            <Text style={styles.dueWarnText}>{dueWarning}</Text>
            <Pressable hitSlop={8} onPress={() => setDueWarning(null)}>
              <Text style={styles.dueWarnDismiss}>×</Text>
            </Pressable>
          </View>
        )}

        {cards.length === 0 && (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No cards yet</Text>
            <Text style={styles.emptySub}>Connect your bank to see and pay your bills.</Text>
          </View>
        )}

        {cards.map((c) => {
          const isSel = selected.includes(c.id);
          return (
            <Pressable
              key={c.id}
              style={[styles.billRow, isSel && styles.billRowSelected]}
              onPress={() => toggleBill(c.id)}
            >
              <BankLogo
                bankId={c.bankId ?? undefined}
                color={c.bankColor}
                label={c.bank}
                size={42}
              />
              <View style={styles.billInfo}>
                <Text style={styles.billName}>{c.name}</Text>
                <View
                  style={[
                    styles.duePill,
                    {
                      backgroundColor: isSel
                        ? 'rgba(201,171,114,0.2)'
                        : 'rgba(255,255,255,0.06)',
                    },
                  ]}
                >
                  <Text style={[styles.dueText, isSel && { color: Colors.gold }]}>Due {c.due}</Text>
                </View>
              </View>
              <View style={styles.billAmounts}>
                <Text
                  style={[
                    styles.billBalance,
                    { color: isSel ? Colors.gold : 'rgba(241,245,255,0.55)' },
                  ]}
                >
                  ${c.balance.toFixed(2)}
                </Text>
                <Text style={styles.billSub}>STATEMENT BAL</Text>
              </View>
              <View style={[styles.checkbox, isSel && styles.checkboxOn]}>
                {isSel && (
                  <Svg width={12} height={12} viewBox="0 0 24 24" fill="none">
                    <Path
                      d="M5 12.5l4.5 4.5L19 7"
                      stroke="#06080E"
                      strokeWidth={3}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </Svg>
                )}
              </View>
            </Pressable>
          );
        })}

        {/* Total summary */}
        {selectedCards.length > 0 && (
          <View style={styles.totalRow}>
            <View style={styles.totalLeft}>
              <Text style={styles.totalIcon}>📋</Text>
              <Text style={styles.totalLabel}>
                Paying {selectedCards.length} bill{selectedCards.length === 1 ? '' : 's'}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.totalAmount}>
                $
                {modeResult.effectiveAmount.toLocaleString('en-CA', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </Text>
              {feeDollars > 0 && (
                <Text style={styles.totalFee}>
                  + ${feeDollars.toFixed(2)} fee
                </Text>
              )}
            </View>
          </View>
        )}
      </ScrollView>

      <View style={[styles.ctaWrap, { paddingBottom: insets.bottom + 16 }]}>
        <Pressable
          style={({ pressed }) => [
            styles.cta,
            pressed && canContinue && styles.ctaPressed,
            !canContinue && styles.ctaDim,
          ]}
          onPress={handleContinue}
          disabled={!canContinue}
        >
          {canContinue && <View style={styles.ctaShadow} />}
          <View style={[styles.ctaInner, !canContinue && styles.ctaInnerDim]}>
            <Text style={styles.ctaText}>REVIEW & CONFIRM →</Text>
          </View>
        </Pressable>
        <Pressable
          onPress={() => router.push('/pay-card-select')}
          style={styles.changeCards}
        >
          <Text style={styles.changeCardsText}>⚙ CHANGE SOURCE ACCOUNT</Text>
        </Pressable>
        <Text style={styles.ctaFooter}>
          PAYMENT REQUIRES BIOMETRIC OR PASSCODE CONFIRMATION ON THE NEXT SCREEN
        </Text>
      </View>
    </View>
  );
}

/* ─── ModeBadge — tiny pill that shows current mode in real time ──────────── */
function ModeBadge({ mode }: { mode: PaymentMode }) {
  const cfg =
    mode === 'full'
      ? { color: Colors.green, label: 'PAY IN FULL', bg: 'rgba(34,197,94,0.10)' }
      : mode === 'custom'
      ? { color: Colors.gold, label: 'CUSTOM', bg: 'rgba(201,171,114,0.10)' }
      : { color: '#F59E0B', label: 'INSUFFICIENT', bg: 'rgba(245,158,11,0.10)' };
  return (
    <View style={[modeBadge.pill, { backgroundColor: cfg.bg, borderColor: cfg.color }]}>
      <Text style={[modeBadge.text, { color: cfg.color }]}>{cfg.label}</Text>
    </View>
  );
}

const modeBadge = StyleSheet.create({
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  text: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    letterSpacing: 1.4,
  },
});

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg.primary },

  /* Loading / error / no-bank center states */
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  centeredTitle: {
    fontFamily: 'DMSans-Bold',
    fontSize: 18,
    color: Colors.text.primary,
    textAlign: 'center',
    marginBottom: 4,
  },
  centeredHint: {
    fontFamily: 'DMSans-Regular',
    fontSize: 14,
    color: Colors.text.secondary,
    textAlign: 'center',
    lineHeight: 21,
    maxWidth: 360,
  },
  retryBtn: {
    marginTop: 16,
    backgroundColor: Colors.gold,
    borderRadius: 999,
    paddingVertical: 14,
    paddingHorizontal: 28,
  },
  retryBtnText: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 12,
    letterSpacing: 1.5,
    color: Colors.bg.primary,
    fontWeight: '700',
  },
  scroll: { paddingHorizontal: 16, gap: 16, paddingBottom: 32 },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  termIcon: { fontSize: 14, color: Colors.gold },
  brand: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 18,
    color: Colors.gold,
    letterSpacing: 1,
  },
  avatarCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Hero "Pay In Full" CTA */
  heroBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 18,
    borderRadius: 16,
    backgroundColor: Colors.gold,
  },
  heroBtnActive: { backgroundColor: 'rgba(201,171,114,0.18)', borderWidth: 1, borderColor: Colors.gold },
  heroBtnDim: { backgroundColor: 'rgba(201,171,114,0.10)', opacity: 0.5 },
  heroPressed: { transform: [{ scale: 0.98 }] },
  heroLeft: { flex: 1, gap: 4 },
  heroLabel: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 11,
    letterSpacing: 2,
    color: '#08090D',
    fontWeight: '700',
  },
  heroSub: {
    fontFamily: 'DMSans-Regular',
    fontSize: 11,
    color: 'rgba(8,9,13,0.7)',
  },
  heroAmount: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 28,
    color: '#08090D',
    letterSpacing: -0.5,
  },
  heroAmountDim: { color: 'rgba(8,9,13,0.5)' },

  /* Slider block */
  sliderBlock: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  sliderHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sliderTitle: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    letterSpacing: 2,
    color: 'rgba(241,245,255,0.45)',
  },
  sliderReason: {
    fontFamily: 'DMSans-Regular',
    fontSize: 11,
    color: 'rgba(241,245,255,0.55)',
    lineHeight: 16,
  },

  /* NSF banner */
  nsfBanner: {
    backgroundColor: 'rgba(245,158,11,0.08)',
    borderColor: 'rgba(245,158,11,0.30)',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  nsfTitle: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 10,
    letterSpacing: 1.4,
    color: '#F59E0B',
    fontWeight: '700',
  },
  nsfBody: {
    fontFamily: 'DMSans-Regular',
    fontSize: 12,
    color: 'rgba(241,245,255,0.75)',
    lineHeight: 17,
  },

  /* Allocation preview */
  splitCard: { backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 16, padding: 16, gap: 14 },
  splitHeader: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  splitTitleBlock: { flex: 1, gap: 4 },
  splitTitle: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    color: Colors.text.tertiary,
    letterSpacing: 1.5,
  },
  splitDesc: { fontFamily: 'DMSans-Regular', fontSize: 12, color: 'rgba(241,245,255,0.55)' },
  scoreBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(34,197,94,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(34,197,94,0.3)',
    borderRadius: 50,
    paddingHorizontal: 9,
    paddingVertical: 5,
    alignSelf: 'flex-start',
  },
  scoreBadgeText: { fontFamily: 'DMSans-Bold', fontSize: 10, color: Colors.green, letterSpacing: 0.2 },
  allocBar: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', gap: 1 },
  allocSeg: { height: 6 },
  allocLegend: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  legendItem: { gap: 4 },
  legendDot: { width: 6, height: 6, borderRadius: 3 },
  legendText: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 8,
    color: Colors.text.tertiary,
    letterSpacing: 0.5,
  },

  /* Bills list */
  section: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  sectionAccent: { width: 3, height: 16, backgroundColor: Colors.gold, borderRadius: 2 },
  sectionLabel: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    color: Colors.text.tertiary,
    letterSpacing: 2,
  },
  empty: { paddingVertical: 32, gap: 6, alignItems: 'center' },
  emptyTitle: { fontFamily: 'DMSans-Bold', fontSize: 16, color: Colors.text.primary },
  emptySub: {
    fontFamily: 'DMSans-Regular',
    fontSize: 13,
    color: Colors.text.secondary,
    textAlign: 'center',
  },
  billRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  billRowSelected: { borderColor: 'rgba(201,171,114,0.3)', backgroundColor: 'rgba(201,171,114,0.05)' },
  billInfo: { flex: 1, gap: 6 },
  billName: { fontFamily: 'DMSans-Bold', fontSize: 15, color: 'rgba(241,245,255,0.9)' },
  duePill: { alignSelf: 'flex-start', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  dueText: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    color: Colors.text.tertiary,
    letterSpacing: 0.5,
  },
  billAmounts: { alignItems: 'flex-end', gap: 3 },
  billBalance: { fontFamily: 'JetBrainsMono-Regular', fontSize: 17, letterSpacing: -0.5 },
  billSub: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 8,
    color: Colors.text.tertiary,
    letterSpacing: 1,
  },

  /* Selected counter on the SELECT BILLS label */
  sectionCount: {
    marginLeft: 'auto',
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    color: Colors.gold,
    letterSpacing: 1.5,
  },

  /* Per-row green checkbox (CheQ-style) */
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.02)',
  },
  checkboxOn: {
    backgroundColor: Colors.green,
    borderColor: Colors.green,
  },

  /* Imminent-due warning banner */
  dueWarn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(245,158,11,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.32)',
  },
  dueWarnIcon: { fontSize: 14, color: '#F59E0B' },
  dueWarnText: {
    flex: 1,
    fontFamily: 'DMSans-Regular',
    fontSize: 12,
    color: 'rgba(241,245,255,0.85)',
    lineHeight: 17,
  },
  dueWarnDismiss: {
    fontSize: 18,
    color: 'rgba(241,245,255,0.5)',
    paddingHorizontal: 4,
  },

  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
  },
  totalLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  totalIcon: { fontSize: 16 },
  totalLabel: { fontFamily: 'DMSans-Regular', fontSize: 15, color: 'rgba(241,245,255,0.7)' },
  totalAmount: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 20,
    color: 'rgba(241,245,255,0.9)',
    letterSpacing: -0.5,
  },
  totalFee: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 11,
    color: Colors.text.tertiary,
    marginTop: 2,
  },

  /* CTA */
  ctaWrap: { paddingHorizontal: 16, paddingTop: 8, gap: 10 },
  cta: { position: 'relative' },
  ctaPressed: { transform: [{ translateY: 3 }] },
  ctaDim: {},
  ctaShadow: {
    position: 'absolute',
    top: 4,
    left: 4,
    right: -4,
    bottom: -4,
    backgroundColor: Colors.gold,
    borderRadius: 6,
    opacity: 0.35,
  },
  ctaInner: { backgroundColor: Colors.gold, borderRadius: 6, paddingVertical: 18, alignItems: 'center' },
  ctaInnerDim: { backgroundColor: 'rgba(201,171,114,0.2)' },
  ctaText: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 14,
    letterSpacing: 2,
    color: '#08090D',
    fontWeight: '700',
  },
  ctaFooter: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 8,
    color: 'rgba(241,245,255,0.2)',
    textAlign: 'center',
    letterSpacing: 1,
  },
  changeCards: { alignItems: 'center' },
  changeCardsText: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    color: Colors.text.tertiary,
    letterSpacing: 1.5,
  },
});
