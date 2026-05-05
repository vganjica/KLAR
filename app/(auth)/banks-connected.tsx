import { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Pressable, Animated, Easing } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { Fonts } from '@/constants/typography';
import { haptics } from '@/lib/haptics';
import { useAuthStore } from '@/stores/authStore';
import { registerForPush } from '@/lib/push';

// Post-Flinks success screen. Shows what was connected and routes to dashboard.
// This used to be a 404 — bank-detection.tsx routed here but the file didn't exist.

export default function BanksConnectedScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ cards?: string; accounts?: string; institution?: string }>();

  const cardCount = Number(params.cards ?? 0);
  const acctCount = Number(params.accounts ?? 0);
  const institution = params.institution ?? 'your bank';

  const checkScale = useRef(new Animated.Value(0)).current;
  const fadeIn = useRef(new Animated.Value(0)).current;

  const userId = useAuthStore((s) => s.user?.id ?? null);

  useEffect(() => {
    haptics.success();
    Animated.sequence([
      Animated.timing(checkScale, { toValue: 1.15, duration: 280, easing: Easing.out(Easing.back(2)), useNativeDriver: true }),
      Animated.timing(checkScale, { toValue: 1.0, duration: 120, useNativeDriver: true }),
    ]).start();
    Animated.timing(fadeIn, { toValue: 1, duration: 380, delay: 180, useNativeDriver: true }).start();

    // Ask for push permission now — natural moment, user just connected their bank.
    // No-op if expo-notifications isn't installed yet.
    if (userId) {
      registerForPush(userId).catch(() => { /* user denied or unsupported — silent */ });
    }
  }, [userId]);

  return (
    <View style={[styles.container, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24 }]}>
      <View style={{ flex: 1 }} />

      <Animated.View style={[styles.badge, { transform: [{ scale: checkScale }] }]}>
        <Text style={styles.check}>✓</Text>
      </Animated.View>

      <Animated.View style={{ opacity: fadeIn, alignItems: 'center', gap: 14, paddingHorizontal: 32 }}>
        <Text style={styles.kicker}>SECURE LINK COMPLETE</Text>
        <Text style={styles.headline}>You're connected.</Text>
        <Text style={styles.sub}>
          {institution} is now linked. We brought in your accounts and your dashboard is ready.
        </Text>

        <View style={styles.statsRow}>
          {cardCount > 0 && (
            <View style={styles.statBlock}>
              <Text style={styles.statValue}>{cardCount}</Text>
              <Text style={styles.statLabel}>{cardCount === 1 ? 'CARD' : 'CARDS'}</Text>
            </View>
          )}
          {acctCount > 0 && (
            <>
              {cardCount > 0 && <View style={styles.statDivider} />}
              <View style={styles.statBlock}>
                <Text style={styles.statValue}>{acctCount}</Text>
                <Text style={styles.statLabel}>{acctCount === 1 ? 'ACCOUNT' : 'ACCOUNTS'}</Text>
              </View>
            </>
          )}
        </View>
      </Animated.View>

      <View style={{ flex: 1 }} />

      <View style={styles.ctaWrap}>
        <Pressable
          onPress={() => router.replace('/(tabs)')}
          style={({ pressed }) => [styles.cta, pressed && { transform: [{ translateY: 2 }] }]}
        >
          <View style={styles.ctaShadow} />
          <View style={styles.ctaInner}>
            <Text style={styles.ctaText}>See my dashboard →</Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg.primary, alignItems: 'center' },
  badge: {
    width: 96, height: 96, borderRadius: 48,
    backgroundColor: 'rgba(34,197,94,0.18)',
    borderWidth: 2, borderColor: Colors.green,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: Colors.green, shadowOpacity: 0.4, shadowRadius: 24, shadowOffset: { width: 0, height: 0 },
    marginBottom: 28,
  },
  check: { fontFamily: Fonts.sansBold, fontSize: 50, color: Colors.green },
  kicker: { fontFamily: Fonts.monoMedium, fontSize: 10, color: Colors.green, letterSpacing: 2.5 },
  headline: { fontFamily: Fonts.serifItalic, fontSize: 36, color: Colors.gold, textAlign: 'center' },
  sub: { fontFamily: Fonts.sansRegular, fontSize: 15, color: Colors.text.secondary, textAlign: 'center', lineHeight: 22, maxWidth: 320 },
  statsRow: {
    flexDirection: 'row', alignItems: 'center', gap: 0,
    backgroundColor: Colors.bg.surface1,
    borderWidth: 1, borderColor: Colors.border.subtle,
    borderRadius: 14, paddingVertical: 16, paddingHorizontal: 24,
    marginTop: 12,
  },
  statBlock: { paddingHorizontal: 20, alignItems: 'center', gap: 4 },
  statValue: { fontFamily: Fonts.serifItalic, fontSize: 32, color: Colors.gold, lineHeight: 36 },
  statLabel: { fontFamily: Fonts.monoMedium, fontSize: 9, color: Colors.text.secondary, letterSpacing: 1.5 },
  statDivider: { width: 1, height: 36, backgroundColor: Colors.border.subtle },
  ctaWrap: { width: '100%', paddingHorizontal: 24 },
  cta: { position: 'relative' },
  ctaShadow: {
    position: 'absolute', top: 5, left: 4, right: -4, bottom: -5,
    backgroundColor: Colors.gold, borderRadius: 50, opacity: 0.35,
  },
  ctaInner: { backgroundColor: Colors.gold, borderRadius: 50, paddingVertical: 18, alignItems: 'center' },
  ctaText: { fontFamily: Fonts.sansBold, fontSize: 15, color: Colors.bg.primary },
});
