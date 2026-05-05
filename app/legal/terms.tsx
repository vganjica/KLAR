import { View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { Fonts } from '@/constants/typography';

// Placeholder until lawyer-drafted Terms of Service. Covers the key concepts
// (referral fees, financial advice disclaimer, Smart Split mechanics) so users
// during beta have something legitimate to read.

export default function TermsScreen() {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.nav}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={styles.back}>←</Text>
        </Pressable>
        <Text style={styles.title}>Terms</Text>
        <View style={{ width: 28 }} />
      </View>

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.draftPill}>
          <Text style={styles.draftText}>DRAFT — pending legal review</Text>
        </View>

        <Text style={styles.h1}>Terms of Service</Text>
        <Text style={styles.p}>By using KLAR, you agree to the following.</Text>

        <Text style={styles.h2}>KLAR is not a bank</Text>
        <Text style={styles.p}>
          We help you optimise payments to your existing credit cards. We do not hold your money or issue credit. Payments are processed by licensed Canadian payment providers.
        </Text>

        <Text style={styles.h2}>Smart Split</Text>
        <Text style={styles.p}>
          Smart Split allocates one payment across your selected cards using a deterministic algorithm: minimums first, then proportional to balance. We do not guarantee any specific score outcome — we only execute the allocation you approve.
        </Text>

        <Text style={styles.h2}>Recommendations</Text>
        <Text style={styles.p}>
          Financial product suggestions in "Recommended for you" are not personal financial advice. KLAR may earn a referral fee if you apply. We disclose this on every recommendation per FCAC guidance. We never receive your personal data from partners.
        </Text>

        <Text style={styles.h2}>KLAR Coins</Text>
        <Text style={styles.p}>
          KLAR Coins are reward points, not currency. They have no cash value, are non-transferable, and can only be redeemed within the KLAR Store. Coin balances may be adjusted in cases of fraud or error.
        </Text>

        <Text style={styles.h2}>Limitation of liability</Text>
        <Text style={styles.p}>
          To the extent permitted by Canadian law, KLAR is not liable for missed payments caused by upstream banking-rail failures, account-connection issues with Flinks, or user-entered amount errors. We will work with you to resolve disputes in good faith.
        </Text>

        <Text style={styles.h2}>Changes</Text>
        <Text style={styles.p}>
          We will notify you in-app and by email at least 30 days before any material change to these terms.
        </Text>

        <Text style={styles.disclaimer}>
          This is a working draft. The final ToS will be drafted and reviewed by a Canadian fintech lawyer before public launch.
        </Text>
      </ScrollView>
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
  disclaimer: { fontFamily: Fonts.sansRegular, fontSize: 12, color: Colors.text.tertiary, marginTop: 24, lineHeight: 18 },
});
