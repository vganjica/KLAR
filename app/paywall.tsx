import { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, Switch } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';

const CAPABILITIES = [
  { label: 'Real-time Terminal Execution', desc: 'Instant query processing and ledger updates', free: true, pro: true },
  { label: 'Advanced Data Analytics', desc: 'Predictive modeling and historical depth', free: false, pro: true },
  { label: 'Priority API Access', desc: 'Zero-latency endpoints for all calls', free: false, pro: true },
  { label: 'Concierge Support', desc: '24/7 direct line to technical architects', free: false, pro: true },
];

export default function PaywallScreen() {
  const insets = useSafeAreaInsets();
  const [annual, setAnnual] = useState(true);
  const price = annual ? 7.99 : 9.99;

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.termIcon}>⊞</Text>
          <Text style={styles.brand}>KLAR Pro</Text>
        </View>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={styles.closeIcon}>✕</Text>
        </Pressable>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {/* Hero */}
        <View style={styles.heroBlock}>
          <Text style={styles.heroSub}>ELEVATED TECHNICAL INTELLIGENCE</Text>
          <Text style={styles.heroTitle}>Everything you{'\n'}need...</Text>
          <Text style={styles.heroTitleGold}>and then some.</Text>
        </View>

        {/* Billing toggle */}
        <View style={styles.billingRow}>
          <Text style={[styles.billingLabel, !annual && styles.billingLabelActive]}>MONTHLY</Text>
          <Switch
            value={annual}
            onValueChange={setAnnual}
            trackColor={{ false: 'rgba(255,255,255,0.15)', true: Colors.gold }}
            thumbColor="#fff"
          />
          <Text style={[styles.billingLabel, annual && styles.billingLabelActive]}>ANNUAL (-20%)</Text>
        </View>

        {/* Price */}
        <View style={styles.priceBlock}>
          <Text style={styles.price}>${price.toFixed(2)}</Text>
          <Text style={styles.pricePeriod}>/ MONTH</Text>
        </View>
        <Text style={styles.priceSub}>FOUNDING MEMBER PRICING LOCKED FOR LIFE</Text>

        {/* Capabilities table */}
        <View style={styles.capTable}>
          <View style={styles.capHeader}>
            <Text style={styles.capHeaderLabel}>CAPABILITIES</Text>
            <Text style={styles.capHeaderCol}>FREE</Text>
            <Text style={[styles.capHeaderCol, { color: Colors.gold }]}>PRO</Text>
          </View>
          {CAPABILITIES.map((cap, i) => (
            <View key={i} style={[styles.capRow, i < CAPABILITIES.length - 1 && styles.capRowBorder]}>
              <View style={styles.capLeft}>
                <Text style={styles.capLabel}>{cap.label}</Text>
                <Text style={styles.capDesc}>{cap.desc}</Text>
              </View>
              <View style={styles.capCheck}>
                <Text style={{ color: cap.free ? Colors.green : 'rgba(255,255,255,0.2)', fontSize: 14 }}>
                  {cap.free ? '✓' : '✕'}
                </Text>
              </View>
              <View style={styles.capCheck}>
                <Text style={{ color: cap.pro ? Colors.gold : 'rgba(255,255,255,0.2)', fontSize: 14 }}>
                  {cap.pro ? '✓' : '✕'}
                </Text>
              </View>
            </View>
          ))}
        </View>

        {/* CTA */}
        <Pressable style={({ pressed }) => [styles.cta, pressed && styles.ctaPressed]}>
          <View style={styles.ctaShadow} />
          <View style={styles.ctaInner}>
            <Text style={styles.ctaText}>START 14-DAY FREE TRIAL →</Text>
          </View>
        </Pressable>
        <Text style={styles.trialNote}>NO CREDIT CARD REQUIRED FOR TRIAL ACCESS</Text>

        {/* Feature images */}
        <View style={styles.featureCard}>
          <View style={styles.featureThumb} />
          <Text style={styles.featureTitle}>Unrivaled Precision</Text>
          <Text style={styles.featureSub}>ADVANCED LOGIC ENGINE</Text>
        </View>
        <View style={styles.featureCard}>
          <View style={[styles.featureThumb, { backgroundColor: 'rgba(99,130,255,0.1)' }]} />
          <Text style={styles.featureTitle}>Global Scaling</Text>
          <Text style={styles.featureSub}>MULTI-NODE DISTRIBUTION</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#08090D' },
  scroll: { paddingHorizontal: 20, gap: 20, paddingBottom: 40 },

  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 12 },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  termIcon: { fontSize: 14, color: Colors.gold },
  brand: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 18, color: Colors.gold, letterSpacing: 1 },
  closeIcon: { fontSize: 18, color: 'rgba(241,245,255,0.4)' },

  heroBlock: { gap: 4 },
  heroSub: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, letterSpacing: 2 },
  heroTitle: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 36, color: 'rgba(241,245,255,0.92)', lineHeight: 44 },
  heroTitleGold: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 36, color: Colors.gold, lineHeight: 44 },

  billingRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  billingLabel: { fontFamily: 'JetBrainsMono-Regular', fontSize: 10, color: 'rgba(241,245,255,0.35)', letterSpacing: 1 },
  billingLabelActive: { color: 'rgba(241,245,255,0.75)' },

  priceBlock: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  price: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 52, color: 'rgba(241,245,255,0.92)', letterSpacing: -1 },
  pricePeriod: { fontFamily: 'JetBrainsMono-Regular', fontSize: 14, color: Colors.text.tertiary, marginBottom: 10 },
  priceSub: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, letterSpacing: 1 },

  capTable: { backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 16, overflow: 'hidden' },
  capHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.06)' },
  capHeaderLabel: { flex: 1, fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, letterSpacing: 1.5 },
  capHeaderCol: { width: 36, fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, letterSpacing: 1, textAlign: 'center' },
  capRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  capRowBorder: { borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)' },
  capLeft: { flex: 1, gap: 3 },
  capLabel: { fontFamily: 'DMSans-Bold', fontSize: 13, color: 'rgba(241,245,255,0.85)' },
  capDesc: { fontFamily: 'DMSans-Regular', fontSize: 11, color: Colors.text.tertiary, lineHeight: 16 },
  capCheck: { width: 36, alignItems: 'center' },

  cta: { position: 'relative' },
  ctaPressed: { transform: [{ translateY: 3 }] },
  ctaShadow: { position: 'absolute', top: 5, left: 4, right: -4, bottom: -5, backgroundColor: Colors.gold, borderRadius: 50, opacity: 0.35 },
  ctaInner: { backgroundColor: Colors.gold, borderRadius: 50, paddingVertical: 18, alignItems: 'center' },
  ctaText: { fontFamily: 'JetBrainsMono-Regular', fontSize: 12, letterSpacing: 2, color: '#08090D', fontWeight: '700' },
  trialNote: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, textAlign: 'center', letterSpacing: 1 },

  featureCard: { backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 16, overflow: 'hidden', gap: 12, padding: 16 },
  featureThumb: { height: 120, backgroundColor: 'rgba(201,171,114,0.06)', borderRadius: 10 },
  featureTitle: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 22, color: Colors.gold },
  featureSub: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, letterSpacing: 2 },
});
