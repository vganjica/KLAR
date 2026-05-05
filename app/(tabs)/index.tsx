import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, Image } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Circle } from 'react-native-svg';
import { Colors } from '@/constants/colors';
import { Fonts } from '@/constants/typography';
import { AllocationBar } from '@/components/ui/AllocationBar';
import { NeoButton } from '@/components/ui/NeoButton';
import { RecommendedAdCard } from '@/components/ui/RecommendedAdCard';
import { BankLogo } from '@/components/ui/BankLogo';
import { AmountSheet } from '@/components/ui/AmountSheet';
import { useAuthStore } from '@/stores/authStore';
import { useOnboardingStore } from '@/stores/onboardingStore';
import { useHomeDashboard } from '@/data/useHomeDashboard';
import { useCreditScore } from '@/data/useCreditScore';
import { deriveDashboardViewModel } from '@/data/dashboardViewModel';
import { usePaymentStore } from '@/stores/paymentStore';

function fmtCurrency(n: number, decimals = 0) {
  return `$${n.toLocaleString('en-CA', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}

// Equifax Canada credit-band thresholds.
function bandFor(score: number): string {
  if (score >= 760) return 'Excellent';
  if (score >= 725) return 'Very Good';
  if (score >= 660) return 'Good';
  if (score >= 560) return 'Fair';
  return 'Poor';
}
function bandColor(score: number): string {
  if (score >= 760) return '#10B981';
  if (score >= 725) return Colors.green;
  if (score >= 660) return '#FBBF24';
  if (score >= 560) return Colors.amber;
  return Colors.red;
}
function bandHint(score: number): string {
  if (score >= 760) return 'Top-tier — best rates available to you';
  if (score >= 725) return 'Above average — most lenders approve';
  if (score >= 660) return 'On track — keep utilization under 30%';
  if (score >= 560) return 'Building — pay every minimum on time';
  return 'Recovery — focus on on-time payments';
}

// ── Sub-components ───────────────────────────────────────────────────────────

function BellIcon() {
  return (
    <Pressable onPress={() => router.push('/notifications')} hitSlop={10} style={styles.bellBtn}>
      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
        <Path d="M6 8a6 6 0 1112 0c0 7 3 7 3 9H3c0-2 3-2 3-9z" stroke={Colors.text.secondary} strokeWidth={1.5} strokeLinejoin="round" />
        <Path d="M10 21a2 2 0 004 0" stroke={Colors.text.secondary} strokeWidth={1.5} strokeLinecap="round" />
      </Svg>
      {/* unread dot */}
      <View style={styles.bellDot} />
    </Pressable>
  );
}

function LightningIcon({ color = '#000', size = 14 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      <Path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />
    </Svg>
  );
}

function ChartIcon() {
  return (
    <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
      <Path d="M3 17l5-5 4 4 7-9" stroke={Colors.text.tertiary} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function VcChip({ amount }: { amount: number }) {
  return (
    <Pressable
      onPress={() => router.push('/coins')}
      hitSlop={6}
      style={({ pressed }) => [styles.vcChip, pressed && { transform: [{ scale: 0.96 }] }]}
    >
      <Text style={styles.vcText}>{amount.toLocaleString('en-CA')} VC</Text>
    </Pressable>
  );
}

function UrgencyRow({ kind, msg, cta }: { kind: 'red' | 'amber' | 'green'; msg: string; cta: string }) {
  const config = Colors.urgency[kind];
  // green = good-news banner (e.g. "all minimums covered"); use ✓ instead of !
  const glyph = kind === 'green' ? '✓' : '!';
  return (
    <View style={[styles.banner, { backgroundColor: config.bg, borderColor: config.border }]}>
      <View style={[styles.bannerIcon, { backgroundColor: config.accent + '22' }]}>
        <Text style={[styles.bannerIconText, { color: config.accent }]}>{glyph}</Text>
      </View>
      <Text style={styles.bannerMsg} numberOfLines={2}>{msg}</Text>
      <Text style={[styles.bannerCta, { color: config.accent }]}>{cta} →</Text>
    </View>
  );
}

function StatCircle({ value, label, color }: { value: string; label: string; color: string }) {
  return (
    <View style={styles.statCircle}>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function SectionLabel({ label, accent = Colors.gold }: { label: string; accent?: string }) {
  return (
    <View style={styles.sectionLabelRow}>
      <View style={[styles.sectionAccent, { backgroundColor: accent }]} />
      <Text style={styles.sectionLabel}>{label}</Text>
    </View>
  );
}

// ── Screen ───────────────────────────────────────────────────────────────────

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { data: dashboard } = useHomeDashboard();
  const { data: creditScoreData } = useCreditScore();
  const [userAvailable, setUserAvailable] = useState<number | null>(null);
  const [amountSheetOpen, setAmountSheetOpen] = useState(false);
  const setStoreAvailable = usePaymentStore((s) => s.setAvailableAmount);
  const data = useMemo(
    () => deriveDashboardViewModel(dashboard, creditScoreData?.score ?? null, userAvailable),
    [dashboard, creditScoreData?.score, userAvailable],
  );
  const totalOwed = useMemo(
    () => data.cards.reduce((s, c) => s + c.balance, 0),
    [data.cards],
  );
  const totalMin = useMemo(
    () => data.cards.reduce((s, c) => s + c.min, 0),
    [data.cards],
  );
  const credit_score = creditScoreData?.score ?? 0;
  const score_change = creditScoreData?.change_30d ?? 0;

  const authProfile = useAuthStore((s) => s.profile);
  const onboardingName = useOnboardingStore((s) => s.fullName);
  // Prefer what the user actually typed during onboarding; fall back to the
  // server profile (real user data once backend is live), then to dashboard.
  // Mock-mode `dashboard.profile.full_name` is the LAST resort, so it never
  // overrides a real entered name.
  const fullName =
    onboardingName?.trim() ||
    authProfile?.full_name ||
    dashboard?.profile?.full_name ||
    '';
  const firstName = fullName.trim().split(/\s+/)[0] || 'there';
  const initials = fullName.trim().split(/\s+/).map((w) => w[0] ?? '').join('').slice(0, 2).toUpperCase() || '·';

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 100 }]}
      >
        {/* 1. HEADER */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarInitials}>{initials}</Text>
            </View>
            <View>
              <Text style={styles.greeting}>{getGreeting()},</Text>
              <Text style={styles.greetingName}>{firstName}</Text>
            </View>
          </View>
          <View style={styles.headerRight}>
            <VcChip amount={data.velocoins} />
            <BellIcon />
          </View>
        </View>

        {/* 2. HERO */}
        <View style={styles.hero}>
          <Text style={styles.heroNumber}>{fmtCurrency(data.hero_total)}</Text>
          <Text style={styles.heroSub}>IN CREDIT CARD BALANCES & POINTS VALUE</Text>
        </View>

        {/* 3. URGENCY BANNERS */}
        <View style={{ gap: 8 }}>
          {data.banners.map((b, i) => (
            <UrgencyRow key={i} kind={b.kind} msg={b.msg} cta={b.cta} />
          ))}
        </View>

        {/* 4. STAT CIRCLES */}
        <View style={styles.statsRow}>
          <StatCircle value={String(data.cards_count)} label="CARDS" color={Colors.red} />
          <StatCircle value={fmtCurrency(data.points_value)} label="POINTS" color={Colors.amber} />
          <StatCircle value={String(credit_score)} label="SCORE" color={Colors.green} />
        </View>

        {/* 5. OPTIMIZATION ENGINE */}
        <View style={styles.optimCard}>
          <View style={styles.optimHeader}>
            <Text style={styles.optimLabel}>OPTIMIZATION ENGINE</Text>
            <Pressable onPress={() => setAmountSheetOpen(true)} hitSlop={8} style={styles.editChip}>
              <Text style={styles.editChipText}>EDIT</Text>
            </Pressable>
          </View>
          <Pressable onPress={() => setAmountSheetOpen(true)} hitSlop={6}>
            <Text style={styles.optimHeadline}>
              <Text style={styles.optimAmount}>{fmtCurrency(data.available)}</Text>
              <Text style={styles.optimHeadlineRest}> available{'\n'}to pay today</Text>
            </Text>
            <Text style={styles.optimEditHint}>Tap to change amount · Smart Split rebalances</Text>
          </Pressable>

          <View style={{ marginTop: 14 }}>
            <AllocationBar
              segments={data.allocation.map((a) => ({ id: a.id, amount: a.amount, color: a.color }))}
              height={8}
            />
          </View>

          <View style={styles.optimLegend}>
            {data.allocation.map((a) => (
              <View key={a.id} style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: a.color }]} />
                <Text style={styles.legendLabel}>{a.label}</Text>
                <Text style={styles.legendPct}>{a.pct}%</Text>
              </View>
            ))}
          </View>

          <View style={styles.shieldRow}>
            <View style={styles.shieldIcon}>
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                <Path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z" fill={Colors.green} stroke={Colors.green} strokeWidth={1.5} strokeLinejoin="round" />
                <Path d="M8 12l3 3 5-6" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
            </View>
            <Text style={styles.shieldText}>
              All minimums protected · Your score stays at {credit_score}.
            </Text>
          </View>

          <View style={{ marginTop: 4 }}>
            <NeoButton
              label="EXECUTE SMART SPLIT"
              variant="gold"
              icon={<LightningIcon size={14} color="#000" />}
              onPress={() => { setStoreAvailable(data.available); router.push('/(tabs)/pay'); }}
            />
          </View>
        </View>

        {/* 6. ACTIVE ACCOUNTS */}
        <View style={styles.accountsCard}>
          <View style={styles.accountsHeader}>
            <Text style={styles.accountsTitle}>ACTIVE ACCOUNTS</Text>
            <Text style={styles.accountsMore}>···</Text>
          </View>
          {data.cards.map((c, i) => {
            const accent = Colors.urgency[c.urgency].accent;
            return (
              <Pressable key={c.id} style={[styles.accountRow, i > 0 && styles.accountRowBorder]} onPress={() => { setStoreAvailable(data.available); router.push('/(tabs)/pay'); }}>
                <BankLogo bankId={c.bankId ?? undefined} color={c.bankColor} label={c.bank} size={40} />
                <View style={styles.accountBody}>
                  <Text style={styles.accountName}>
                    {c.name} <Text style={styles.accountLast4}>••••{c.last4}</Text>
                  </Text>
                  <View style={styles.pillRow}>
                    <View style={[styles.duePill, { backgroundColor: Colors.urgency[c.urgency].bg, borderColor: Colors.urgency[c.urgency].border }]}>
                      <Text style={[styles.duePillText, { color: accent }]}>
                        Due {c.due} · {c.daysUntilDue} {c.daysUntilDue === 1 ? 'day' : 'days'}
                      </Text>
                    </View>
                    <Text style={styles.minText}>${c.min.toFixed(2)} min</Text>
                  </View>
                </View>
                <View style={styles.accountAmount}>
                  <Text style={[styles.balanceValue, { color: accent }]}>${c.balance.toLocaleString('en-CA')}</Text>
                  <Text style={styles.balanceLabel}>BALANCE</Text>
                </View>
              </Pressable>
            );
          })}
        </View>

        {/* 7. PAY ALL TOGETHER */}
        <NeoButton
          label="Pay All Together"
          variant="gold"
          icon={<LightningIcon size={14} color="#000" />}
          onPress={() => { setStoreAvailable(data.available); router.push('/(tabs)/pay'); }}
        />
        <View style={styles.coinsStrip}>
          <Text style={styles.coinsStripText}>+45 KLAR Coins for paying on time today</Text>
        </View>

        {/* 8. CREDIT HEALTH */}
        <View>
          <SectionLabel label="YOUR CREDIT HEALTH" />
          <Pressable
            style={({ pressed }) => [styles.creditCard, pressed && { transform: [{ scale: 0.99 }] }]}
            onPress={() => router.push('/(tabs)/insights')}
          >
            {/* Header: provider + delta */}
            <View style={styles.creditHeader}>
              <View style={styles.equifaxChip}>
                <View style={styles.equifaxBadge}>
                  <Text style={styles.equifaxBadgeText}>EQ</Text>
                </View>
                <View>
                  <Text style={styles.equifaxLabel}>EQUIFAX</Text>
                  <Text style={styles.equifaxSub}>Soft check · No impact</Text>
                </View>
              </View>
              <View style={styles.creditBadge}>
                <Text style={styles.creditBadgeNum}>+{score_change}</Text>
                <Text style={styles.creditBadgeLabel}>30D</Text>
              </View>
            </View>

            {/* Score + band */}
            <View style={styles.scoreRow}>
              <View>
                <Text style={styles.scoreNumber}>{credit_score}</Text>
                <Text style={styles.scoreOf}>of 900</Text>
              </View>
              <View style={styles.bandWrap}>
                <Text style={[styles.bandLabel, { color: bandColor(credit_score) }]}>
                  {bandFor(credit_score)}
                </Text>
                <Text style={styles.bandHint}>{bandHint(credit_score)}</Text>
              </View>
            </View>

            {/* Range track 300 → 900 with marker */}
            <View style={styles.rangeTrack}>
              <View style={[styles.rangeSegment, { backgroundColor: '#F43F5E55', flex: 260 }]} />
              <View style={[styles.rangeSegment, { backgroundColor: '#F59E0B55', flex: 100 }]} />
              <View style={[styles.rangeSegment, { backgroundColor: '#FBBF2455', flex: 65 }]} />
              <View style={[styles.rangeSegment, { backgroundColor: '#22C55E55', flex: 35 }]} />
              <View style={[styles.rangeSegment, { backgroundColor: '#10B98155', flex: 140 }]} />
              <View
                style={[
                  styles.rangeMarker,
                  { left: `${((credit_score - 300) / 600) * 100}%`, backgroundColor: bandColor(credit_score) },
                ]}
              />
            </View>
            <View style={styles.rangeAxis}>
              <Text style={styles.rangeAxisText}>300</Text>
              <Text style={styles.rangeAxisText}>900</Text>
            </View>

            <View style={styles.creditFooter}>
              <Text style={styles.creditFooterText}>Updated today · Refreshes monthly</Text>
              <Text style={styles.creditFooterCta}>View details ›</Text>
            </View>
          </Pressable>
        </View>

        {/* 9. RECOMMENDED FOR YOU — server-driven, single ad or empty */}
        <RecommendedAdCard />

        {/* 10. IMPACT SIMULATION */}
        <View style={styles.impactCard}>
          <View style={styles.impactHeader}>
            <Text style={styles.impactTitle}>IMPACT SIMULATION</Text>
            <ChartIcon />
          </View>

          {data.impact.map((row) => (
            <View key={row.id} style={styles.impactRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.impactLabel}>{row.label}</Text>
                <Text style={styles.impactSub}>{row.sub}</Text>
              </View>
              <View style={styles.impactRight}>
                <Text style={[styles.impactValue, { color: row.color }]}>
                  {row.value}
                  {row.delta && <Text style={styles.impactDelta}> {row.delta}</Text>}
                </Text>
                <Text style={styles.impactProjected}>PROJECTED</Text>
              </View>
            </View>
          ))}

          {/* Insight inset */}
          <View style={styles.insightInset}>
            <View style={styles.insightDot}>
              <Text style={styles.insightDotText}>i</Text>
            </View>
            <Text style={styles.insightText}>
              <Text style={{ fontFamily: Fonts.sansBold, color: Colors.gold }}>KLAR INSIGHT: </Text>
              Paying an additional $112 toward TD Visa instead of BMO avoids a potential 14.9% APR trigger next month.
            </Text>
          </View>
        </View>
      </ScrollView>

      <AmountSheet
        visible={amountSheetOpen}
        initialAmount={data.available}
        totalOwed={Math.round(totalOwed)}
        totalMin={Math.round(totalMin)}
        onClose={() => setAmountSheetOpen(false)}
        onConfirm={(amount) => {
          setUserAvailable(amount);
          setStoreAvailable(amount);
          setAmountSheetOpen(false);
        }}
      />
    </View>
  );
}

// ── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg.primary },
  scroll: { paddingHorizontal: 16, gap: 18, paddingTop: 8 },

  // 1. Header
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatarCircle: {
    width: 30, height: 30, borderRadius: 15,
    backgroundColor: Colors.bg.surface2,
    alignItems: 'center', justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarInitials: { fontFamily: Fonts.monoMedium, fontSize: 13, color: Colors.gold, letterSpacing: 0.5 },
  greeting: { fontFamily: Fonts.sansRegular, fontSize: 12, color: Colors.text.secondary, letterSpacing: 0.3 },
  greetingName: { fontFamily: Fonts.serifItalic, fontSize: 20, color: Colors.gold, lineHeight: 24, marginTop: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  vcChip: {
    backgroundColor: Colors.bg.surface2,
    borderRadius: 14,
    paddingHorizontal: 12, paddingVertical: 5,
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.18)',
  },
  vcText: { fontFamily: Fonts.monoMedium, fontSize: 11, color: Colors.gold, letterSpacing: 0.6 },
  bellBtn: { position: 'relative', padding: 2 },
  bellDot: {
    position: 'absolute', top: 0, right: 0,
    width: 8, height: 8, borderRadius: 4,
    backgroundColor: Colors.red,
    borderWidth: 1.5, borderColor: Colors.bg.primary,
  },

  // 2. Hero
  hero: { alignItems: 'center', gap: 6, marginTop: 6 },
  heroNumber: {
    fontFamily: Fonts.serifItalic,
    fontSize: 64, lineHeight: 72,
    color: Colors.gold,
    letterSpacing: -1.5,
  },
  heroSub: {
    fontFamily: Fonts.sansBold,
    fontSize: 9,
    letterSpacing: 1.4,
    color: Colors.text.tertiary,
  },

  // 3. Banners
  banner: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    borderRadius: 12, borderWidth: 1,
    paddingHorizontal: 12, paddingVertical: 11,
  },
  bannerIcon: {
    width: 22, height: 22, borderRadius: 11,
    alignItems: 'center', justifyContent: 'center',
  },
  bannerIconText: { fontFamily: Fonts.sansBold, fontSize: 13 },
  bannerMsg: { flex: 1, fontFamily: Fonts.sansRegular, fontSize: 12.5, color: Colors.text.primary, lineHeight: 17 },
  bannerCta: { fontFamily: Fonts.sansBold, fontSize: 12 },

  // 4. Stat circles
  statsRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  statCircle: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 999,
    backgroundColor: Colors.bg.surface1,
    borderWidth: 1, borderColor: Colors.border.subtle,
    alignItems: 'center', justifyContent: 'center',
    gap: 2,
  },
  statValue: { fontFamily: Fonts.serifItalic, fontSize: 30, lineHeight: 34 },
  statLabel: { fontFamily: Fonts.sansBold, fontSize: 8, color: Colors.text.tertiary, letterSpacing: 1.4 },

  // 5. Optimization engine
  optimCard: {
    backgroundColor: Colors.bg.surface1,
    borderWidth: 1, borderColor: Colors.goldBorder,
    borderRadius: 18,
    padding: 18,
    gap: 8,
    borderLeftWidth: 2,
    borderLeftColor: Colors.gold,
  },
  optimLabel: { fontFamily: Fonts.sansBold, fontSize: 9, color: Colors.text.tertiary, letterSpacing: 1.4 },
  optimHeadline: { fontFamily: Fonts.serifItalic, color: Colors.gold, lineHeight: 38 },
  optimAmount: { fontFamily: Fonts.serifItalic, fontSize: 32, color: Colors.gold },
  optimHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  editChip: {
    paddingHorizontal: 10, paddingVertical: 4,
    borderRadius: 50,
    backgroundColor: 'rgba(201,171,114,0.12)',
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.3)',
  },
  editChipText: { fontFamily: Fonts.monoMedium, fontSize: 9, color: Colors.gold, letterSpacing: 1.5 },
  optimEditHint: { fontFamily: Fonts.sansRegular, fontSize: 11, color: Colors.text.tertiary, marginTop: 4 },
  optimHeadlineRest: { fontFamily: Fonts.serifItalic, fontSize: 32, color: Colors.gold },

  optimLegend: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 6, height: 6, borderRadius: 3 },
  legendLabel: { fontFamily: Fonts.sansMedium, fontSize: 11, color: Colors.text.secondary },
  legendPct: { fontFamily: Fonts.monoMedium, fontSize: 11, color: Colors.text.primary, marginLeft: 2 },

  shieldRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  shieldIcon: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: 'rgba(34,197,94,0.20)',
    borderWidth: 1.5, borderColor: Colors.green,
    alignItems: 'center', justifyContent: 'center',
  },
  shieldText: { flex: 1, fontFamily: Fonts.sansSemiBold, fontSize: 13, color: Colors.green, lineHeight: 18 },

  // 6. Accounts
  accountsCard: {
    backgroundColor: Colors.bg.surface1,
    borderWidth: 1, borderColor: Colors.border.subtle,
    borderRadius: 18,
    paddingHorizontal: 14, paddingVertical: 6,
  },
  accountsHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 12, paddingHorizontal: 2,
  },
  accountsTitle: { fontFamily: Fonts.sansBold, fontSize: 9, color: Colors.text.tertiary, letterSpacing: 1.4 },
  accountsMore: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.text.tertiary, letterSpacing: 1 },

  accountRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 12,
  },
  accountRowBorder: { borderTopWidth: 1, borderTopColor: '#0F1420' },
  accountAvatar: {
    width: 36, height: 36, borderRadius: 18,
    alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
  },
  accountAvatarText: { fontFamily: Fonts.sansBold, fontSize: 11, color: '#FFF', letterSpacing: 0.5 },
  accountBody: { flex: 1, gap: 5 },
  accountName: { fontFamily: Fonts.sansSemiBold, fontSize: 13.5, color: Colors.text.primary },
  accountLast4: { fontFamily: Fonts.monoRegular, fontSize: 12, color: Colors.text.secondary },
  pillRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  duePill: {
    paddingHorizontal: 8, paddingVertical: 3,
    borderRadius: 5, borderWidth: 1,
  },
  duePillText: { fontFamily: Fonts.sansMedium, fontSize: 10, letterSpacing: 0.2 },
  minText: { fontFamily: Fonts.monoRegular, fontSize: 10, color: Colors.text.tertiary },
  accountAmount: { alignItems: 'flex-end', gap: 1 },
  balanceValue: { fontFamily: Fonts.monoMedium, fontSize: 15 },
  balanceLabel: { fontFamily: Fonts.sansBold, fontSize: 8, color: Colors.text.tertiary, letterSpacing: 1.2 },

  // 7. Coins strip
  coinsStrip: {
    backgroundColor: 'rgba(201,171,114,0.06)',
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.12)',
    borderRadius: 10,
    paddingVertical: 8,
    alignItems: 'center',
    marginTop: -10,
  },
  coinsStripText: { fontFamily: Fonts.sansMedium, fontSize: 11, color: Colors.gold },

  // Section labels
  sectionLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  sectionAccent: { width: 3, height: 12, borderRadius: 2 },
  sectionLabel: { fontFamily: Fonts.sansBold, fontSize: 9, color: Colors.text.tertiary, letterSpacing: 1.4 },

  // 8. Credit health — redesigned with Equifax provider chip + 300→900 range
  creditCard: {
    backgroundColor: Colors.bg.surface1,
    borderWidth: 1, borderColor: Colors.border.subtle,
    borderRadius: 18,
    padding: 16,
    gap: 14,
  },
  creditHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
  },
  equifaxChip: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
  },
  equifaxBadge: {
    width: 32, height: 32, borderRadius: 8,
    backgroundColor: '#C8102E',
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 3,
  },
  equifaxBadgeText: { fontFamily: Fonts.monoMedium, fontSize: 12, color: '#FFF', letterSpacing: 0.5 },
  equifaxLabel: { fontFamily: Fonts.monoMedium, fontSize: 10, color: Colors.text.primary, letterSpacing: 1.5 },
  equifaxSub: { fontFamily: Fonts.sansRegular, fontSize: 10, color: Colors.text.secondary, marginTop: 1 },
  creditBadge: {
    flexDirection: 'row', alignItems: 'baseline', gap: 4,
    backgroundColor: 'rgba(34,197,94,0.12)',
    borderRadius: 12,
    paddingHorizontal: 10, paddingVertical: 5,
  },
  creditBadgeNum: { fontFamily: Fonts.monoMedium, fontSize: 13, color: Colors.green },
  creditBadgeLabel: { fontFamily: Fonts.monoMedium, fontSize: 9, color: Colors.green, letterSpacing: 1, opacity: 0.85 },

  scoreRow: {
    flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16,
  },
  scoreNumber: { fontFamily: Fonts.serifItalic, fontSize: 56, color: Colors.text.primary, lineHeight: 60 },
  scoreOf: { fontFamily: Fonts.monoRegular, fontSize: 11, color: Colors.text.tertiary, letterSpacing: 1, marginTop: 2 },
  bandWrap: { flex: 1, alignItems: 'flex-end', gap: 4 },
  bandLabel: { fontFamily: Fonts.sansBold, fontSize: 16, letterSpacing: 0.2 },
  bandHint: { fontFamily: Fonts.sansRegular, fontSize: 11, color: Colors.text.secondary, textAlign: 'right', maxWidth: 180, lineHeight: 15 },

  rangeTrack: {
    flexDirection: 'row',
    height: 8, borderRadius: 4, overflow: 'visible',
    marginTop: 4,
    position: 'relative',
  },
  rangeSegment: { height: '100%' },
  rangeMarker: {
    position: 'absolute',
    top: -4, width: 16, height: 16, borderRadius: 8,
    marginLeft: -8,
    borderWidth: 3, borderColor: Colors.bg.surface1,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.4, shadowRadius: 3,
  },
  rangeAxis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  rangeAxisText: { fontFamily: Fonts.monoRegular, fontSize: 9, color: Colors.text.tertiary, letterSpacing: 1 },

  creditFooter: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingTop: 10,
    borderTopWidth: 1, borderTopColor: Colors.border.subtle,
  },
  creditFooterText: { fontFamily: Fonts.sansRegular, fontSize: 11, color: Colors.text.secondary },
  creditFooterCta: { fontFamily: Fonts.sansBold, fontSize: 12, color: Colors.gold },

  // 9. Partner
  partnerCard: {
    backgroundColor: 'rgba(77,144,254,0.06)',
    borderWidth: 1, borderColor: 'rgba(77,144,254,0.20)',
    borderRadius: 16,
    padding: 14,
    gap: 6,
  },
  partnerHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  partnerLogo: {
    width: 36, height: 36, borderRadius: 8,
    backgroundColor: '#4D90FE',
    alignItems: 'center', justifyContent: 'center',
  },
  partnerLogoText: { fontFamily: Fonts.sansBold, fontSize: 11, color: '#FFF', letterSpacing: 0.5 },
  partnerTag: { fontFamily: Fonts.sansBold, fontSize: 9, color: Colors.blue, letterSpacing: 1.4 },
  partnerHeadline: { fontFamily: Fonts.sansSemiBold, fontSize: 14, color: Colors.text.primary, marginTop: 2 },
  partnerSub: { fontFamily: Fonts.sansRegular, fontSize: 12, color: Colors.text.secondary, lineHeight: 16 },
  partnerCta: { fontFamily: Fonts.sansBold, fontSize: 12, color: Colors.blue, marginTop: 2 },
  partnerDisclaimer: { fontFamily: Fonts.sansRegular, fontSize: 9, color: Colors.text.tertiary, marginTop: 6, lineHeight: 12 },

  // 10. Impact
  impactCard: {
    backgroundColor: Colors.bg.surface1,
    borderWidth: 1, borderColor: Colors.border.subtle,
    borderRadius: 16,
    padding: 14,
  },
  impactHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  impactTitle: { fontFamily: Fonts.sansBold, fontSize: 9, color: Colors.text.tertiary, letterSpacing: 1.4 },

  impactRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: '#0F1420',
  },
  impactLabel: { fontFamily: Fonts.sansSemiBold, fontSize: 13, color: Colors.text.primary },
  impactSub: { fontFamily: Fonts.sansRegular, fontSize: 11, color: Colors.text.tertiary, marginTop: 2 },
  impactRight: { alignItems: 'flex-end', gap: 2 },
  impactValue: { fontFamily: Fonts.monoMedium, fontSize: 12 },
  impactDelta: { fontFamily: Fonts.monoMedium, fontSize: 11 },
  impactProjected: { fontFamily: Fonts.sansBold, fontSize: 8, color: Colors.text.tertiary, letterSpacing: 1.2 },

  insightInset: {
    flexDirection: 'row', gap: 10, alignItems: 'flex-start',
    backgroundColor: 'rgba(201,171,114,0.05)',
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.15)',
    borderRadius: 12,
    padding: 12,
    marginTop: 12,
  },
  insightDot: {
    width: 18, height: 18, borderRadius: 9,
    backgroundColor: 'rgba(201,171,114,0.20)',
    alignItems: 'center', justifyContent: 'center',
    marginTop: 1,
  },
  insightDotText: { fontFamily: Fonts.serifItalic, fontSize: 11, color: Colors.gold },
  insightText: { flex: 1, fontFamily: Fonts.sansRegular, fontSize: 12, color: Colors.text.secondary, lineHeight: 17 },
});
