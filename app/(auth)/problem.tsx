import { View, Text, StyleSheet, Pressable } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';

function ProgressPips({ active = 0 }: { active?: number }) {
  return (
    <View style={pip.row}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={[pip.base, i === active ? pip.active : pip.inactive]} />
      ))}
    </View>
  );
}

const pip = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  base: { height: 3, borderRadius: 2 },
  active: { width: 32, backgroundColor: Colors.gold },
  inactive: { width: 18, backgroundColor: 'rgba(201,171,114,0.28)' },
});

const LOSSES = [
  {
    id: 'missed',
    label: 'MISSED PAYMENT',
    title: 'TD Visa due',
    amount: '-$420',
    sub: 'LATE FEES + INT.',
    color: Colors.red,
    accent: false,
  },
  {
    id: 'points',
    label: 'POINTS LEAKAGE',
    title: 'Aeroplan expiring',
    amount: '-$683',
    sub: 'VALUATION LOSS',
    color: Colors.amber,
    accent: true,
  },
  {
    id: 'idle',
    label: 'IDLE CAPITAL',
    title: 'TFSA unused',
    amount: '-$750',
    sub: 'OPPORTUNITY COST',
    color: '#637DFF',
    accent: false,
  },
];

export default function ProblemScreen() {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom + 16 }]}>
      {/* Nav */}
      <View style={styles.nav}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={styles.navBack}>←</Text>
        </Pressable>
        <Text style={styles.navBrand}>KLAR</Text>
        <View style={{ width: 24 }} />
      </View>

      {/* Hero */}
      <View style={styles.hero}>
        <Text style={styles.heroLine1}>You're losing</Text>
        <View style={styles.heroMixed}>
          <Text style={styles.heroHighlight}>thousands </Text>
          <Text style={styles.heroLine1}>without</Text>
        </View>
        <Text style={styles.heroLine1}>knowing it.</Text>
      </View>

      {/* Loss cards */}
      <View style={styles.cards}>
        {LOSSES.map((l) => (
          <View
            key={l.id}
            style={[
              styles.lossCard,
              l.accent && { borderLeftWidth: 3, borderLeftColor: Colors.gold },
            ]}
          >
            <View style={styles.lossLeft}>
              <Text style={[styles.lossLabel, { color: l.color }]}>{l.label}</Text>
              <Text style={styles.lossTitle}>{l.title}</Text>
            </View>
            <View style={styles.lossRight}>
              <Text style={[styles.lossAmount, { color: l.color }]}>{l.amount}</Text>
              <Text style={[styles.lossSub, { color: l.color }]}>{l.sub}</Text>
            </View>
          </View>
        ))}
      </View>

      {/* Total */}
      <View style={styles.totalBlock}>
        <Text style={styles.totalAmount}>$1,853+</Text>
        <Text style={styles.totalSub}>quietly slipping away every year</Text>
      </View>

      {/* Pips */}
      <ProgressPips active={1} />

      {/* CTA */}
      <View style={styles.bottom}>
        <Pressable
          style={({ pressed }) => [styles.cta, pressed && styles.ctaPressed]}
          onPress={() => router.push('/(auth)/promise')}
          accessibilityRole="button"
          accessibilityLabel="Stop the bleed"
        >
          <View style={styles.ctaShadow} />
          <View style={styles.ctaInner}>
            <Text style={styles.ctaText}>STOP THE BLEED</Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#08090D', gap: 24 },

  nav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 8,
  },
  navBack: { fontSize: 20, color: 'rgba(241,245,255,0.45)' },
  navBrand: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 22,
    color: Colors.gold,
    letterSpacing: 1,
  },

  hero: { paddingHorizontal: 28, gap: 0 },
  heroLine1: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 38,
    color: 'rgba(241,245,255,0.92)',
    lineHeight: 48,
  },
  heroMixed: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap' },
  heroHighlight: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 38,
    color: Colors.gold,
    lineHeight: 48,
  },

  cards: { paddingHorizontal: 20, gap: 10 },
  lossCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 14,
    padding: 16,
    overflow: 'hidden',
  },
  lossLeft: { gap: 4 },
  lossLabel: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    letterSpacing: 1.5,
  },
  lossTitle: {
    fontFamily: 'DMSans-Regular',
    fontSize: 18,
    color: 'rgba(241,245,255,0.92)',
  },
  lossRight: { alignItems: 'flex-end', gap: 4 },
  lossAmount: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 28,
    letterSpacing: -0.5,
  },
  lossSub: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    letterSpacing: 1,
  },

  totalBlock: { alignItems: 'center', gap: 6 },
  totalAmount: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 56,
    color: '#E8776A',
    letterSpacing: -1,
  },
  totalSub: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 15,
    color: Colors.gold,
    opacity: 0.8,
  },

  bottom: { paddingHorizontal: 24, marginTop: 4 },

  cta: { position: 'relative' },
  ctaPressed: { transform: [{ translateY: 3 }] },
  ctaShadow: {
    position: 'absolute',
    top: 5, left: 4, right: -4, bottom: -5,
    backgroundColor: Colors.gold,
    borderRadius: 50,
    opacity: 0.35,
  },
  ctaInner: {
    backgroundColor: Colors.gold,
    borderRadius: 50,
    paddingVertical: 20,
    alignItems: 'center',
  },
  ctaText: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 13,
    letterSpacing: 2.5,
    color: '#08090D',
    fontWeight: '700',
  },
});
