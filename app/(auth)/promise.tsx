import { View, Text, StyleSheet, Pressable, Dimensions } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';

const { width } = Dimensions.get('window');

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

interface FeatureCard {
  icon: string;
  iconBg: string;
  iconColor: string;
  title: string;
  body: string;
  badge: string;
  badgeColor: string;
}

import { BrandedIcon, IconName, IconTheme } from '@/components/ui/BrandedIcon';

interface FeatureCardWithIcon {
  iconName: IconName;
  iconTheme: IconTheme;
  title: string;
  body: string;
  badge: string;
  badgeColor: string;
}

const FEATURES: FeatureCardWithIcon[] = [
  {
    iconName: 'card',
    iconTheme: 'blue',
    title: 'AI Smart Split',
    body: 'Automated tax and savings allocation across vaults.',
    badge: '0.04ms',
    badgeColor: 'rgba(99,130,255,0.85)',
  },
  {
    iconName: 'shield',
    iconTheme: 'green',
    title: 'Expiry Guardian',
    body: 'Never lose points. AI tracks and alerts before rewards expire.',
    badge: 'ACTIVE',
    badgeColor: Colors.amber,
  },
  {
    iconName: 'trending',
    iconTheme: 'lavender',
    title: 'Financial Insights',
    body: 'Editorial-grade data visualization of your net worth.',
    badge: '24/7',
    badgeColor: 'rgba(165,147,240,0.95)',
  },
];

export default function PromiseScreen() {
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
        <Text style={styles.heroText}>
          One app. Everything you've earned, protected.
        </Text>
        <Text style={styles.heroSub}>
          Securely connect your bank with AI encryption to monitor assets, track rewards, and shield your wealth.
        </Text>
      </View>

      {/* Feature cards */}
      <View style={styles.cards}>
        {FEATURES.map((f) => (
          <View key={f.title} style={styles.card}>
            <BrandedIcon name={f.iconName} theme={f.iconTheme} size={48} />
            <View style={styles.cardBody}>
              <Text style={styles.cardTitle}>{f.title}</Text>
              <Text style={styles.cardText}>{f.body}</Text>
            </View>
            <Text style={[styles.badge, { color: f.badgeColor }]}>{f.badge}</Text>
          </View>
        ))}
      </View>

      {/* Pips */}
      <ProgressPips active={2} />

      {/* CTA */}
      <View style={styles.bottom}>
        <Pressable
          style={({ pressed }) => [styles.cta, pressed && styles.ctaPressed]}
          onPress={() => router.push('/(auth)/phone')}
          accessibilityRole="button"
          accessibilityLabel="Own every dollar, start free"
        >
          <View style={styles.ctaShadow} />
          <View style={styles.ctaInner}>
            <Text style={styles.ctaText}>OWN EVERY DOLLAR — START FREE</Text>
          </View>
        </Pressable>

        <Text style={styles.legal}>
          SECURE 256-BIT AES ENCRYPTION. READ-ONLY ACCESS TO BANKING DATA.{'\n'}STANDARD BANK-LEVEL SECURITY PROTOCOLS APPLY.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#08090D', gap: 20 },

  nav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 8,
  },
  navBack: { fontSize: 20, color: Colors.gold },
  navBrand: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 22,
    color: Colors.gold,
    letterSpacing: 1,
  },

  hero: { paddingHorizontal: 28, gap: 14, alignItems: 'center' },
  heroText: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 34,
    color: Colors.gold,
    textAlign: 'center',
    lineHeight: 42,
  },
  heroSub: {
    fontFamily: 'DMSans-Regular',
    fontSize: 15,
    color: 'rgba(241,245,255,0.60)',
    textAlign: 'center',
    lineHeight: 22,
  },

  cards: { paddingHorizontal: 20, gap: 12 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 16,
    padding: 16,
  },
  iconBox: {
    width: 44, height: 44, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
  },
  iconEmoji: { fontSize: 20 },
  cardBody: { flex: 1, gap: 4 },
  cardTitle: {
    fontFamily: 'DMSans-Bold',
    fontSize: 15,
    color: 'rgba(241,245,255,0.92)',
  },
  cardText: {
    fontFamily: 'DMSans-Regular',
    fontSize: 13,
    color: 'rgba(241,245,255,0.52)',
    lineHeight: 18,
  },
  badge: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 10,
    letterSpacing: 0.5,
    flexShrink: 0,
  },

  bottom: { paddingHorizontal: 24, gap: 14, marginTop: 4 },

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
    letterSpacing: 2,
    color: '#08090D',
    fontWeight: '700',
    textAlign: 'center',
  },

  legal: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 8,
    color: 'rgba(241,245,255,0.25)',
    textAlign: 'center',
    letterSpacing: 0.5,
    lineHeight: 13,
  },
});
