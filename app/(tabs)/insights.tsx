import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Circle, Polyline } from 'react-native-svg';
import { Colors } from '@/constants/colors';
import { Fonts } from '@/constants/typography';
import { useHomeDashboard } from '@/data/useHomeDashboard';
import { useCreditScore } from '@/data/useCreditScore';

// Insights tab — honest "Coming Soon" until Flinks Enrich transaction data
// is wired (Sprint 4D). We surface the real signals we already have
// (credit score, card count, total balance, utilization) and TODO-flag the
// rest so users see a credible roadmap, not made-up numbers.

interface UpcomingFeature {
  icon: React.FC<{ color: string }>;
  iconColor: string;
  iconBg: string;
  title: string;
  body: string;
  status: string;
}

function ChartIcon({ color }: { color: string }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Polyline points="3,17 9,11 13,15 21,7" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      <Polyline points="15,7 21,7 21,13" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
function PieIcon({ color }: { color: string }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={1.8} />
      <Path d="M12 3v9h9" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}
function BotIcon({ color }: { color: string }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Path d="M5 9.5a2 2 0 012-2h10a2 2 0 012 2v7a2 2 0 01-2 2H7a2 2 0 01-2-2v-7z" stroke={color} strokeWidth={1.8} />
      <Circle cx={9} cy={13} r={1.2} fill={color} />
      <Circle cx={15} cy={13} r={1.2} fill={color} />
      <Path d="M12 5v2.5" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}
function GraphIcon({ color }: { color: string }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Path d="M4 20V8M10 20v-6M16 20V4M22 20H2" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

const UPCOMING: UpcomingFeature[] = [
  { icon: PieIcon,   iconColor: '#637DFF',     iconBg: 'rgba(99,130,255,0.10)', title: 'Spending breakdown',         body: 'See where your money goes — groceries, bills, dining, travel — auto-categorised from your bank transactions.',     status: 'Soon · Q3 2026' },
  { icon: BotIcon,   iconColor: Colors.gold,   iconBg: 'rgba(201,171,114,0.10)', title: 'AI savings advisor',         body: 'Personalised upgrade and saving recommendations from your real spending patterns — not assumptions.',                status: 'Soon · Q3 2026' },
  { icon: GraphIcon, iconColor: Colors.green,  iconBg: 'rgba(34,197,94,0.10)',   title: 'TFSA & RRSP gap analysis',   body: "We'll calculate your unused contribution room and suggest where to put it.",                                          status: 'Soon · Q4 2026' },
  { icon: ChartIcon, iconColor: Colors.amber,  iconBg: 'rgba(245,158,11,0.10)',  title: 'Score-impact simulator',     body: 'Model how paying down a card or transferring a balance moves your score before you act.',                              status: 'Soon · Q4 2026' },
];

export default function InsightsScreen() {
  const insets = useSafeAreaInsets();
  const { data: dashboard } = useHomeDashboard();
  const { data: score } = useCreditScore();

  const cards = dashboard?.credit_cards ?? [];
  const totalBalance = cards.reduce((s, c) => s + Number(c.balance ?? 0), 0);
  const totalLimit = cards.reduce((s, c) => s + Number(c.credit_limit ?? 0), 0);
  const utilization = totalLimit > 0 ? Math.round((totalBalance / totalLimit) * 100) : 0;

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={styles.brand}>Insights</Text>
        <View style={styles.previewPill}>
          <Text style={styles.previewPillText}>EARLY ACCESS</Text>
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 100 }]}>
        <View style={styles.hero}>
          <Text style={styles.kicker}>KLAR INSIGHTS · COMING SOON</Text>
          <Text style={styles.headline}>Smarter money,{'\n'}automatically.</Text>
          <Text style={styles.sub}>
            Once your bank is connected and 30 days of transactions are in, this tab fills with personalised insights based on your actual spending — not assumptions.
          </Text>
        </View>

        <Text style={styles.sectionLabel}>WHAT WE KNOW TODAY</Text>
        <View style={styles.realRow}>
          <View style={styles.realCell}>
            <Text style={styles.realLabel}>CREDIT SCORE</Text>
            <Text style={styles.realValue}>{score?.score ?? '—'}</Text>
            <Text style={styles.realHint}>{score?.bureau === 'equifax' ? 'EQUIFAX' : '—'}</Text>
          </View>
          <View style={styles.realDivider} />
          <View style={styles.realCell}>
            <Text style={styles.realLabel}>UTILIZATION</Text>
            <Text style={styles.realValue}>{totalLimit > 0 ? `${utilization}%` : '—'}</Text>
            <Text style={[styles.realHint, utilization > 30 && { color: Colors.amber }]}>
              {totalLimit > 0 ? (utilization <= 30 ? 'HEALTHY' : 'HIGH') : 'NO DATA'}
            </Text>
          </View>
          <View style={styles.realDivider} />
          <View style={styles.realCell}>
            <Text style={styles.realLabel}>CARDS</Text>
            <Text style={styles.realValue}>{cards.length}</Text>
            <Text style={styles.realHint}>CONNECTED</Text>
          </View>
        </View>

        <Text style={styles.sectionLabel}>WHAT'S COMING</Text>
        <View style={{ gap: 10 }}>
          {UPCOMING.map((f) => (
            <View key={f.title} style={styles.feature}>
              <View style={[styles.featureIcon, { backgroundColor: f.iconBg, borderColor: `${f.iconColor}55` }]}>
                <f.icon color={f.iconColor} />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <View style={styles.featureHeader}>
                  <Text style={styles.featureTitle}>{f.title}</Text>
                  <Text style={[styles.featureStatus, { color: f.iconColor }]}>{f.status}</Text>
                </View>
                <Text style={styles.featureBody}>{f.body}</Text>
              </View>
            </View>
          ))}
        </View>

        {cards.length === 0 && (
          <Pressable
            onPress={() => router.push('/(auth)/bank-detection')}
            style={({ pressed }) => [styles.cta, pressed && { transform: [{ translateY: 2 }] }]}
          >
            <View style={styles.ctaShadow} />
            <View style={styles.ctaInner}>
              <Text style={styles.ctaText}>Connect your bank to start →</Text>
            </View>
          </Pressable>
        )}

        <Text style={styles.disclaimer}>
          We never sell or share your transaction data. Insights are computed on your account and visible only to you.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg.primary },

  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingVertical: 14,
  },
  brand: { fontFamily: Fonts.serifItalic, fontSize: 26, color: Colors.gold },
  previewPill: {
    backgroundColor: 'rgba(201,171,114,0.12)',
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.3)',
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 50,
  },
  previewPillText: { fontFamily: Fonts.monoMedium, fontSize: 9, color: Colors.gold, letterSpacing: 1.4 },

  scroll: { paddingHorizontal: 20, gap: 22 },

  hero: { gap: 8, marginTop: 4 },
  kicker: { fontFamily: Fonts.monoMedium, fontSize: 10, color: Colors.text.secondary, letterSpacing: 2 },
  headline: { fontFamily: Fonts.sansBold, fontSize: 30, color: Colors.text.primary, lineHeight: 38 },
  sub: { fontFamily: Fonts.sansRegular, fontSize: 14, color: Colors.text.secondary, lineHeight: 21 },

  sectionLabel: {
    fontFamily: Fonts.monoMedium, fontSize: 10,
    color: Colors.text.secondary, letterSpacing: 2,
  },

  realRow: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.bg.surface1,
    borderWidth: 1, borderColor: Colors.border.subtle,
    borderRadius: 16, paddingVertical: 16,
  },
  realCell: { flex: 1, alignItems: 'center', gap: 4 },
  realLabel: { fontFamily: Fonts.monoMedium, fontSize: 9, color: Colors.text.tertiary, letterSpacing: 1.5 },
  realValue: { fontFamily: Fonts.serifItalic, fontSize: 30, color: Colors.gold, lineHeight: 34 },
  realHint: { fontFamily: Fonts.monoRegular, fontSize: 9, color: Colors.green, letterSpacing: 1 },
  realDivider: { width: 1, height: 40, backgroundColor: Colors.border.subtle },

  feature: {
    flexDirection: 'row', gap: 14, alignItems: 'flex-start',
    backgroundColor: Colors.bg.surface1,
    borderWidth: 1, borderColor: Colors.border.subtle,
    borderRadius: 14, padding: 14,
  },
  featureIcon: {
    width: 44, height: 44, borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  featureHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  featureTitle: { flex: 1, fontFamily: Fonts.sansBold, fontSize: 15, color: Colors.text.primary },
  featureStatus: { fontFamily: Fonts.monoMedium, fontSize: 9, letterSpacing: 1.2 },
  featureBody: { fontFamily: Fonts.sansRegular, fontSize: 13, color: Colors.text.secondary, lineHeight: 19 },

  cta: { position: 'relative', marginTop: 8 },
  ctaShadow: {
    position: 'absolute', top: 5, left: 4, right: -4, bottom: -5,
    backgroundColor: Colors.gold, borderRadius: 50, opacity: 0.35,
  },
  ctaInner: { backgroundColor: Colors.gold, borderRadius: 50, paddingVertical: 16, alignItems: 'center' },
  ctaText: { fontFamily: Fonts.sansBold, fontSize: 14, color: Colors.bg.primary },

  disclaimer: {
    fontFamily: Fonts.sansRegular, fontSize: 11, color: Colors.text.tertiary,
    textAlign: 'center', lineHeight: 16, paddingHorizontal: 20,
  },
});
