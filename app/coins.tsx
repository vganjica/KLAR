import { useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { useHomeDashboard } from '@/data/useHomeDashboard';

const PROGRAM_META: Record<string, { name: string; emoji: string; color: string; next_tier?: string; progress?: number }> = {
  aeroplan:   { name: 'Aeroplan',    emoji: '✈️', color: Colors.gold, next_tier: 'SUPER ELITE', progress: 0.78 },
  pc_optimum: { name: 'PC Optimum',  emoji: '🛒', color: '#A31F34' },
  scene_plus: { name: 'Scene+',      emoji: '🎬', color: '#EC111A' },
};

const MS_DAY = 86_400_000;

export default function PointsScreen() {
  const insets = useSafeAreaInsets();
  const { data: dashboard } = useHomeDashboard();

  const data = useMemo(() => {
    const accounts = dashboard?.loyalty_accounts ?? [];
    const total_value = Math.round(accounts.reduce((s, a) => s + Number(a.cad_value ?? 0), 0));

    // Nearest-expiring loyalty (≤ 90 days)
    const now = Date.now();
    const expiringAcct = accounts
      .filter((a) => a.expiry_date && new Date(a.expiry_date).getTime() > now &&
                     new Date(a.expiry_date).getTime() - now < 90 * MS_DAY)
      .sort((a, b) => new Date(a.expiry_date!).getTime() - new Date(b.expiry_date!).getTime())[0];
    const expiring = expiringAcct ? {
      program: PROGRAM_META[expiringAcct.program]?.name ?? expiringAcct.program,
      days: Math.ceil((new Date(expiringAcct.expiry_date!).getTime() - now) / MS_DAY),
      value: Number(expiringAcct.cad_value ?? 0),
    } : null;

    const portfolio = accounts.map((a, i) => {
      const meta = PROGRAM_META[a.program] ?? { name: a.program, emoji: '🪙', color: Colors.gold };
      return {
        id: a.id,
        name: meta.name,
        emoji: meta.emoji,
        color: meta.color,
        points: a.points_balance,
        cad: Number(a.cad_value ?? 0),
        status: meta.next_tier ? 'Elite Status' : undefined,
        next_tier: meta.next_tier,
        progress: meta.progress,
        last_activity: undefined,
        redemption: undefined,
        expanded: i === 0,  // expand the first one
      };
    });

    return { total_value, expiring, portfolio };
  }, [dashboard?.loyalty_accounts]);
  if (!data) return null;

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.sysBar}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={styles.backIcon}>←</Text>
        </Pressable>
        <Text style={styles.brand}>Coins & Loyalty</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {/* Title */}
        <Text style={styles.title}>Points & Loyalty</Text>

        {/* Total value */}
        <View style={styles.totalCard}>
          <Text style={styles.totalLabel}>TOTAL POINTS VALUE</Text>
          <View style={styles.totalRow}>
            <Text style={styles.totalAmount}>${data.total_value}</Text>
            <Text style={styles.totalDecimal}>.00</Text>
            <Text style={styles.totalCoins}>🪙</Text>
          </View>
        </View>

        {/* KLAR LOCAL — earn 2× at partner businesses */}
        <Pressable
          onPress={() => router.push('/local')}
          style={({ pressed }) => [veloLocalStyles.card, pressed && veloLocalStyles.cardPressed]}
        >
          <View style={veloLocalStyles.glow} />
          <View style={veloLocalStyles.left}>
            <View style={veloLocalStyles.iconWrap}>
              <Text style={veloLocalStyles.maple}>🍁</Text>
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <View style={veloLocalStyles.tagRow}>
                <Text style={veloLocalStyles.tag}>KLAR LOCAL</Text>
                <View style={veloLocalStyles.multTag}>
                  <Text style={veloLocalStyles.multTagText}>2× VC</Text>
                </View>
              </View>
              <Text style={veloLocalStyles.title}>Earn at Canadian local partners</Text>
              <Text style={veloLocalStyles.sub}>Coffee · Food · Salon · 50+ partners</Text>
            </View>
          </View>
          <Text style={veloLocalStyles.arrow}>→</Text>
        </Pressable>

        {/* Expiring alert */}
        {data.expiring && (
          <View style={styles.expirySection}>
            <View style={styles.expirySectionHeader}>
              <Text style={styles.expirySectionLabel}>EXPIRING SOON</Text>
              <Text style={styles.expiryAction}>ACTION REQUIRED</Text>
            </View>
            <View style={styles.expiryCard}>
              <View style={styles.expiryLeft}>
                <View style={styles.expiryLogoWrap}>
                  <Text style={{ fontSize: 22 }}>✈️</Text>
                </View>
                <View style={styles.expiryInfo}>
                  <Text style={styles.expiryProgram}>{data.expiring.program}</Text>
                  <Text style={styles.expiryValue}>${data.expiring.value.toFixed(2)} Value</Text>
                </View>
              </View>
              <View style={styles.expiryBadge}>
                <Text style={styles.expiryBadgeText}>{data.expiring.days} DAYS{'\n'}LEFT</Text>
              </View>
              <Pressable style={styles.protectBtn}>
                <Text style={styles.protectText}>PROTECT{'\n'}ALL</Text>
              </Pressable>
            </View>
          </View>
        )}

        {/* Loyalty portfolio */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>LOYALTY PORTFOLIO</Text>

          {data.portfolio.map((p) => {
            if (p.expanded) {
              return (
                <View key={p.id} style={[styles.programCardExpanded, { borderLeftColor: p.color }]}>
                  <View style={styles.programHeaderRow}>
                    <View style={styles.programLogoPlaceholder} />
                    <View style={styles.programHeaderInfo}>
                      <Text style={styles.programName}>{p.name}</Text>
                      <Text style={styles.programPoints}>{p.points.toLocaleString()} pts · {p.status}</Text>
                    </View>
                    <Text style={styles.chevron}>∧</Text>
                  </View>
                  <Text style={styles.tierLabel}>NEXT TIER: {p.next_tier}</Text>
                  <View style={styles.tierBar}>
                    <View style={[styles.tierFill, { flex: p.progress ?? 0, backgroundColor: p.color }]} />
                    <View style={{ flex: 1 - (p.progress ?? 0) }} />
                  </View>
                  <Text style={styles.tierPct}>{Math.round((p.progress ?? 0) * 100)}% COMPLETE</Text>
                  <View style={styles.programMetaRow}>
                    <View style={styles.programMetaCard}>
                      <Text style={styles.programMetaLabel}>LAST ACTIVITY</Text>
                      <Text style={styles.programMetaValue}>{p.last_activity}</Text>
                    </View>
                    <View style={styles.programMetaCard}>
                      <Text style={styles.programMetaLabel}>REDEMPTION</Text>
                      <Text style={styles.programMetaValue}>{p.redemption}</Text>
                    </View>
                  </View>
                </View>
              );
            }
            return (
              <View key={p.id} style={styles.programRow}>
                <Text style={styles.programRowEmoji}>{p.emoji}</Text>
                <View style={styles.programRowInfo}>
                  <Text style={styles.programRowName}>{p.name}</Text>
                  <Text style={styles.programRowPts}>{p.points.toLocaleString()} PTS · ${(p as any).cad?.toFixed(2)} VALUE</Text>
                </View>
                <Text style={styles.chevron}>›</Text>
              </View>
            );
          })}
        </View>

        {/* Discovery */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>DISCOVERY</Text>
          <View style={styles.discoveryCard}>
            <Pressable style={styles.discoveryPlusBtn}>
              <Text style={styles.discoveryPlus}>+</Text>
            </Pressable>
            <Text style={styles.discoveryTitle}>Connect Air Miles</Text>
            <Text style={styles.discoveryDesc}>Link your account to track travel rewards and flash offers automatically.</Text>
            <Pressable><Text style={styles.discoveryCta}>SCAN ACCOUNT →</Text></Pressable>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg.primary },
  scroll: { paddingHorizontal: 16, gap: 16, paddingBottom: 100 },

  sysBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, gap: 8 },
  sysLeft: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  termIcon: { fontSize: 14, color: Colors.gold },
  backIcon: { fontSize: 22, color: Colors.gold, width: 24 },
  brand: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 18, color: Colors.gold, letterSpacing: 1 },
  sysStatus: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.green, letterSpacing: 1, marginRight: 8 },
  avatarCircle: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },

  title: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 30, color: Colors.gold },

  totalCard: {
    backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 16, padding: 20, gap: 8,
  },
  totalLabel: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, letterSpacing: 2 },
  totalRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  totalAmount: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 52, color: Colors.gold, letterSpacing: -1 },
  totalDecimal: { fontFamily: 'JetBrainsMono-Regular', fontSize: 24, color: 'rgba(201,171,114,0.5)', marginBottom: 8 },
  totalCoins: { fontSize: 28, marginBottom: 4, marginLeft: 8 },

  expirySection: { gap: 8 },
  expirySectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  expirySectionLabel: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, letterSpacing: 2 },
  expiryAction: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.red, letterSpacing: 1 },
  expiryCard: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 14, padding: 14,
  },
  expiryLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  expiryLogoWrap: { width: 44, height: 44, borderRadius: 10, backgroundColor: 'rgba(201,171,114,0.15)', alignItems: 'center', justifyContent: 'center' },
  expiryInfo: { gap: 3 },
  expiryProgram: { fontFamily: 'DMSans-Bold', fontSize: 16, color: 'rgba(241,245,255,0.9)' },
  expiryValue: { fontFamily: 'JetBrainsMono-Regular', fontSize: 12, color: Colors.gold },
  expiryBadge: { backgroundColor: Colors.red, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, alignItems: 'center' },
  expiryBadgeText: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: '#fff', letterSpacing: 0.5, textAlign: 'center' },
  protectBtn: { backgroundColor: Colors.gold, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, alignItems: 'center' },
  protectText: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: '#08090D', fontWeight: '700', letterSpacing: 0.5, textAlign: 'center' },

  section: { gap: 10 },
  sectionLabel: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, letterSpacing: 2 },

  programCardExpanded: {
    backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 14, padding: 16, gap: 10,
    borderLeftWidth: 3,
  },
  programHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  programLogoPlaceholder: { width: 36, height: 22, backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 4 },
  programHeaderInfo: { flex: 1, gap: 2 },
  programName: { fontFamily: 'DMSans-Bold', fontSize: 15, color: 'rgba(241,245,255,0.9)' },
  programPoints: { fontFamily: 'JetBrainsMono-Regular', fontSize: 10, color: Colors.text.tertiary },
  chevron: { fontFamily: 'DMSans-Regular', fontSize: 16, color: Colors.text.tertiary },
  tierLabel: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, letterSpacing: 1 },
  tierBar: { flexDirection: 'row', height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.1)', overflow: 'hidden' },
  tierFill: { height: 3, borderRadius: 2 },
  tierPct: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.gold, letterSpacing: 1, textAlign: 'right' },
  programMetaRow: { flexDirection: 'row', gap: 10 },
  programMetaCard: { flex: 1, backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 10, padding: 10, gap: 4 },
  programMetaLabel: { fontFamily: 'JetBrainsMono-Regular', fontSize: 8, color: Colors.text.tertiary, letterSpacing: 1 },
  programMetaValue: { fontFamily: 'DMSans-Regular', fontSize: 13, color: 'rgba(241,245,255,0.75)' },

  programRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 14, padding: 14,
  },
  programRowEmoji: { fontSize: 22 },
  programRowInfo: { flex: 1, gap: 3 },
  programRowName: { fontFamily: 'DMSans-Bold', fontSize: 15, color: 'rgba(241,245,255,0.85)' },
  programRowPts: { fontFamily: 'JetBrainsMono-Regular', fontSize: 10, color: Colors.text.tertiary },

  discoveryCard: {
    borderWidth: 1.5, borderColor: 'rgba(99,130,255,0.3)',
    borderStyle: 'dashed', borderRadius: 16,
    padding: 20, alignItems: 'center', gap: 10,
  },
  discoveryPlusBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center', justifyContent: 'center',
  },
  discoveryPlus: { fontSize: 24, color: 'rgba(241,245,255,0.4)' },
  discoveryTitle: { fontFamily: 'DMSans-Bold', fontSize: 18, color: 'rgba(241,245,255,0.9)', textAlign: 'center' },
  discoveryDesc: { fontFamily: 'DMSans-Regular', fontSize: 14, color: Colors.text.tertiary, textAlign: 'center', lineHeight: 20 },
  discoveryCta: { fontFamily: 'JetBrainsMono-Regular', fontSize: 11, color: Colors.gold, letterSpacing: 1.5 },
});

