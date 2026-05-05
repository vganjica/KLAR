import { useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, Pressable, ScrollView, TextInput,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { Fonts } from '@/constants/typography';
import { haptics } from '@/lib/haptics';
import { useLocalPartners } from '@/data/useLocalPartners';
import type { LocalPartner } from '@/data/mocks';
import { PartnerOfferSheet } from '@/components/ui/PartnerOfferSheet';

// KLAR LOCAL — 2× KLAR Coins on partner spend at Canadian local businesses.
// Data source: useLocalPartners() hook (TanStack Query). Mock fallback until
// the partner_offers table + edge fn ship in Sprint 4.4.

type Category = 'all' | 'coffee' | 'food' | 'salon' | 'fitness' | 'finance' | 'retail';

type Partner = LocalPartner;

// Inventory comes from the hook below; this constant array is dead but kept
// as a backup until the backend is provisioned. Hook prefers it when API empty.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const _UNUSED_FALLBACK: Partner[] = [
  {
    id: 'madeleines',
    name: "Madeleine's Bakery",
    category: 'food',
    city: 'Toronto',
    neighbourhood: 'Kensington Market',
    multiplier: 2,
    distanceKm: 1.2,
    reward: { kind: 'discount', label: '15% off' },
    promoCode: 'VELO15',
    blurb: 'Earn 2× KLAR Coins · Use code VELO15 for 15% off',
    featured: true,
    gradient: ['#7B4F2A', '#3A2515'],
    initial: 'M',
  },
  {
    id: 'ritual',
    name: 'Ritual Coffee Roasters',
    category: 'coffee',
    city: 'Toronto',
    neighbourhood: 'Queen West',
    multiplier: 2,
    distanceKm: 2.4,
    reward: { kind: 'vc', label: '+50 VC' },
    gradient: ['#3D2B1F', '#1A1108'],
    initial: 'R',
  },
  {
    id: 'maison-coupole',
    name: 'Maison Coupole',
    category: 'salon',
    city: 'Montreal',
    neighbourhood: 'Plateau',
    multiplier: 2,
    reward: { kind: 'vc', label: '+75 VC' },
    gradient: ['#5A4A6B', '#1F1828'],
    initial: 'M',
  },
  {
    id: 'better-being',
    name: 'The Better Being Co.',
    category: 'fitness',
    city: 'Vancouver',
    neighbourhood: 'Yaletown',
    multiplier: 2,
    reward: { kind: 'free', label: 'FREE' },
    blurb: 'First class on us when you pay with any connected card',
    gradient: ['#1F4E5A', '#0A1F26'],
    initial: 'B',
  },
  {
    id: 'north-mortgage',
    name: 'North Mortgage Group',
    category: 'finance',
    city: 'Toronto',
    multiplier: 2,
    reward: { kind: 'free', label: 'FREE' },
    blurb: 'Free consultation · Save up to $4,200 on rate negotiation',
    gradient: ['#1B2A5A', '#0A1228'],
    initial: 'N',
  },
  {
    id: 'olive-pearl',
    name: 'Olive & Pearl',
    category: 'retail',
    city: 'Toronto',
    neighbourhood: 'Yorkville',
    multiplier: 2,
    distanceKm: 4.1,
    reward: { kind: 'vc', label: '+100 VC' },
    gradient: ['#6B4A3D', '#28181A'],
    initial: 'O',
  },
  {
    id: 'nordic-spa',
    name: 'Le Nordik Spa',
    category: 'salon',
    city: 'Chelsea, QC',
    multiplier: 3,
    reward: { kind: 'discount', label: '20% off' },
    promoCode: 'VELONORDIK',
    gradient: ['#2A4A5A', '#0F1E26'],
    initial: 'N',
  },
  {
    id: 'pilot-coffee',
    name: 'Pilot Coffee',
    category: 'coffee',
    city: 'Toronto',
    neighbourhood: 'Leslieville',
    multiplier: 2,
    distanceKm: 3.8,
    reward: { kind: 'vc', label: '+40 VC' },
    gradient: ['#2A2018', '#100A05'],
    initial: 'P',
  },
];

const CATEGORIES: { id: Category; label: string; emoji: string }[] = [
  { id: 'all', label: 'All', emoji: '✦' },
  { id: 'coffee', label: 'Coffee', emoji: '☕' },
  { id: 'food', label: 'Food', emoji: '🍜' },
  { id: 'salon', label: 'Salon', emoji: '💈' },
  { id: 'fitness', label: 'Fitness', emoji: '🏋' },
  { id: 'retail', label: 'Retail', emoji: '🛍' },
  { id: 'finance', label: 'Finance', emoji: '💼' },
];

