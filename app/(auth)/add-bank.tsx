import { useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, TextInput, FlatList } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { Banks, BankId, BIG_SIX } from '@/constants/banks';
import { BankLogo } from '@/components/ui/BankLogo';
import { haptics } from '@/lib/haptics';

// All catalogued institutions, grouped A→Z derived from constants/banks.ts.
type Row = { id: BankId; name: string; shortName: string; color: string; subtitle: string };

const ALL_ROWS: Row[] = (Object.values(Banks) as { id: BankId; name: string; shortName: string; color: string }[])
  .map((b) => ({
    id: b.id,
    name: b.name,
    shortName: b.shortName,
    color: b.color,
    subtitle: BIG_SIX.includes(b.id) ? 'BIG SIX · BANK' : 'BANK',
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

function groupByLetter(rows: Row[]): { letter: string; rows: Row[] }[] {
  const map = new Map<string, Row[]>();
  for (const r of rows) {
    const k = r.name[0].toUpperCase();
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(r);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([letter, rows]) => ({ letter, rows }));
}

export default function AddBankScreen() {
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<BankId[]>(['td', 'cibc', 'bmo']);

  const toggle = (id: BankId) => {
    haptics.selection();
    setSelectedIds((prev) => prev.includes(id) ? prev.filter((b) => b !== id) : [...prev, id]);
  };

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? ALL_ROWS.filter((r) => r.name.toLowerCase().includes(q) || r.shortName.toLowerCase().includes(q))
      : ALL_ROWS;
    return groupByLetter(filtered);
  }, [search]);

  const big6Rows = useMemo(() => BIG_SIX.map((id) => ALL_ROWS.find((r) => r.id === id)!).filter(Boolean), []);

  const showBig6 = !search.trim();
  const noResults = !!search.trim() && filteredGroups.length === 0;

  return (
    <View style={[styles.container, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}>
      {/* Nav */}
      <View style={styles.nav}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={styles.back}>←</Text>
        </Pressable>
        <Text style={styles.title}>Add a bank</Text>
        <View style={styles.counterPill}>
          <Text style={styles.counterText}>{selectedIds.length}</Text>
        </View>
      </View>

      {/* Search */}
      <View style={styles.searchWrap}>
        <Text style={styles.searchIcon}>⌕</Text>
        <TextInput
          style={styles.searchInput}
          placeholder="Search 100+ Canadian institutions"
          placeholderTextColor="rgba(241,245,255,0.3)"
          value={search}
          onChangeText={setSearch}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
        />
        {!!search && (
          <Pressable onPress={() => setSearch('')} hitSlop={10}>
            <Text style={styles.clearIcon}>×</Text>
          </Pressable>
        )}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >
        {showBig6 && (
          <>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>BIG SIX</Text>
              <Text style={styles.sectionHint}>Most Canadians start here</Text>
            </View>

            <View style={styles.grid}>
              {big6Rows.map((b) => {
                const isSel = selectedIds.includes(b.id);
                return (
                  <Pressable
                    key={b.id}
                    style={({ pressed }) => [
                      styles.tile,
                      isSel && styles.tileSelected,
                      pressed && styles.tilePressed,
                    ]}
                    onPress={() => toggle(b.id)}
                  >
                    <BankLogo bankId={b.id} size={48} />
                    <Text style={[styles.tileName, isSel && styles.tileNameSelected]} numberOfLines={1}>
                      {b.shortName}
                    </Text>
                    {isSel && (
                      <View style={styles.tileCheck}>
                        <Text style={styles.tileCheckMark}>✓</Text>
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.divider} />
          </>
        )}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            {search ? `RESULTS · ${filteredGroups.reduce((s, g) => s + g.rows.length, 0)}` : 'ALL INSTITUTIONS'}
          </Text>
          {!search && <Text style={styles.sectionHint}>A → Z</Text>}
        </View>

        {noResults && (
          <View style={styles.empty}>
            <Text style={styles.emptyIcon}>⌕</Text>
            <Text style={styles.emptyTitle}>No matches for "{search}"</Text>
            <Text style={styles.emptySub}>Don't see your bank? We'll add it on request.</Text>
            <Pressable style={styles.emptyBtn} onPress={() => { /* TODO: request flow */ }}>
              <Text style={styles.emptyBtnText}>Request a bank</Text>
            </Pressable>
          </View>
        )}

        {filteredGroups.map((group) => (
          <View key={group.letter} style={styles.group}>
            <Text style={styles.letterIndex}>{group.letter}</Text>
            {group.rows.map((bank) => {
              const isSel = selectedIds.includes(bank.id);
              return (
                <Pressable
                  key={bank.id}
                  style={({ pressed }) => [
                    styles.bankRow,
                    isSel && styles.bankRowSelected,
                    pressed && styles.bankRowPressed,
                  ]}
                  onPress={() => toggle(bank.id)}
                >
                  <BankLogo bankId={bank.id} size={42} />
                  <View style={styles.bankInfo}>
                    <Text style={[styles.bankName, isSel && { color: Colors.gold }]}>{bank.name}</Text>
                    <Text style={styles.bankSub}>{bank.subtitle}</Text>
                  </View>
                  <View style={[styles.checkCircle, isSel && styles.checkCircleActive]}>
                    {isSel && <Text style={styles.checkMark}>✓</Text>}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>

      <View style={styles.ctaWrap}>
        <Pressable
          style={({ pressed }) => [styles.cta, pressed && styles.ctaPressed, selectedIds.length === 0 && styles.ctaDisabled]}
          onPress={() => selectedIds.length > 0 && router.back()}
          disabled={selectedIds.length === 0}
        >
          {selectedIds.length > 0 && <View style={styles.ctaShadow} />}
          <View style={[styles.ctaInner, selectedIds.length === 0 && styles.ctaInnerDim]}>
            <Text style={[styles.ctaText, selectedIds.length === 0 && styles.ctaTextDim]}>
              {selectedIds.length === 0
                ? 'Select at least one bank'
                : `Continue with ${selectedIds.length} ${selectedIds.length === 1 ? 'bank' : 'banks'} →`}
            </Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#06080E' },

  nav: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, marginBottom: 18,
  },
  back: { fontSize: 22, color: Colors.gold, width: 30 },
  title: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 22, color: Colors.gold, letterSpacing: 0.3 },
  counterPill: {
    minWidth: 30, height: 30, borderRadius: 15,
    paddingHorizontal: 10,
    backgroundColor: 'rgba(201,171,114,0.14)',
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.3)',
    alignItems: 'center', justifyContent: 'center',
  },
  counterText: { fontFamily: 'JetBrainsMono-Medium', fontSize: 12, color: Colors.gold },

  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 16, paddingHorizontal: 16, paddingVertical: 14,
    marginHorizontal: 20, marginBottom: 20,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)',
  },
  searchIcon: { fontSize: 18, color: 'rgba(241,245,255,0.5)' },
  searchInput: { flex: 1, fontFamily: 'DMSans-Regular', fontSize: 15, color: Colors.text.primary },
  clearIcon: { fontSize: 22, color: 'rgba(241,245,255,0.4)', paddingHorizontal: 4 },

  scroll: { paddingHorizontal: 20, paddingBottom: 20 },

  sectionHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginBottom: 14, marginTop: 4,
  },
  sectionTitle: { fontFamily: 'JetBrainsMono-Medium', fontSize: 10, color: Colors.text.secondary, letterSpacing: 2 },
  sectionHint: { fontFamily: 'DMSans-Regular', fontSize: 11, color: Colors.text.tertiary, fontStyle: 'italic' },

  // Big Six grid
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 4 },
  tile: {
    width: '31.5%',
    aspectRatio: 1,
    backgroundColor: Colors.bg.surface1,
    borderRadius: 16,
    borderWidth: 1, borderColor: Colors.border.subtle,
    padding: 10,
    alignItems: 'center', justifyContent: 'center',
    gap: 8,
    position: 'relative',
  },
  tileSelected: {
    borderColor: Colors.gold,
    backgroundColor: 'rgba(201,171,114,0.06)',
  },
  tilePressed: { transform: [{ scale: 0.97 }] },
  tileName: { fontFamily: 'DMSans-Bold', fontSize: 12, color: Colors.text.primary, letterSpacing: 0.2 },
  tileNameSelected: { color: Colors.gold },
  tileCheck: {
    position: 'absolute', top: 8, right: 8,
    width: 20, height: 20, borderRadius: 10,
    backgroundColor: Colors.gold,
    alignItems: 'center', justifyContent: 'center',
  },
  tileCheckMark: { fontFamily: 'DMSans-Bold', fontSize: 11, color: '#06080E' },

  divider: {
    height: 1, backgroundColor: Colors.border.subtle,
    marginVertical: 22,
  },

  group: { marginBottom: 6 },
  letterIndex: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 28, color: 'rgba(201,171,114,0.4)',
    marginTop: 8, marginBottom: 6, paddingLeft: 4,
  },
  bankRow: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: Colors.bg.surface1,
    borderRadius: 14, padding: 12,
    marginBottom: 8,
    borderWidth: 1, borderColor: Colors.border.subtle,
  },
  bankRowSelected: { borderColor: Colors.gold, backgroundColor: 'rgba(201,171,114,0.05)' },
  bankRowPressed: { transform: [{ scale: 0.99 }], backgroundColor: Colors.bg.surface2 },
  bankInfo: { flex: 1, gap: 3 },
  bankName: { fontFamily: 'DMSans-Bold', fontSize: 15, color: Colors.text.primary },
  bankSub: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.secondary, letterSpacing: 1.2 },
  checkCircle: {
    width: 26, height: 26, borderRadius: 13,
    borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center', justifyContent: 'center',
  },
  checkCircleActive: { backgroundColor: Colors.gold, borderColor: Colors.gold },
  checkMark: { fontFamily: 'DMSans-Bold', fontSize: 13, color: '#06080E' },

  // Empty state
  empty: { alignItems: 'center', paddingVertical: 36, gap: 8 },
  emptyIcon: { fontSize: 36, color: Colors.text.tertiary, marginBottom: 4 },
  emptyTitle: { fontFamily: 'DMSans-Bold', fontSize: 16, color: Colors.text.primary },
  emptySub: { fontFamily: 'DMSans-Regular', fontSize: 13, color: Colors.text.secondary, textAlign: 'center', maxWidth: 260 },
  emptyBtn: {
    marginTop: 12, paddingHorizontal: 18, paddingVertical: 10,
    borderWidth: 1, borderColor: Colors.goldBorder, borderRadius: 50,
  },
  emptyBtnText: { fontFamily: 'DMSans-Bold', fontSize: 13, color: Colors.gold },

  // CTA
  ctaWrap: { paddingHorizontal: 20, paddingTop: 8 },
  cta: { position: 'relative' },
  ctaPressed: { transform: [{ translateY: 3 }] },
  ctaDisabled: {},
  ctaShadow: {
    position: 'absolute', top: 5, left: 4, right: -4, bottom: -5,
    backgroundColor: Colors.gold, borderRadius: 50, opacity: 0.35,
  },
  ctaInner: { backgroundColor: Colors.gold, borderRadius: 50, paddingVertical: 18, alignItems: 'center' },
  ctaInnerDim: { backgroundColor: 'rgba(201,171,114,0.18)' },
  ctaText: { fontFamily: 'DMSans-Bold', fontSize: 15, color: '#06080E' },
  ctaTextDim: { color: 'rgba(201,171,114,0.55)' },
});
