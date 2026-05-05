import { useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, Pressable, Animated, Easing, Share,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { Fonts } from '@/constants/typography';
import { haptics } from '@/lib/haptics';

// Voucher screen — shown after a user claims a local partner offer.
// Generates a one-time coupon code the user shows at checkout. Backend
// will replace this with a server-issued code in Sprint 4.4 (claim-partner-offer
// edge fn writing to partner_redemptions table).

const VALID_MINUTES = 30;

function generateCode(partnerInitial: string): string {
  // KLAR-{partner-initial}{2 letters}-{4 chars}
  const a = Math.random().toString(36).slice(2, 4).toUpperCase();
  const b = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `KLAR-${partnerInitial}${a}-${b}`;
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export default function PartnerVoucherScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    partnerName?: string; initial?: string; reward?: string;
    multiplier?: string; gradient0?: string; gradient1?: string;
    promoCode?: string; city?: string; neighbourhood?: string;
  }>();

  const code = useMemo(
    () => (params.promoCode ? params.promoCode : generateCode(params.initial?.[0] ?? 'X')),
    [params.promoCode, params.initial],
  );

  // Countdown
  const [secondsLeft, setSecondsLeft] = useState(VALID_MINUTES * 60);
  useEffect(() => {
    const t = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, []);
  const m = Math.floor(secondsLeft / 60);
  const s = secondsLeft % 60;

  const checkScale = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    haptics.success();
    Animated.sequence([
      Animated.timing(checkScale, { toValue: 1.15, duration: 260, easing: Easing.out(Easing.back(2)), useNativeDriver: true }),
      Animated.timing(checkScale, { toValue: 1.0, duration: 120, useNativeDriver: true }),
    ]).start();
  }, []);

  const onShare = async () => {
    haptics.light();
    try {
      await Share.share({
        message: `My KLAR offer at ${params.partnerName ?? 'partner'} — code ${code}`,
      });
    } catch { /* dismissed */ }
  };

  const expired = secondsLeft <= 0;
  const accent = params.gradient0 ?? Colors.gold;
  const bg = params.gradient1 ?? Colors.bg.surface2;

  return (
    <View style={[styles.container, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
      {/* Top nav */}
      <View style={styles.nav}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={styles.back}>×</Text>
        </Pressable>
        <Text style={styles.navTitle}>Voucher</Text>
        <View style={{ width: 24 }} />
      </View>

      {/* Confirmation badge */}
      <View style={styles.confirmRow}>
        <Animated.View style={[styles.confirmBadge, { transform: [{ scale: checkScale }] }]}>
          <Text style={styles.confirmCheck}>✓</Text>
        </Animated.View>
        <View>
          <Text style={styles.confirmKicker}>OFFER CLAIMED</Text>
          <Text style={styles.confirmTitle}>Show this at checkout</Text>
        </View>
      </View>

      {/* Voucher card */}
      <View style={[styles.voucher, { backgroundColor: bg, borderColor: `${accent}55` }]}>
        <View style={[styles.voucherGlow, { backgroundColor: accent }]} />

        {/* Header chip */}
        <View style={styles.voucherHeader}>
          <View style={[styles.partnerLogo, { backgroundColor: accent }]}>
            <Text style={styles.partnerLogoText}>{params.initial ?? '?'}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.partnerName} numberOfLines={1}>{params.partnerName ?? 'Partner'}</Text>
            {!!(params.neighbourhood || params.city) && (
              <Text style={styles.partnerLoc} numberOfLines={1}>
                {[params.neighbourhood, params.city].filter(Boolean).join(', ')}
              </Text>
            )}
          </View>
          <View style={styles.multTag}>
            <Text style={styles.multTagText}>{params.multiplier ?? '2'}× VC</Text>
          </View>
        </View>

        {/* Reward */}
        {!!params.reward && (
          <Text style={styles.reward}>{params.reward}</Text>
        )}

        {/* Coupon code — the focal element */}
        <View style={styles.codeBox}>
          <Text style={styles.codeLabel}>YOUR COUPON CODE</Text>
          <Text style={[styles.codeValue, expired && { color: Colors.text.tertiary, textDecorationLine: 'line-through' }]}>
            {code}
          </Text>
          <Text style={styles.codeHint}>
            {expired ? 'Expired' : `Valid for ${pad(m)}:${pad(s)}`}
          </Text>
        </View>

        {/* Action buttons */}
        <View style={styles.btnRow}>
          <Pressable
            onPress={onShare}
            disabled={expired}
            style={({ pressed }) => [styles.btn, expired && styles.btnDim, pressed && !expired && { opacity: 0.7 }]}
          >
            <Text style={[styles.btnText, expired && { color: Colors.text.tertiary }]}>Share</Text>
          </Pressable>
        </View>

        {/* Tear strip */}
        <View style={styles.tearLine} />

        {/* Footer */}
        <View style={styles.footer}>
          <Text style={styles.footerLine}>1. Show this code at checkout</Text>
          <Text style={styles.footerLine}>2. Pay with any connected KLAR card</Text>
          <Text style={styles.footerLine}>3. {params.multiplier ?? '2'}× KLAR Coins post within 24h</Text>
        </View>
      </View>

      <Text style={styles.fineprint}>
        One use per code. Cannot be combined with other offers.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg.primary, paddingHorizontal: 20, gap: 18 },

  nav: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  back: { fontSize: 26, color: Colors.text.primary, lineHeight: 28, width: 28 },
  navTitle: { fontFamily: Fonts.serifItalic, fontSize: 18, color: Colors.gold },

  confirmRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  confirmBadge: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(34,197,94,0.18)',
    borderWidth: 2, borderColor: Colors.green,
    alignItems: 'center', justifyContent: 'center',
  },
  confirmCheck: { fontFamily: Fonts.sansBold, fontSize: 22, color: Colors.green },
  confirmKicker: { fontFamily: Fonts.monoMedium, fontSize: 10, color: Colors.green, letterSpacing: 1.8 },
  confirmTitle: { fontFamily: Fonts.serifItalic, fontSize: 22, color: Colors.text.primary, marginTop: 2 },

  // Voucher card
  voucher: {
    borderRadius: 22, padding: 20, gap: 18,
    borderWidth: 1, position: 'relative', overflow: 'hidden',
  },
  voucherGlow: {
    position: 'absolute', width: 220, height: 220, borderRadius: 110,
    top: -100, right: -90, opacity: 0.18,
  },
  voucherHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  partnerLogo: {
    width: 44, height: 44, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center',
  },
  partnerLogoText: { fontFamily: Fonts.serifItalic, fontSize: 22, color: '#FFFFFF' },
  partnerName: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.text.primary },
  partnerLoc: { fontFamily: Fonts.sansRegular, fontSize: 12, color: Colors.text.secondary, marginTop: 1 },
  multTag: {
    backgroundColor: 'rgba(0,0,0,0.4)',
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.4)',
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 50,
  },
  multTagText: { fontFamily: Fonts.monoMedium, fontSize: 10, color: Colors.gold, letterSpacing: 0.5 },

  reward: {
    fontFamily: Fonts.serifItalic, fontSize: 24, color: Colors.gold,
    textAlign: 'center', marginTop: -4,
  },

  // Code
  codeBox: {
    backgroundColor: 'rgba(0,0,0,0.4)',
    borderWidth: 1.5, borderColor: 'rgba(201,171,114,0.45)',
    borderStyle: 'dashed', borderRadius: 16,
    paddingVertical: 24, paddingHorizontal: 12,
    alignItems: 'center', gap: 6,
  },
  codeLabel: { fontFamily: Fonts.monoMedium, fontSize: 10, color: Colors.gold, letterSpacing: 2 },
  codeValue: {
    fontFamily: Fonts.monoMedium, fontSize: 28,
    color: Colors.text.primary,
    letterSpacing: 3,
  },
  codeHint: { fontFamily: Fonts.monoRegular, fontSize: 11, color: Colors.text.secondary, letterSpacing: 0.5 },

  btnRow: { flexDirection: 'row', gap: 10 },
  btn: {
    flex: 1, paddingVertical: 12, borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1, borderColor: Colors.border.subtle,
    alignItems: 'center', justifyContent: 'center',
  },
  btnDim: { opacity: 0.5 },
  btnText: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.text.primary },

  tearLine: {
    height: 1, borderStyle: 'dashed', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.12)',
    marginHorizontal: -20,
  },

  footer: { gap: 6 },
  footerLine: { fontFamily: Fonts.sansRegular, fontSize: 12, color: Colors.text.secondary, lineHeight: 18 },

  fineprint: {
    fontFamily: Fonts.sansRegular, fontSize: 11, color: Colors.text.tertiary,
    textAlign: 'center',
  },
});
