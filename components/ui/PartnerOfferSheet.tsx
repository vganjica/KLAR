import { useState } from 'react';
import {
  View, Text, StyleSheet, Pressable, Modal, Share, Linking,
} from 'react-native';
import { router } from 'expo-router';
import { Colors } from '@/constants/colors';
import { Fonts } from '@/constants/typography';
import { LocalPartner } from '@/data/mocks';
import { haptics } from '@/lib/haptics';

interface Props {
  partner: LocalPartner | null;
  onClose: () => void;
}

// Local partner offer detail sheet. Unlike the store sheet, this isn't a VC
// spend — it's an "earn 2× VC by paying with a connected card" promotion.
// Shows offer mechanics, promo code (if any), and how to redeem.

export function PartnerOfferSheet({ partner, onClose }: Props) {
  const [copied, setCopied] = useState(false);

  if (!partner) return null;

  const accent = partner.gradient[0];

  const copyCode = async () => {
    if (!partner.promoCode) return;
    haptics.light();
    try {
      await Share.share({ message: partner.promoCode });
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* dismissed */
    }
  };

  const openDirections = () => {
    if (!partner.city) return;
    haptics.light();
    const q = encodeURIComponent(`${partner.name} ${partner.neighbourhood ?? ''} ${partner.city}`);
    Linking.openURL(`https://maps.google.com/?q=${q}`).catch(() => {});
  };

  const isFinance = partner.category === 'finance';

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          {/* handle */}
          <View style={styles.handle} />

          {/* Hero */}
          <View style={[styles.hero, { backgroundColor: partner.gradient[1] }]}>
            <View style={[styles.heroGlow, { backgroundColor: partner.gradient[0] }]} />
            <View style={styles.heroContent}>
              <View style={[styles.logo, { backgroundColor: partner.gradient[0] }]}>
                <Text style={styles.logoText}>{partner.initial}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.metaRow}>
                  <View style={styles.multiplierTag}>
                    <Text style={styles.multiplierTagText}>{partner.multiplier}× KLAR Coins</Text>
                  </View>
                </View>
                <Text style={styles.heroName} numberOfLines={2}>{partner.name}</Text>
                <View style={styles.locationRow}>
                  <Text style={styles.pin}>📍</Text>
                  <Text style={styles.locationText} numberOfLines={1}>
                    {[partner.neighbourhood, partner.city].filter(Boolean).join(', ')}
                  </Text>
                  {partner.distanceKm !== undefined && (
                    <Text style={styles.distance}>· {partner.distanceKm} km</Text>
                  )}
                </View>
              </View>
            </View>

            <Pressable hitSlop={10} onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeBtnText}>×</Text>
            </Pressable>
          </View>

          {/* Reward summary */}
          <View style={[styles.rewardCard, { borderColor: `${accent}55` }]}>
            <View style={styles.rewardLeft}>
              <Text style={styles.rewardLabel}>YOUR OFFER</Text>
              <Text style={styles.rewardValue}>{partner.reward.label}</Text>
              {partner.blurb && (
                <Text style={styles.rewardBlurb}>{partner.blurb}</Text>
              )}
            </View>
          </View>

          {/* Promo code */}
          {!!partner.promoCode && (
            <Pressable onPress={copyCode} style={styles.codeCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.codeLabel}>PROMO CODE</Text>
                <Text style={styles.codeValue}>{partner.promoCode}</Text>
              </View>
              <View style={styles.copyBtn}>
                <Text style={styles.copyBtnText}>{copied ? 'COPIED ✓' : 'COPY'}</Text>
              </View>
            </Pressable>
          )}

          {/* How it works */}
          <View style={styles.stepsCard}>
            <Text style={styles.stepsLabel}>HOW TO REDEEM</Text>
            <Step n="1" text={
              partner.promoCode
                ? `Visit ${partner.name} or order online`
                : `Pay at ${partner.name} with any connected KLAR card`
            } />
            {partner.promoCode && (
              <Step n="2" text={`Show or enter code "${partner.promoCode}" at checkout`} />
            )}
            <Step n={partner.promoCode ? '3' : '2'} text={
              isFinance
                ? `Earn ${partner.multiplier}× VC on completed services`
                : `${partner.multiplier}× KLAR Coins post within 24 hours`
            } />
            <Step n={partner.promoCode ? '4' : '3'} text="Coins unlock instantly — redeem in Store" />
          </View>

          {/* CTAs */}
          <View style={styles.ctaRow}>
            {!isFinance && (
              <Pressable onPress={openDirections} style={[styles.ctaSecondary]}>
                <Text style={styles.ctaSecondaryText}>Get directions</Text>
              </Pressable>
            )}
            <Pressable
              onPress={() => {
                haptics.medium();
                if (isFinance) { onClose(); return; }
                onClose();
                router.push({
                  pathname: '/partner-voucher',
                  params: {
                    partnerName: partner.name,
                    initial: partner.initial,
                    reward: partner.reward.label,
                    multiplier: String(partner.multiplier),
                    gradient0: partner.gradient[0],
                    gradient1: partner.gradient[1],
                    promoCode: partner.promoCode ?? '',
                    city: partner.city,
                    neighbourhood: partner.neighbourhood ?? '',
                  },
                });
              }}
              style={[styles.ctaPrimary, !isFinance && { flex: 2 }]}
            >
              <Text style={styles.ctaPrimaryText}>
                {isFinance ? 'Got it' : "Get coupon code"}
              </Text>
            </Pressable>
          </View>

          <Text style={styles.fineprint}>
            Coins are awarded after the merchant settles your transaction (typically 1–2 business days).
          </Text>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Step({ n, text }: { n: string; text: string }) {
  return (
    <View style={styles.stepRow}>
      <View style={styles.stepNum}><Text style={styles.stepNumText}>{n}</Text></View>
      <Text style={styles.stepText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: Colors.bg.surface1,
    borderTopLeftRadius: 26, borderTopRightRadius: 26,
    paddingHorizontal: 18, paddingTop: 10, paddingBottom: 28,
    gap: 14,
    borderTopWidth: 1, borderTopColor: Colors.border.subtle,
  },
  handle: {
    width: 40, height: 4, borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignSelf: 'center', marginBottom: 4,
  },

  // Hero
  hero: {
    borderRadius: 20, padding: 16, gap: 14,
    overflow: 'hidden', position: 'relative',
    minHeight: 130,
  },
  heroGlow: {
    position: 'absolute', width: 220, height: 220, borderRadius: 110,
    top: -90, right: -80, opacity: 0.4,
  },
  heroContent: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  logo: {
    width: 60, height: 60, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center',
    overflow: 'hidden',
  },
  logoText: { fontFamily: Fonts.serifItalic, fontSize: 30, color: '#FFFFFF' },
  closeBtn: {
    position: 'absolute', top: 8, right: 10,
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.4)',
    alignItems: 'center', justifyContent: 'center',
  },
  closeBtnText: { fontFamily: Fonts.sansRegular, fontSize: 18, color: '#FFFFFF', lineHeight: 20 },

  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  multiplierTag: {
    backgroundColor: 'rgba(0,0,0,0.5)', borderColor: 'rgba(201,171,114,0.5)',
    borderWidth: 1, borderRadius: 50,
    paddingHorizontal: 10, paddingVertical: 4,
  },
  multiplierTagText: { fontFamily: Fonts.monoMedium, fontSize: 10, color: Colors.gold, letterSpacing: 0.5 },
  heroName: { fontFamily: Fonts.serifItalic, fontSize: 22, color: '#FFFFFF', lineHeight: 28, marginTop: 4 },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  pin: { fontSize: 11 },
  locationText: { fontFamily: Fonts.sansRegular, fontSize: 12, color: 'rgba(255,255,255,0.7)' },
  distance: { fontFamily: Fonts.monoRegular, fontSize: 11, color: 'rgba(255,255,255,0.55)' },

  // Reward
  rewardCard: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1, borderRadius: 14,
    padding: 14, gap: 4,
  },
  rewardLeft: { flex: 1, gap: 4 },
  rewardLabel: { fontFamily: Fonts.monoMedium, fontSize: 9, color: Colors.text.secondary, letterSpacing: 1.6 },
  rewardValue: { fontFamily: Fonts.sansBold, fontSize: 22, color: Colors.gold },
  rewardBlurb: { fontFamily: Fonts.sansRegular, fontSize: 13, color: Colors.text.secondary, lineHeight: 19, marginTop: 4 },

  // Code
  codeCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: 'rgba(201,171,114,0.06)',
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.3)',
    borderStyle: 'dashed',
    borderRadius: 14, padding: 14,
  },
  codeLabel: { fontFamily: Fonts.monoMedium, fontSize: 9, color: Colors.gold, letterSpacing: 2 },
  codeValue: { fontFamily: Fonts.monoMedium, fontSize: 20, color: Colors.text.primary, letterSpacing: 1.5, marginTop: 2 },
  copyBtn: {
    backgroundColor: Colors.gold, borderRadius: 50,
    paddingHorizontal: 14, paddingVertical: 8,
  },
  copyBtnText: { fontFamily: Fonts.sansBold, fontSize: 11, color: Colors.bg.primary, letterSpacing: 0.5 },

  // Steps
  stepsCard: {
    backgroundColor: Colors.bg.surface2,
    borderWidth: 1, borderColor: Colors.border.subtle,
    borderRadius: 14, padding: 14, gap: 10,
  },
  stepsLabel: { fontFamily: Fonts.monoMedium, fontSize: 10, color: Colors.text.secondary, letterSpacing: 1.8, marginBottom: 2 },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  stepNum: {
    width: 22, height: 22, borderRadius: 11,
    backgroundColor: 'rgba(201,171,114,0.14)',
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.3)',
    alignItems: 'center', justifyContent: 'center',
    marginTop: 1,
  },
  stepNumText: { fontFamily: Fonts.serifItalic, fontSize: 11, color: Colors.gold },
  stepText: { flex: 1, fontFamily: Fonts.sansRegular, fontSize: 13, color: Colors.text.primary, lineHeight: 19 },

  // CTAs
  ctaRow: { flexDirection: 'row', gap: 10 },
  ctaSecondary: {
    flex: 1, paddingVertical: 14, borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center', justifyContent: 'center',
  },
  ctaSecondaryText: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.text.primary },
  ctaPrimary: {
    flex: 1, paddingVertical: 14, borderRadius: 14,
    backgroundColor: Colors.gold,
    alignItems: 'center', justifyContent: 'center',
  },
  ctaPrimaryText: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.bg.primary, letterSpacing: 0.3 },

  fineprint: {
    fontFamily: Fonts.sansRegular, fontSize: 11, color: Colors.text.tertiary,
    textAlign: 'center', marginTop: -4,
  },
});