const veloLocalStyles = StyleSheet.create({
  card: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: '#1A1108',
    borderRadius: 18, padding: 14,
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.25)',
    overflow: 'hidden',
    marginVertical: 4,
  },
  cardPressed: { transform: [{ scale: 0.99 }] },
  glow: {
    position: 'absolute', width: 200, height: 200, borderRadius: 100,
    backgroundColor: 'rgba(201,171,114,0.18)',
    top: -90, right: -70,
  },
  left: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconWrap: {
    width: 44, height: 44, borderRadius: 12,
    backgroundColor: 'rgba(201,171,114,0.12)',
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.3)',
    alignItems: 'center', justifyContent: 'center',
  },
  maple: { fontSize: 22 },
  tagRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tag: { fontFamily: 'JetBrainsMono-Medium', fontSize: 9, color: Colors.gold, letterSpacing: 1.8 },
  multTag: {
    backgroundColor: 'rgba(201,171,114,0.18)',
    paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4,
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.35)',
  },
  multTagText: { fontFamily: 'JetBrainsMono-Medium', fontSize: 9, color: Colors.gold, letterSpacing: 0.5 },
  title: { fontFamily: 'DMSans-Bold', fontSize: 14, color: '#F1F5FF' },
  sub: { fontFamily: 'DMSans-Regular', fontSize: 12, color: 'rgba(241,245,255,0.55)' },
  arrow: { fontSize: 22, color: Colors.gold, paddingRight: 4 },
});
