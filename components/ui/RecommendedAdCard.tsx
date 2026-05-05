import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Linking } from 'react-native';
import { Colors } from '@/constants/colors';
import { Fonts } from '@/constants/typography';
import { getRecommendedAd, trackAdEvent, RecommendedAd } from '@/lib/api';
import { haptics } from '@/lib/haptics';

// Single dashboard slot — loads ONE ad (or nothing). Empty state renders null
// by design: an empty Zone 9 preserves trust better than a generic ad.

export function RecommendedAdCard() {
  const [ad, setAd] = useState<RecommendedAd | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getRecommendedAd()
      .then((a) => { if (!cancelled) { setAd(a); setLoaded(true); } })
      .catch(() => { if (!cancelled) { setAd(null); setLoaded(true); } });
    return () => { cancelled = true; };
  }, []);

  if (!loaded || !ad || dismissed) return null;

  const onClick = async () => {
    haptics.medium();
    trackAdEvent(ad.id, 'click').catch(() => {});
    Linking.openURL(ad.cta_url).catch(() => {});
  };

  const onDismiss = () => {
    haptics.light();
    setDismissed(true);
    trackAdEvent(ad.id, 'dismiss').catch(() => {});
  };

  const tagFor = (cat: RecommendedAd['category']) => {
    const map: Record<RecommendedAd['category'], string> = {
      investment: `${ad.partner_name.toUpperCase()} · PARTNER`,
      balance_transfer: `${ad.partner_name.toUpperCase()} · PARTNER`,
      credit_card: `${ad.partner_name.toUpperCase()} · PARTNER`,
      mortgage: `${ad.partner_name.toUpperCase()} · PARTNER`,
      insurance: `${ad.partner_name.toUpperCase()} · PARTNER`,
      credit_building: `${ad.partner_name.toUpperCase()} · PARTNER`,
    };
    return map[cat];
  };

  const logoBg = ad.partner_logo_color || '#1A2136';
  const logoText = ad.partner_logo_initial || ad.partner_name.slice(0, 2).toUpperCase();
  const accent = accentForCategory(ad.category);

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <View style={styles.accentBar} />
        <Text style={styles.label}>RECOMMENDED FOR YOU</Text>
      </View>

      <View
        style={[
          styles.card,
          { borderColor: `${accent}66`, shadowColor: accent, backgroundColor: `${accent}0c` },
        ]}
      >
        {/* Glassy backdrop layers — color-coded per recommendation */}
        <View style={[styles.glow, { backgroundColor: accent }]} />
        <View style={[styles.glow2, { backgroundColor: accent }]} />
        <View style={[styles.tintBase]} />
        <View style={[styles.topHighlight, { backgroundColor: `${accent}55` }]} />

        {/* Top row: logo + tag + recommended pill */}
        <View style={styles.cardTopRow}>
          <View style={[styles.logo, { backgroundColor: logoBg }]}>
            <View style={styles.logoGloss} />
            <Text style={styles.logoText}>{logoText}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.tag, { color: accent }]} numberOfLines={1}>
              {tagFor(ad.category)}
            </Text>
            <Text style={styles.headline} numberOfLines={3}>
              {ad.headline}
            </Text>
          </View>
          <View style={styles.recoPillWrap}>
            <View style={[styles.recoPill, { borderColor: `${accent}55`, backgroundColor: `${accent}1a` }]}>
              <Text style={[styles.recoPillText, { color: accent }]}>RECOMMENDED</Text>
            </View>
            <Pressable hitSlop={10} onPress={onDismiss} style={styles.dismissBtn}>
              <Text style={styles.dismissBtnText}>×</Text>
            </Pressable>
          </View>
        </View>

        {/* Sub */}
        <Text style={styles.sub}>{ad.subheadline}</Text>

        {/* CTA */}
        <Pressable onPress={onClick} hitSlop={6}>
          <Text style={[styles.cta, { color: accent }]}>{ad.cta_text} →</Text>
        </Pressable>

        {/* FCAC disclosure */}
        <Text style={styles.disclosure}>{ad.disclosure}</Text>
      </View>
    </View>
  );
}

function accentForCategory(cat: RecommendedAd['category']): string {
  switch (cat) {
    case 'investment': return Colors.teal;
    case 'balance_transfer': return Colors.blue;
    case 'credit_card': return Colors.gold;
    case 'mortgage': return Colors.green;
    case 'insurance': return Colors.amber;
    case 'credit_building': return Colors.purple;
  }
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },

  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  accentBar: { width: 3, height: 14, borderRadius: 2, backgroundColor: Colors.gold },
  label: { fontFamily: Fonts.monoMedium, fontSize: 10, color: Colors.text.secondary, letterSpacing: 2 },

  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 12,
    overflow: 'hidden',
    position: 'relative',
    // outer accent-color shadow for ambient lift
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.30,
    shadowRadius: 28,
    elevation: 8,
  },
  // Diffuse colored "spotlight" glow behind the logo block
  glow: {
    position: 'absolute',
    width: 280, height: 280, borderRadius: 140,
    top: -120, left: -70, opacity: 0.30,
  },
  // Smaller secondary glow opposite corner
  glow2: {
    position: 'absolute',
    width: 220, height: 220, borderRadius: 110,
    bottom: -100, right: -60, opacity: 0.16,
  },
  // Dark surface base on top of the accent-tinted card backdrop, so the
  // glows feel like color filtering through dark glass instead of splotches.
  tintBase: {
    position: 'absolute', inset: 0,
    backgroundColor: 'rgba(11,14,24,0.82)',  // matches Colors.bg.surface1 with opacity
  },
  // Accent-tinted top edge highlight — the "glass catching light" tell
  topHighlight: {
    position: 'absolute', top: 0, left: 16, right: 16, height: 1,
  },

  cardTopRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },

  logo: {
    width: 44, height: 44, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center',
    overflow: 'hidden',
  },
  logoGloss: {
    position: 'absolute', top: 0, left: 0, right: 0, height: '50%',
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  logoText: { fontFamily: Fonts.monoMedium, fontSize: 14, color: '#FFF', letterSpacing: 0.5 },

  tag: { fontFamily: Fonts.monoMedium, fontSize: 10, letterSpacing: 1.5 },
  headline: {
    fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.text.primary,
    lineHeight: 22, marginTop: 4,
  },

  recoPillWrap: { alignItems: 'flex-end', gap: 6 },
  recoPill: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    paddingHorizontal: 8, paddingVertical: 4,
    borderRadius: 4,
    borderWidth: 1, borderColor: Colors.border.subtle,
  },
  recoPillText: { fontFamily: Fonts.monoMedium, fontSize: 8, color: Colors.text.secondary, letterSpacing: 1.2 },
  dismissBtn: {
    width: 22, height: 22, borderRadius: 11,
    alignItems: 'center', justifyContent: 'center',
  },
  dismissBtnText: { fontFamily: Fonts.sansRegular, fontSize: 18, color: Colors.text.tertiary, lineHeight: 20 },

  sub: { fontFamily: Fonts.sansRegular, fontSize: 13, color: Colors.text.secondary, lineHeight: 19 },

  cta: { fontFamily: Fonts.sansBold, fontSize: 14, marginTop: 2 },

  disclosure: {
    fontFamily: Fonts.sansRegular, fontSize: 11, color: Colors.text.tertiary,
    lineHeight: 16,
    paddingTop: 10,
    borderTopWidth: 1, borderTopColor: Colors.border.subtle,
  },
});
