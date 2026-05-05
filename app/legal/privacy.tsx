import { View, Text, StyleSheet, Pressable, ScrollView, Linking } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { Fonts } from '@/constants/typography';

// Placeholder until lawyer-reviewed PIPEDA + Quebec Law 25 policy is drafted.
// Surfaces the data we collect and why, with the right of access / erasure CTAs
// already wired in Settings.

export default function PrivacyScreen() {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.nav}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={styles.back}>←</Text>
        </Pressable>
        <Text style={styles.title}>Privacy</Text>
        <View style={{ width: 28 }} />
      </View>

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.draftPill}>
          <Text style={styles.draftText}>DRAFT — pending legal review</Text>
        </View>

        <Text style={styles.h1}>Privacy at KLAR</Text>
        <Text style={styles.p}>
          We collect only the financial data we need to help you pay smarter. All data is stored on Canadian servers (ca-central-1). We never sell or share your information with advertisers.
        </Text>

        <Text style={styles.h2}>What we collect</Text>
        <Bullet>Phone number (for sign-in)</Bullet>
        <Bullet>Legal name, date of birth, address, postal code (FINTRAC requirement)</Bullet>
        <Bullet>Bank and credit card data via Flinks (read-only, with your consent)</Bullet>
        <Bullet>Transaction categorisation (to power Insights)</Bullet>
        <Bullet>Credit score from Equifax (with your consent, soft pull only)</Bullet>

        <Text style={styles.h2}>How long we keep it</Text>
        <Bullet>Transaction history: 12 months sliding window</Bullet>
        <Bullet>Authentication attempts: 90 days</Bullet>
        <Bullet>Idempotency keys: 24 hours</Bullet>
        <Bullet>Profile + payment records: until you delete your account</Bullet>

        <Text style={styles.h2}>Your rights (PIPEDA + Quebec Law 25)</Text>
        <Bullet>Right of access — download all your data anytime from Settings</Bullet>
        <Bullet>Right of erasure — delete your account with a 30-day grace period</Bullet>
        <Bullet>Right to know about automated decisions — our recommendation engine uses deterministic rules, no opaque ML</Bullet>

        <Text style={styles.h2}>Contact</Text>
        <Pressable onPress={() => Linking.openURL('mailto:privacy@velo.example')}>
          <Text style={styles.link}>privacy@velo.example</Text>
        </Pressable>

        <Text style={styles.disclaimer}>
          This is a working draft. The final policy will be reviewed by a Canadian privacy lawyer before public launch.
        </Text>
      </ScrollView>
    </View>
  );
}

function Bullet({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.bulletRow}>
      <Text style={styles.bulletDot}>·</Text>
      <Text style={styles.bullet}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg.primary },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 14 },
  back: { fontSize: 24, color: Colors.gold, width: 28 },
  title: { fontFamily: Fonts.serifItalic, fontSize: 22, color: Colors.gold },
  scroll: { paddingHorizontal: 22, gap: 14 },
  draftPill: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(245,158,11,0.14)',
    borderWidth: 1, borderColor: 'rgba(245,158,11,0.4)',
    borderRadius: 50, paddingHorizontal: 12, paddingVertical: 5,
  },
  draftText: { fontFamily: Fonts.monoMedium, fontSize: 9, color: Colors.amber, letterSpacing: 1.5 },
  h1: { fontFamily: Fonts.serifItalic, fontSize: 28, color: Colors.text.primary, marginTop: 4 },
  h2: { fontFamily: Fonts.sansBold, fontSize: 15, color: Colors.gold, marginTop: 16, letterSpacing: 0.3 },
  p: { fontFamily: Fonts.sansRegular, fontSize: 14, color: Colors.text.secondary, lineHeight: 22 },
  bulletRow: { flexDirection: 'row', gap: 10, paddingLeft: 4 },
  bulletDot: { fontFamily: Fonts.sansBold, fontSize: 14, color: Colors.gold, lineHeight: 22 },
  bullet: { flex: 1, fontFamily: Fonts.sansRegular, fontSize: 14, color: Colors.text.secondary, lineHeight: 22 },
  link: { fontFamily: Fonts.sansBold, fontSize: 14, color: Colors.blue },
  disclaimer: { fontFamily: Fonts.sansRegular, fontSize: 12, color: Colors.text.tertiary, marginTop: 24, lineHeight: 18 },
});