const CITIES = ['All Canada', 'Toronto', 'Vancouver', 'Montreal', 'Calgary', 'Ottawa'];

export default function LocalScreen() {
  const insets = useSafeAreaInsets();
  const [category, setCategory] = useState<Category>('all');
  const [query, setQuery] = useState('');
  const [city, setCity] = useState('Toronto');
  const [showCityPicker, setShowCityPicker] = useState(false);
  const [activePartner, setActivePartner] = useState<LocalPartner | null>(null);

  const openPartner = (p: LocalPartner) => { haptics.medium(); setActivePartner(p); };

  const { data: partners = [] } = useLocalPartners(city);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return partners.filter((p) => {
      if (category !== 'all' && p.category !== category) return false;
      if (city !== 'All Canada' && !p.city.toLowerCase().includes(city.toLowerCase())) return false;
      if (q && !(`${p.name} ${p.neighbourhood ?? ''} ${p.city}`.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [category, query, city, partners]);

  const featured = filtered.find((p) => p.featured) ?? filtered[0];
  const rest = filtered.filter((p) => p.id !== featured?.id);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.headerBtn}>
          <Text style={styles.headerBtnIcon}>←</Text>
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={styles.brand}>KLAR</Text>
        </View>
        <View style={styles.headerBtn}>
          <Text style={styles.headerBtnIcon}>⌕</Text>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
      >
        {/* Section title */}
        <View style={styles.sectionTitleRow}>
          <View style={styles.titleAccent} />
          <Text style={styles.maple}>🍁</Text>
          <Text style={styles.sectionLabel}>KLAR LOCAL</Text>
          <View style={{ flex: 1 }} />
          <Pressable
            onPress={() => setShowCityPicker(!showCityPicker)}
            style={styles.cityBtn}
          >
            <Text style={styles.cityText}>{city}</Text>
            <Text style={styles.cityChevron}>{showCityPicker ? '▴' : '▾'}</Text>
          </Pressable>
        </View>

        {showCityPicker && (
          <View style={styles.cityList}>
            {CITIES.map((c) => (
              <Pressable
                key={c}
                onPress={() => { haptics.selection(); setCity(c); setShowCityPicker(false); }}
                style={[styles.cityRow, city === c && styles.cityRowActive]}
              >
                <Text style={[styles.cityRowText, city === c && styles.cityRowTextActive]}>{c}</Text>
                {city === c && <Text style={styles.cityRowCheck}>✓</Text>}
              </Pressable>
            ))}
          </View>
        )}

        <Text style={styles.lede}>
          Exclusive offers from the best local Canadian businesses. Pay with any connected card and earn{' '}
          <Text style={styles.ledeAccent}>2× KLAR Coins</Text>.
        </Text>

        {/* Search */}
        <View style={styles.searchWrap}>
          <Text style={styles.searchIcon}>⌕</Text>
          <TextInput
            style={styles.searchInput}
            placeholder="Search partners, neighbourhoods…"
            placeholderTextColor="rgba(241,245,255,0.3)"
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
            autoCapitalize="none"
          />
          {!!query && (
            <Pressable onPress={() => setQuery('')} hitSlop={10}>
              <Text style={styles.clearIcon}>×</Text>
            </Pressable>
          )}
        </View>

        {/* Category chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {CATEGORIES.map((cat) => {
            const active = category === cat.id;
            return (
              <Pressable
                key={cat.id}
                onPress={() => { haptics.selection(); setCategory(cat.id); }}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {cat.label} {cat.emoji}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Featured */}
        {featured && (
          <Pressable onPress={() => openPartner(featured)} style={styles.featuredCard}>
            <View style={[styles.featuredBg, { backgroundColor: featured.gradient[1] }]}>
              <View style={[styles.featuredBgGlow, { backgroundColor: featured.gradient[0] }]} />
              <View style={[styles.featuredBgGlow2, { backgroundColor: featured.gradient[0] }]} />
            </View>
            <View style={styles.featuredHeaderRow}>
              <View style={styles.featuredBadge}>
                <Text style={styles.featuredBadgeText}>FEATURED THIS WEEK</Text>
              </View>
              <View style={styles.categoryPill}>
                <Text style={styles.categoryPillText}>
                  {CATEGORIES.find((c) => c.id === featured.category)?.label}{' '}
                  {CATEGORIES.find((c) => c.id === featured.category)?.emoji}
                </Text>
              </View>
            </View>

            <View style={styles.featuredHeroIcon}>
              <Text style={styles.featuredHeroEmoji}>
                {CATEGORIES.find((c) => c.id === featured.category)?.emoji}
              </Text>
            </View>

            <View style={styles.featuredBody}>
              <Text style={styles.featuredName}>{featured.name}</Text>
              <View style={styles.featuredMetaRow}>
                <Text style={styles.pinIcon}>📍</Text>
                <Text style={styles.featuredMeta}>
                  {[featured.neighbourhood, featured.city].filter(Boolean).join(', ')}
                </Text>
              </View>

              <View style={styles.featuredCtaRow}>
                <View style={styles.featuredOffer}>
                  <Text style={styles.multiplierTag}>{featured.multiplier}× VC</Text>
                  {featured.blurb && <Text style={styles.featuredBlurb}>{featured.blurb}</Text>}
                </View>
                <View style={styles.viewBtn}>
                  <Text style={styles.viewBtnText}>{featured.reward.label.toUpperCase()}</Text>
                  <Text style={styles.viewBtnArrow}>→</Text>
                </View>
              </View>
            </View>
          </Pressable>
        )}

        {/* List */}
        {rest.length > 0 ? (
          <View style={styles.listHeader}>
            <Text style={styles.listLabel}>NEAR YOU · {rest.length}</Text>
            <Text style={styles.listSort}>Highest reward</Text>
          </View>
        ) : !featured ? (
          <View style={styles.empty}>
            <Text style={styles.emptyIcon}>⌕</Text>
            <Text style={styles.emptyTitle}>No partners match</Text>
            <Text style={styles.emptySub}>Try a different category, city, or search.</Text>
          </View>
        ) : null}

        {rest.map((p) => (
          <Pressable
            key={p.id}
            onPress={() => openPartner(p)}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
          >
            <View style={[styles.rowLogo, { backgroundColor: p.gradient[0] }]}>
              <Text style={styles.rowLogoText}>{p.initial}</Text>
              <View style={[styles.rowLogoGloss, { backgroundColor: p.gradient[1] }]} />
              <View style={styles.multiplierMini}>
                <Text style={styles.multiplierMiniText}>{p.multiplier}×</Text>
              </View>
            </View>
            <View style={styles.rowBody}>
              <Text style={styles.rowName} numberOfLines={1}>{p.name}</Text>
              <View style={styles.rowMetaRow}>
                <Text style={styles.rowCategory}>
                  {CATEGORIES.find((c) => c.id === p.category)?.label}
                </Text>
                <Text style={styles.dot}>·</Text>
                <Text style={styles.rowCity} numberOfLines={1}>
                  {p.neighbourhood ? `${p.neighbourhood}, ` : ''}{p.city}
                </Text>
                {p.distanceKm !== undefined && (
                  <>
                    <Text style={styles.dot}>·</Text>
                    <Text style={styles.rowDistance}>{p.distanceKm} km</Text>
                  </>
                )}
              </View>
            </View>
            <View style={[
              styles.rewardChip,
              p.reward.kind === 'free' && styles.rewardChipFree,
              p.reward.kind === 'vc' && styles.rewardChipVc,
              p.reward.kind === 'discount' && styles.rewardChipDiscount,
            ]}>
              <Text style={[
                styles.rewardChipText,
                p.reward.kind === 'free' && { color: Colors.green },
                p.reward.kind === 'vc' && { color: Colors.gold },
                p.reward.kind === 'discount' && { color: Colors.blue },
              ]}>
                {p.reward.label}
              </Text>
            </View>
          </Pressable>
        ))}

        {/* How it works */}
        <View style={styles.howCard}>
          <Text style={styles.howLabel}>HOW IT WORKS</Text>
          <View style={styles.howRow}>
            <View style={styles.howNum}><Text style={styles.howNumText}>1</Text></View>
            <Text style={styles.howText}>Pay with any connected KLAR card at a partner.</Text>
          </View>
          <View style={styles.howRow}>
            <View style={styles.howNum}><Text style={styles.howNumText}>2</Text></View>
            <Text style={styles.howText}>KLAR Coins drop into your wallet within 24 hours.</Text>
          </View>
          <View style={styles.howRow}>
            <View style={styles.howNum}><Text style={styles.howNumText}>3</Text></View>
            <Text style={styles.howText}>Redeem for statement credits, gift cards, or KLAR Pro.</Text>
          </View>
        </View>
      </ScrollView>

      <PartnerOfferSheet partner={activePartner} onClose={() => setActivePartner(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg.primary },

  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 18, paddingTop: 8, paddingBottom: 12,
  },
  headerBtn: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.05)',
    alignItems: 'center', justifyContent: 'center',
  },
  headerBtnIcon: { color: Colors.gold, fontSize: 18 },
  headerCenter: { flex: 1, alignItems: 'center' },
  brand: { fontFamily: Fonts.serifItalic, fontSize: 22, color: Colors.gold, letterSpacing: 1 },

  scroll: { paddingHorizontal: 20, gap: 18 },

  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  titleAccent: { width: 3, height: 14, borderRadius: 2, backgroundColor: Colors.gold },
  maple: { fontSize: 14 },
  sectionLabel: { fontFamily: Fonts.monoMedium, fontSize: 11, color: Colors.text.secondary, letterSpacing: 2.5 },
  cityBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  cityText: { fontFamily: Fonts.sansMedium, fontSize: 13, color: Colors.blue },
  cityChevron: { fontSize: 10, color: Colors.blue },

  cityList: {
    backgroundColor: Colors.bg.surface1,
    borderRadius: 12,
    borderWidth: 1, borderColor: Colors.border.subtle,
    paddingVertical: 4,
  },
  cityRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 11 },
  cityRowActive: { backgroundColor: 'rgba(201,171,114,0.06)' },
  cityRowText: { fontFamily: Fonts.sansRegular, fontSize: 14, color: Colors.text.primary },
  cityRowTextActive: { color: Colors.gold, fontFamily: Fonts.sansBold },
  cityRowCheck: { color: Colors.gold, fontSize: 14 },

  lede: {
    fontFamily: Fonts.sansRegular, fontSize: 14,
    color: Colors.text.secondary, lineHeight: 21,
  },
  ledeAccent: { color: Colors.gold, fontFamily: Fonts.sansBold },

  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12,
    borderWidth: 1, borderColor: Colors.border.subtle,
  },
  searchIcon: { fontSize: 18, color: Colors.text.secondary },
  searchInput: { flex: 1, fontFamily: Fonts.sansRegular, fontSize: 15, color: Colors.text.primary },
  clearIcon: { fontSize: 22, color: Colors.text.secondary, paddingHorizontal: 4 },

  chipRow: { gap: 8, paddingRight: 20 },
  chip: {
    paddingHorizontal: 16, paddingVertical: 10, borderRadius: 50,
    backgroundColor: Colors.bg.surface1,
    borderWidth: 1, borderColor: Colors.border.subtle,
  },
  chipActive: { backgroundColor: Colors.gold, borderColor: Colors.gold },
  chipText: { fontFamily: Fonts.sansMedium, fontSize: 13, color: Colors.text.primary },
  chipTextActive: { color: Colors.bg.primary, fontFamily: Fonts.sansBold },

  // Featured
  featuredCard: {
    borderRadius: 22, padding: 20,
    minHeight: 280,
    overflow: 'hidden',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)',
    justifyContent: 'space-between',
    gap: 14,
  },
  featuredBg: { position: 'absolute', inset: 0 },
  featuredBgGlow: {
    position: 'absolute', width: 240, height: 240, borderRadius: 120,
    top: -60, right: -80, opacity: 0.45,
  },
  featuredBgGlow2: {
    position: 'absolute', width: 180, height: 180, borderRadius: 90,
    bottom: -40, left: -40, opacity: 0.25,
  },
  featuredHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  featuredBadge: {
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 4,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
  },
  featuredBadgeText: { fontFamily: Fonts.monoMedium, fontSize: 9, color: '#FFF', letterSpacing: 1.5 },
  categoryPill: {
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 50,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
  },
  categoryPillText: { fontFamily: Fonts.sansMedium, fontSize: 12, color: '#FFF' },

  featuredHeroIcon: {
    alignSelf: 'center',
    width: 90, height: 90, borderRadius: 24,
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center', justifyContent: 'center',
    marginVertical: 8,
  },
  featuredHeroEmoji: { fontSize: 44 },

  featuredBody: { gap: 8 },
  featuredName: { fontFamily: Fonts.serifItalic, fontSize: 26, color: '#FFF', lineHeight: 32 },
  featuredMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pinIcon: { fontSize: 12 },
  featuredMeta: { fontFamily: Fonts.sansRegular, fontSize: 13, color: 'rgba(255,255,255,0.7)' },

  featuredCtaRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginTop: 6, gap: 10,
  },
  featuredOffer: { flex: 1, gap: 4 },
  multiplierTag: {
    alignSelf: 'flex-start',
    fontFamily: Fonts.monoMedium, fontSize: 10, color: Colors.gold, letterSpacing: 1.2,
    backgroundColor: 'rgba(201,171,114,0.15)',
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.3)',
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4,
  },
  featuredBlurb: { fontFamily: Fonts.sansRegular, fontSize: 12, color: 'rgba(255,255,255,0.85)', lineHeight: 17 },

  viewBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: 'rgba(34,197,94,0.18)',
    borderWidth: 1, borderColor: 'rgba(34,197,94,0.45)',
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 50,
  },
  viewBtnText: { fontFamily: Fonts.sansBold, fontSize: 12, color: Colors.green, letterSpacing: 0.5 },
  viewBtnArrow: { color: Colors.green, fontSize: 14 },

  // List
  listHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginTop: 6, marginBottom: 2,
  },
  listLabel: { fontFamily: Fonts.monoMedium, fontSize: 10, color: Colors.text.secondary, letterSpacing: 2 },
  listSort: { fontFamily: Fonts.sansRegular, fontSize: 11, color: Colors.text.tertiary, fontStyle: 'italic' },

  row: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: Colors.bg.surface1,
    borderWidth: 1, borderColor: Colors.border.subtle,
    borderRadius: 16, padding: 12,
  },
  rowPressed: { transform: [{ scale: 0.99 }], backgroundColor: Colors.bg.surface2 },
  rowLogo: {
    width: 56, height: 56, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center',
    overflow: 'hidden', position: 'relative',
  },
  rowLogoText: { fontFamily: Fonts.serifItalic, fontSize: 26, color: '#FFF' },
  rowLogoGloss: { position: 'absolute', top: 0, left: 0, right: 0, height: '50%', opacity: 0.45 },
  multiplierMini: {
    position: 'absolute', bottom: 4, right: 4,
    backgroundColor: 'rgba(0,0,0,0.7)',
    paddingHorizontal: 4, paddingVertical: 1, borderRadius: 4,
  },
  multiplierMiniText: { fontFamily: Fonts.monoMedium, fontSize: 8, color: Colors.gold, letterSpacing: 0.5 },

  rowBody: { flex: 1, gap: 4 },
  rowName: { fontFamily: Fonts.sansBold, fontSize: 15, color: Colors.text.primary },
  rowMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  rowCategory: { fontFamily: Fonts.sansRegular, fontSize: 12, color: Colors.text.secondary },
  rowCity: { fontFamily: Fonts.sansRegular, fontSize: 12, color: Colors.text.tertiary, flex: 1 },
  rowDistance: { fontFamily: Fonts.monoRegular, fontSize: 11, color: Colors.text.secondary, letterSpacing: 0.3 },
  dot: { color: Colors.text.tertiary, fontSize: 12 },

  rewardChip: {
    paddingHorizontal: 12, paddingVertical: 6,
    borderRadius: 50,
    borderWidth: 1,
  },
  rewardChipFree: { backgroundColor: 'rgba(34,197,94,0.12)', borderColor: 'rgba(34,197,94,0.3)' },
  rewardChipVc: { backgroundColor: 'rgba(201,171,114,0.12)', borderColor: 'rgba(201,171,114,0.3)' },
  rewardChipDiscount: { backgroundColor: 'rgba(77,144,254,0.12)', borderColor: 'rgba(77,144,254,0.3)' },
  rewardChipText: { fontFamily: Fonts.monoMedium, fontSize: 11, letterSpacing: 0.5 },

  // Empty
  empty: { alignItems: 'center', paddingVertical: 36, gap: 8 },
  emptyIcon: { fontSize: 36, color: Colors.text.tertiary },
  emptyTitle: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.text.primary },
  emptySub: { fontFamily: Fonts.sansRegular, fontSize: 13, color: Colors.text.secondary },

  // How it works
  howCard: {
    backgroundColor: Colors.bg.surface1,
    borderWidth: 1, borderColor: Colors.border.subtle,
    borderRadius: 16, padding: 16, gap: 14,
    marginTop: 8,
  },
  howLabel: { fontFamily: Fonts.monoMedium, fontSize: 10, color: Colors.text.secondary, letterSpacing: 2 },
  howRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  howNum: {
    width: 26, height: 26, borderRadius: 13,
    backgroundColor: 'rgba(201,171,114,0.12)',
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.3)',
    alignItems: 'center', justifyContent: 'center',
  },
  howNumText: { fontFamily: Fonts.serifItalic, fontSize: 13, color: Colors.gold },
  howText: { flex: 1, fontFamily: Fonts.sansRegular, fontSize: 13, color: Colors.text.secondary, lineHeight: 19 },
});
