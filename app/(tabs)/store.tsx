import { useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { useStoreItems } from '@/data/useStore';
import { useHomeDashboard } from '@/data/useHomeDashboard';
import { RedeemSheet } from '@/components/ui/RedeemSheet';
import { StoreItem } from '@/lib/api';
import { haptics } from '@/lib/haptics';

type FilterId = 'all' | 'pro' | 'credits';
const FILTERS: { id: FilterId; label: string }[] = [
  { id: 'all',     label: 'ALL' },
  { id: 'pro',     label: 'PRO' },
  { id: 'credits', label: 'BILL DISCOUNTS' },
];

export default function StoreScreen() {
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<FilterId>('all');
  const [pendingItem, setPendingItem] = useState<StoreItem | null>(null);

  const { data: items = [] } = useStoreItems();
  const { data: dashboard } = useHomeDashboard();
  // Single source of truth: server-side velocoins_balance via the home RPC.
  const balance = dashboard?.velocoins_balance ?? 0;
  const earnedThisMonth = useMemo(() => {
    // TODO: replace with velocoins_ledger SUM where created_at >= start-of-month
    return 0;
  }, []);

  const featured = useMemo(() => items.find((i) => i.category === 'featured'), [items]);
  const proItems = useMemo(() => items.filter((i) => i.category === 'pro_feature'), [items]);
  const creditItems = useMemo(() => items.filter((i) => i.category === 'bill_credit'), [items]);

  const showFeatured = filter === 'all' || filter === 'pro';
  const showPro      = filter === 'all' || filter === 'pro';
  const showCredits  = filter === 'all' || filter === 'credits';

  const openSheet = (item: StoreItem) => {
    haptics.light();
    setPendingItem(item);
  };

  const onRedeemSuccess = (_redemptionId: string) => {
    if (!pendingItem) return;
    const item = pendingItem;
    setPendingItem(null);
    // Navigate to receipt — pull last redemption result from cached state via params
    // The mutate hook computes balance_after; we re-fetch via the hook below for live state.
    router.replace({
      pathname: '/redemption-success',
      params: {
        title: item.title,
        subtitle: item.subtitle ?? '',
        icon: item.icon,
        cost: String(item.cost_vc),
        cadValue: item.cad_value ? String(item.cad_value) : '',
        balanceAfter: String(Math.max(0, balance - item.cost_vc)),
      },
    });
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.termIcon}>⊞</Text>
          <Text style={styles.brand}>Store</Text>
        </View>
        <Pressable onPress={() => router.push('/coins')} hitSlop={12} style={styles.balanceChip}>
          <Text style={styles.balanceChipText}>{(balance ?? 0).toLocaleString()} VC</Text>
        </Pressable>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {/* Balance */}
        <View style={styles.balanceBlock}>
          <Text style={styles.balanceLabel}>YOUR VELOCOINS</Text>
          <View style={styles.balanceRow}>
            <Text style={styles.coinEmoji}>💰</Text>
            <Text style={styles.balanceAmount}>{(balance ?? 0).toLocaleString()} VC</Text>
          </View>
          {earnedThisMonth > 0 && (
            <Text style={styles.balanceSub}>EARNED THIS MONTH: +{earnedThisMonth} VC</Text>
          )}
        </View>

        {/* Filter chips */}
        <View style={styles.filterRow}>
          {FILTERS.map((f) => (
            <Pressable
              key={f.id}
              style={[styles.filterChip, filter === f.id && styles.filterChipActive]}
              onPress={() => { haptics.selection(); setFilter(f.id); }}
            >
              <Text style={[styles.filterLabel, filter === f.id && styles.filterLabelActive]}>{f.label}</Text>
            </Pressable>
          ))}
        </View>

        {/* Featured utility */}
        {showFeatured && featured && (
          <>
            <Text style={styles.sectionLabel}>FEATURED</Text>
            <Pressable
              onPress={() => openSheet(featured)}
              style={({ pressed }) => [styles.featuredCard, pressed && { transform: [{ scale: 0.99 }] }]}
            >
              {!!featured.tag && (
                <View style={styles.featuredBadge}>
                  <Text style={styles.featuredBadgeText}>{featured.icon} {featured.tag}</Text>
                </View>
              )}
              <Text style={styles.featuredTitle}>{featured.title}</Text>
              <Text style={styles.featuredSub}>{featured.subtitle}</Text>
              <View style={styles.featuredFooter}>
                <Text style={styles.featuredPrice}>{featured.cost_vc} VC</Text>
                <View style={styles.redeemBtn}>
                  <Text style={styles.redeemText}>REDEEM →</Text>
                </View>
              </View>
            </Pressable>
          </>
        )}

        {/* Pro features grid */}
        {showPro && proItems.length > 0 && (
          <>
            <Text style={styles.sectionLabel}>PRO FEATURES</Text>
            <View style={styles.grid}>
              {proItems.map((item) => {
                const accent = item.accent_color ?? Colors.gold;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => openSheet(item)}
                    style={({ pressed }) => [styles.gridCard, pressed && { transform: [{ scale: 0.97 }] }]}
                  >
                    <View style={[styles.gridIcon, { backgroundColor: `${accent}22` }]}>
                      <Text style={{ fontSize: 22 }}>{item.icon}</Text>
                    </View>
                    <Text style={styles.gridLabel}>{item.title}</Text>
                    <Text style={styles.gridSub}>{item.subtitle}</Text>
                    <View style={[styles.gridBtn, { borderColor: accent }]}>
                      <Text style={[styles.gridBtnText, { color: accent }]}>{item.cost_vc} VC</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </>
        )}

        {/* Bill discounts */}
        {showCredits && creditItems.length > 0 && (
          <>
            <Text style={styles.sectionLabel}>BILL DISCOUNTS</Text>
            {creditItems.map((item) => {
              const insufficient = balance < item.cost_vc;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => openSheet(item)}
                  style={({ pressed }) => [styles.discountRow, pressed && { opacity: 0.85 }]}
                >
                  <Text style={styles.discountIcon}>{item.icon}</Text>
                  <View style={styles.discountInfo}>
                    <View style={styles.discountTitleRow}>
                      <Text style={styles.discountLabel}>{item.title}</Text>
                      {!!item.tag && (
                        <View style={styles.discountTag}>
                          <Text style={styles.discountTagText}>{item.tag}</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.discountSub}>{item.subtitle}</Text>
                  </View>
                  <View style={[styles.discountBtn, insufficient && { opacity: 0.5 }]}>
                    <Text style={styles.discountBtnText}>{item.cost_vc} VC</Text>
                  </View>
                </Pressable>
              );
            })}
          </>
        )}

        {/* Upgrade card */}
        <View style={styles.upgradeCard}>
          <View style={styles.upgradeLeft}>
            <Text style={styles.upgradeLabel}>UNLOCK EVERYTHING</Text>
            <Text style={styles.upgradeTitle}>Elevate to{'\n'}KLAR Pro</Text>
          </View>
          <Pressable
            style={styles.upgradeBtn}
            onPress={() => router.push('/paywall')}
          >
            <Text style={styles.upgradeBtnText}>VIEW →</Text>
          </Pressable>
        </View>
      </ScrollView>

      {/* Redeem confirmation bottom sheet */}
      <RedeemSheet
        item={pendingItem}
        balance={balance}
        onClose={() => setPendingItem(null)}
        onSuccess={onRedeemSuccess}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#08090D' },
  scroll: { paddingHorizontal: 20, gap: 16, paddingBottom: 100 },

  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 12 },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  termIcon: { fontSize: 14, color: Colors.gold },
  brand: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 18, color: Colors.gold, letterSpacing: 1 },
  closeIcon: { fontSize: 18, color: 'rgba(241,245,255,0.4)' },
  balanceChip: {
    backgroundColor: 'rgba(201,171,114,0.14)',
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.3)',
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 50,
  },
  balanceChipText: { fontFamily: 'JetBrainsMono-Medium', fontSize: 12, color: Colors.gold, letterSpacing: 0.5 },

  balanceBlock: { alignItems: 'center', gap: 6, paddingVertical: 12, backgroundColor: 'rgba(201,171,114,0.06)', borderRadius: 20, padding: 20 },
  balanceLabel: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, letterSpacing: 2 },
  balanceRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  coinEmoji: { fontSize: 28 },
  balanceAmount: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 40, color: Colors.gold, letterSpacing: -1 },
  balanceSub: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.green, letterSpacing: 1 },

  filterRow: { flexDirection: 'row', gap: 8 },
  filterChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 50, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'transparent' },
  filterChipActive: { borderColor: Colors.gold, backgroundColor: 'rgba(201,171,114,0.1)' },
  filterLabel: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: 'rgba(241,245,255,0.4)', letterSpacing: 1 },
  filterLabelActive: { color: Colors.gold },

  sectionLabel: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, letterSpacing: 2 },

  featuredCard: {
    backgroundColor: 'rgba(201,171,114,0.08)', borderRadius: 16, padding: 20,
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.2)', gap: 10,
  },
  featuredBadge: { alignSelf: 'flex-start', backgroundColor: 'rgba(201,171,114,0.15)', borderRadius: 50, paddingHorizontal: 10, paddingVertical: 4 },
  featuredBadgeText: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.gold, letterSpacing: 1 },
  featuredTitle: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 26, color: Colors.gold },
  featuredSub: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, letterSpacing: 1.5 },
  featuredFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  featuredPrice: { fontFamily: 'JetBrainsMono-Regular', fontSize: 20, color: Colors.gold, letterSpacing: -0.5 },
  redeemBtn: { backgroundColor: Colors.gold, borderRadius: 50, paddingHorizontal: 20, paddingVertical: 10 },
  redeemText: { fontFamily: 'JetBrainsMono-Regular', fontSize: 10, color: '#08090D', fontWeight: '700', letterSpacing: 1.5 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  gridCard: {
    width: '47%', backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 16, padding: 16, gap: 8,
  },
  gridIcon: { width: 48, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  gridLabel: { fontFamily: 'DMSans-Bold', fontSize: 15, color: 'rgba(241,245,255,0.9)' },
  gridSub: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, letterSpacing: 1 },
  gridBtn: { borderWidth: 1, borderRadius: 8, paddingVertical: 8, alignItems: 'center', marginTop: 4 },
  gridBtnText: { fontFamily: 'JetBrainsMono-Regular', fontSize: 10, letterSpacing: 1, fontWeight: '700' },

  discountRow: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 14, padding: 16,
  },
  discountIcon: { fontSize: 22 },
  discountInfo: { flex: 1, gap: 4 },
  discountTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  discountLabel: { fontFamily: 'DMSans-Bold', fontSize: 15, color: 'rgba(241,245,255,0.9)' },
  discountTag: { backgroundColor: 'rgba(34,197,94,0.15)', borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  discountTagText: { fontFamily: 'JetBrainsMono-Regular', fontSize: 8, color: Colors.green, letterSpacing: 1 },
  discountSub: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, letterSpacing: 1 },
  discountBtn: { backgroundColor: 'rgba(201,171,114,0.15)', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 8 },
  discountBtnText: { fontFamily: 'JetBrainsMono-Regular', fontSize: 10, color: Colors.gold, letterSpacing: 1, fontWeight: '700' },

  upgradeCard: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: 'rgba(99,125,255,0.08)', borderRadius: 16, padding: 20,
    borderWidth: 1, borderColor: 'rgba(99,125,255,0.2)',
  },
  upgradeLeft: { gap: 6 },
  upgradeLabel: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: 'rgba(99,125,255,0.7)', letterSpacing: 2 },
  upgradeTitle: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 24, color: 'rgba(241,245,255,0.9)', lineHeight: 30 },
  upgradeBtn: { backgroundColor: '#637DFF', borderRadius: 10, paddingHorizontal: 18, paddingVertical: 12 },
  upgradeBtnText: { fontFamily: 'JetBrainsMono-Regular', fontSize: 11, color: '#fff', letterSpacing: 1.5, fontWeight: '700' },
});
