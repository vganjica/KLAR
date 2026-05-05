import { useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { BankLogo } from '@/components/ui/BankLogo';
import { BankId } from '@/constants/banks';

interface CardRow {
  id: string;
  name: string;
  last4: string;
  limit: number;
  balance: number;
  apr: number;
  bankId: BankId;
}

const CARDS: CardRow[] = [
  { id: '1', name: 'TD Cash Back Visa',  last4: '4022', limit: 5000, balance: 1240, apr: 19.99, bankId: 'td' },
  { id: '2', name: 'Capital One Savor',  last4: '8819', limit: 4500, balance: 680,  apr: 22.99, bankId: 'capital_one' },
  { id: '3', name: 'BMO World Elite',    last4: '1004', limit: 8000, balance: 520,  apr: 20.99, bankId: 'bmo' },
  { id: '4', name: 'CIBC Dividend Visa', last4: '3318', limit: 6000, balance: 0,    apr: 19.99, bankId: 'cibc' },
];

export default function PayCardSelectScreen() {
  const insets = useSafeAreaInsets();
  const [selected, setSelected] = useState<string[]>(['1', '2', '3']);

  const toggle = (id: string) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectedCards = CARDS.filter((c) => selected.includes(c.id));
  const totalAvailable = selectedCards.reduce((s, c) => s + (c.limit - c.balance), 0);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Handle */}
      <View style={styles.handle} />

      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerSub}>SELECT SOURCE CARDS</Text>
          <Text style={styles.headerTitle}>Which cards to use?</Text>
        </View>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={styles.closeBtn}>✕</Text>
        </Pressable>
      </View>

      {/* Available credit */}
      <View style={styles.creditBanner}>
        <Text style={styles.creditLabel}>COMBINED AVAILABLE CREDIT</Text>
        <Text style={styles.creditAmount}>${totalAvailable.toLocaleString()}</Text>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <Text style={styles.sectionLabel}>YOUR CARDS</Text>

        {CARDS.map((card) => {
          const isSel = selected.includes(card.id);
          const available = card.limit - card.balance;
          const utilPct = Math.round((card.balance / card.limit) * 100);

          return (
            <Pressable
              key={card.id}
              style={[styles.cardRow, isSel && styles.cardRowSel]}
              onPress={() => toggle(card.id)}
            >
              {/* Checkbox */}
              <View style={[styles.checkbox, isSel && styles.checkboxSel]}>
                {isSel && <Text style={styles.checkMark}>✓</Text>}
              </View>

              {/* Branded logo */}
              <BankLogo bankId={card.bankId} size={42} />

              {/* Info */}
              <View style={styles.cardInfo}>
                <Text style={styles.cardName}>{card.name}</Text>
                <Text style={styles.cardSub}>•••• {card.last4} · APR {card.apr}%</Text>

                {/* Utilization bar */}
                <View style={styles.utilBar}>
                  <View
                    style={[styles.utilFill, {
                      width: `${utilPct}%`,
                      backgroundColor: utilPct > 70 ? Colors.red : utilPct > 40 ? Colors.gold : Colors.green,
                    }]}
                  />
                </View>
              </View>

              {/* Available */}
              <View style={styles.cardAvail}>
                <Text style={[styles.availAmount, { color: isSel ? Colors.gold : 'rgba(241,245,255,0.7)' }]}>
                  ${available.toLocaleString()}
                </Text>
                <Text style={styles.availLabel}>AVAIL</Text>
              </View>
            </Pressable>
          );
        })}

        {/* Smart Split hint */}
        <View style={styles.hintCard}>
          <Text style={styles.hintIcon}>🤖</Text>
          <Text style={styles.hintText}>
            SMART SPLIT™ will automatically optimize allocation across your {selected.length} selected cards to protect your credit score.
          </Text>
        </View>
      </ScrollView>

      {/* CTA */}
      <View style={[styles.ctaWrap, { paddingBottom: insets.bottom + 16 }]}>
        <Pressable
          style={({ pressed }) => [
            styles.cta,
            pressed && styles.ctaPressed,
            selected.length === 0 && styles.ctaDim,
          ]}
          disabled={selected.length === 0}
          onPress={() => router.back()}
        >
          {selected.length > 0 && <View style={styles.ctaShadow} />}
          <View style={[styles.ctaInner, selected.length === 0 && styles.ctaInnerDim]}>
            <Text style={styles.ctaText}>
              CONFIRM {selected.length} CARD{selected.length !== 1 ? 'S' : ''} →
            </Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0E0F15' },

  handle: {
    width: 36, height: 4, borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignSelf: 'center', marginTop: 10, marginBottom: 4,
  },

  header: {
    flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingVertical: 16,
  },
  headerSub: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, letterSpacing: 2, marginBottom: 4 },
  headerTitle: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 26, color: 'rgba(241,245,255,0.92)' },
  closeBtn: { fontSize: 18, color: 'rgba(241,245,255,0.35)', marginTop: 4 },

  creditBanner: {
    marginHorizontal: 20, borderRadius: 14, padding: 16,
    backgroundColor: 'rgba(201,171,114,0.08)', borderWidth: 1, borderColor: 'rgba(201,171,114,0.18)',
    gap: 4, marginBottom: 4,
  },
  creditLabel: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, letterSpacing: 2 },
  creditAmount: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 32, color: Colors.gold, letterSpacing: -1 },

  scroll: { paddingHorizontal: 20, gap: 10, paddingBottom: 16, paddingTop: 8 },
  sectionLabel: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, letterSpacing: 2 },

  cardRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: 'transparent',
  },
  cardRowSel: { borderColor: 'rgba(201,171,114,0.25)', backgroundColor: 'rgba(201,171,114,0.04)' },

  checkbox: {
    width: 22, height: 22, borderRadius: 6,
    borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center', justifyContent: 'center',
  },
  checkboxSel: { backgroundColor: Colors.gold, borderColor: Colors.gold },
  checkMark: { fontSize: 12, color: '#08090D', fontWeight: '700' },

  cardIcon: { width: 42, height: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },

  cardInfo: { flex: 1, gap: 4 },
  cardName: { fontFamily: 'DMSans-Bold', fontSize: 14, color: 'rgba(241,245,255,0.9)' },
  cardSub: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, letterSpacing: 0.5 },

  utilBar: { height: 3, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 2, overflow: 'hidden', marginTop: 2 },
  utilFill: { height: 3, borderRadius: 2 },

  cardAvail: { alignItems: 'flex-end', gap: 2 },
  availAmount: { fontFamily: 'JetBrainsMono-Regular', fontSize: 15, letterSpacing: -0.5 },
  availLabel: { fontFamily: 'JetBrainsMono-Regular', fontSize: 8, color: Colors.text.tertiary, letterSpacing: 1 },

  hintCard: {
    flexDirection: 'row', gap: 10, alignItems: 'flex-start',
    backgroundColor: 'rgba(99,125,255,0.06)', borderRadius: 12, padding: 14,
    borderWidth: 1, borderColor: 'rgba(99,125,255,0.15)',
  },
  hintIcon: { fontSize: 16, marginTop: 1 },
  hintText: { flex: 1, fontFamily: 'DMSans-Regular', fontSize: 12, color: 'rgba(241,245,255,0.5)', lineHeight: 18 },

  ctaWrap: { paddingHorizontal: 20, paddingTop: 8 },
  cta: { position: 'relative' },
  ctaPressed: { transform: [{ translateY: 3 }] },
  ctaDim: {},
  ctaShadow: { position: 'absolute', top: 4, left: 4, right: -4, bottom: -4, backgroundColor: Colors.gold, borderRadius: 6, opacity: 0.35 },
  ctaInner: { backgroundColor: Colors.gold, borderRadius: 6, paddingVertical: 18, alignItems: 'center' },
  ctaInnerDim: { backgroundColor: 'rgba(201,171,114,0.2)' },
  ctaText: { fontFamily: 'JetBrainsMono-Regular', fontSize: 13, letterSpacing: 2, color: '#08090D', fontWeight: '700' },
});
