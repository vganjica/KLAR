import { useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, Pressable, Animated, Easing, Share,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { Fonts } from '@/constants/typography';
import { haptics } from '@/lib/haptics';

// Receipt shown after a successful redemption. Pulls the params encoded by
// the store screen on navigate; renders the code (if any), expiry, instruction.

export default function RedemptionSuccessScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    title?: string; subtitle?: string; icon?: string; cost?: string;
    code?: string; instruction?: string; expiresAt?: string;
    cadValue?: string; balanceAfter?: string;
  }>();

  const checkScale = useRef(new Animated.Value(0)).current;
  const fadeIn = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    haptics.success();
    Animated.sequence([
      Animated.timing(checkScale, { toValue: 1.2, duration: 280, easing: Easing.out(Easing.back(2)), useNativeDriver: true }),
      Animated.timing(checkScale, { toValue: 1.0, duration: 120, useNativeDriver: true }),
    ]).start();
    Animated.timing(fadeIn, { toValue: 1, duration: 380, delay: 180, useNativeDriver: true }).start();
  }, []);

  const copyCode = async () => {
    if (!params.code) return;
    haptics.light();
    try {
      await Share.share({ message: params.code });
    } catch {
      // share dismissed
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
      <View style={styles.spacer} />

      {/* Success badge */}
      <Animated.View style={[styles.badge, { transform: [{ scale: checkScale }] }]}>
        <Text style={styles.check}>✓</Text>
      </Animated.View>

      <Animated.View style={{ opacity: fadeIn, gap: 16, alignItems: 'center', paddingHorizontal: 24 }}>
        <Text style={styles.kicker}>REDEMPTION COMPLETE</Text>
        <Text style={styles.title}>{params.title ?? 'Redeemed'}</Text>
        {!!params.subtitle && <Text style={styles.subtitle}>{params.subtitle}</Text>}

        {/* Cost summary */}
        <View style={styles.summaryRow}>
          <View style={styles.summaryCell}>
            <Text style={styles.summaryLabel}>SPENT</Text>
            <Text style={styles.summaryVal}>{params.cost ?? '—'} VC</Text>
          </View>
          {params.balanceAfter && (
            <>
              <View style={styles.summaryDivider} />
              <View style={styles.summaryCell}>
                <Text style={styles.summaryLabel}>BALANCE</Text>
                <Text style={styles.summaryVal}>{Number(params.balanceAfter).toLocaleString()} VC</Text>
              </View>
            </>
          )}
          {params.cadValue && (
            <>
              <View style={styles.summaryDivider} />
              <View style={styles.summaryCell}>
                <Text style={styles.summaryLabel}>VALUE</Text>
                <Text style={styles.summaryVal}>${Number(params.cadValue).toFixed(2)}</Text>
              </View>
            </>
          )}
        </View>

        {/* Code box */}
        {!!params.code && (
          <Pressable onPress={copyCode} style={styles.codeBox}>
            <Text style={styles.codeLabel}>YOUR CODE</Text>
            <Text style={styles.codeValue}>{params.code}</Text>
            <Text style={styles.codeHint}>Tap to copy or share</Text>
          </Pressable>
        )}

        {/* Instruction */}
        {!!params.instruction && (
          <View style={styles.instruction}>
            <Text style={styles.instructionIcon}>ℹ</Text>
            <Text style={styles.instructionText}>{params.instruction}</Text>
          </View>
        )}

        {!!params.expiresAt && (
          <Text style={styles.expiry}>
            Expires {new Date(params.expiresAt).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' })}
          </Text>
        )}
      </Animated.View>

      <View style={styles.spacer} />

      <View style={styles.ctaWrap}>
        <Pressable
          onPress={() => router.replace('/(tabs)/store')}
          style={({ pressed }) => [styles.cta, pressed && { transform: [{ translateY: 2 }] }]}
        >
          <View style={styles.ctaShadow} />
          <View style={styles.ctaInner}>
            <Text style={styles.ctaText}>Done</Text>
          </View>
        </Pressable>
        <Pressable onPress={() => router.replace('/(tabs)')} hitSlop={6}>
          <Text style={styles.secondary}>Back to dashboard</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg.primary, alignItems: 'center' },
  spacer: { flex: 1, minHeight: 24 },

  badge: {
    width: 96, height: 96, borderRadius: 48,
    backgroundColor: 'rgba(34,197,94,0.18)',
    borderWidth: 2, borderColor: Colors.green,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: Colors.green, shadowOpacity: 0.4, shadowRadius: 24, shadowOffset: { width: 0, height: 0 },
  },
  check: { fontFamily: Fonts.sansBold, fontSize: 50, color: Colors.green },

  kicker: { fontFamily: Fonts.monoMedium, fontSize: 10, color: Colors.green, letterSpacing: 2.5 },
  title: { fontFamily: Fonts.serifItalic, fontSize: 30, color: Colors.text.primary, textAlign: 'center', lineHeight: 36 },
  subtitle: { fontFamily: Fonts.monoRegular, fontSize: 11, color: Colors.text.tertiary, letterSpacing: 1.5 },

  summaryRow: {
    flexDirection: 'row', alignItems: 'center', gap: 0,
    backgroundColor: Colors.bg.surface1,
    borderWidth: 1, borderColor: Colors.border.subtle,
    borderRadius: 14, paddingVertical: 12, paddingHorizontal: 4,
    marginTop: 8,
  },
  summaryCell: { flex: 1, alignItems: 'center', gap: 4 },
  summaryLabel: { fontFamily: Fonts.monoMedium, fontSize: 9, color: Colors.text.tertiary, letterSpacing: 1.4 },
  summaryVal: { fontFamily: Fonts.sansBold, fontSize: 14, color: Colors.gold },
  summaryDivider: { width: 1, height: 28, backgroundColor: Colors.border.subtle },

  codeBox: {
    width: '100%',
    backgroundColor: 'rgba(201,171,114,0.06)',
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.3)',
    borderRadius: 14, padding: 16,
    alignItems: 'center', gap: 6,
    marginTop: 4,
  },
  codeLabel: { fontFamily: Fonts.monoMedium, fontSize: 9, color: Colors.gold, letterSpacing: 2 },
  codeValue: { fontFamily: Fonts.monoMedium, fontSize: 22, color: Colors.text.primary, letterSpacing: 2 },
  codeHint: { fontFamily: Fonts.sansRegular, fontSize: 11, color: Colors.text.tertiary },

  instruction: {
    flexDirection: 'row', gap: 10, alignItems: 'flex-start',
    backgroundColor: 'rgba(77,144,254,0.06)',
    borderRadius: 12, padding: 12, marginTop: 4,
    borderWidth: 1, borderColor: 'rgba(77,144,254,0.18)',
  },
  instructionIcon: { fontSize: 14, color: Colors.blue, marginTop: 1 },
  instructionText: { flex: 1, fontFamily: Fonts.sansRegular, fontSize: 12, color: Colors.text.secondary, lineHeight: 18 },

  expiry: { fontFamily: Fonts.monoRegular, fontSize: 11, color: Colors.text.tertiary, letterSpacing: 0.5 },

  ctaWrap: { width: '100%', paddingHorizontal: 24, gap: 14, alignItems: 'center' },
  cta: { width: '100%', position: 'relative' },
  ctaShadow: {
    position: 'absolute', top: 5, left: 4, right: -4, bottom: -5,
    backgroundColor: Colors.gold, borderRadius: 50, opacity: 0.35,
  },
  ctaInner: { backgroundColor: Colors.gold, borderRadius: 50, paddingVertical: 18, alignItems: 'center' },
  ctaText: { fontFamily: Fonts.sansBold, fontSize: 15, color: Colors.bg.primary, letterSpacing: 0.3 },
  secondary: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.text.secondary, paddingVertical: 6 },
});
