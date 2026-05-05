import { useState, useMemo } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { Banks, BIG_SIX, BankId } from '@/constants/banks';
import { BankLogo } from '@/components/ui/BankLogo';
import { useOnboardingStore } from '@/stores/onboardingStore';
import { haptics } from '@/lib/haptics';
import { FlinksConnect } from '@/components/ui/FlinksConnect';
import { PlaidConnect } from '@/components/ui/PlaidConnect';
import { useQueryClient } from '@tanstack/react-query';
import { QK } from '@/data/queryKeys';
import { useAuthStore } from '@/stores/authStore';

// Multi-bank sequential connection.
//
// Why multi-bank: Canadians carry an average of 2.7 credit cards across
// multiple issuers. Statement balance + minimum + due date for each card
// requires a connection to that card's issuer (Plaid Canada doesn't return
// liabilities/get; Flinks scrapes per-portal).
//
// Why sequential (not concurrent): the bank-connect widgets (Plaid Link,
// Flinks Connect) authorize ONE institution per session. We launch them
// in sequence — connect TD, then CIBC, then BMO. Each success queues the
// next bank automatically until done.
//
// UX framing: "Connect once. KLAR keeps your balances current forever." —
// the per-bank auth is a one-time investment for permanent automation.

interface BankResult {
  id: BankId;
  cards: number;
  accounts: number;
  institution: string;
  profile_prefill?: { first_name: string | null; last_name: string | null };
}

export default function BankSelectScreen() {
  const insets = useSafeAreaInsets();
  const fullName = useOnboardingStore((s) => s.fullName);
  const firstName = (fullName?.trim().split(/\s+/)[0]) || 'there';

  const [selected, setSelected] = useState<BankId[]>([]);

  // Sequential connection state.
  const [queue, setQueue] = useState<BankId[]>([]);          // remaining banks to connect
  const [completed, setCompleted] = useState<BankResult[]>([]);
  const [currentBank, setCurrentBank] = useState<BankId | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);

  const qc = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const setProfilePrefill = useOnboardingStore((s) => s.setProfilePrefill);

  const totalToConnect = selected.length;
  const connectedCount = completed.length;
  const progress = totalToConnect > 0 ? connectedCount / totalToConnect : 0;

  // ─── Toggle a bank in/out of selection ───────────────────────────────────
  const toggle = (id: BankId) => {
    if (connectOpen) return; // can't change selection mid-flow
    haptics.selection();
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((b) => b !== id) : [...prev, id],
    );
  };

  // ─── Begin the sequential flow ────────────────────────────────────────────
  const handleStart = () => {
    if (selected.length === 0 || connectOpen) return;
    haptics.medium();
    setCompleted([]);
    setQueue([...selected.slice(1)]);   // queue holds banks 2..N
    setCurrentBank(selected[0]);        // start with bank 1
    setConnectOpen(true);
  };

  // ─── On every per-bank success, advance to the next bank or finish ───────
  const onConnectSuccess = (result: { cards: number; accounts: number; institution: string; profile_prefill?: { first_name: string | null; last_name: string | null } }) => {
    if (!currentBank) return;

    if (result.profile_prefill && completed.length === 0) {
      // Use the first bank's identity as profile prefill.
      setProfilePrefill(result.profile_prefill);
    }

    const myResult: BankResult = { id: currentBank, ...result };
    const nextCompleted = [...completed, myResult];
    setCompleted(nextCompleted);

    qc.invalidateQueries({ queryKey: QK.homeDashboard(userId) });
    qc.invalidateQueries({ queryKey: QK.cards(userId) });

    if (queue.length === 0) {
      // All banks connected — route to confirmation.
      setConnectOpen(false);
      setCurrentBank(null);
      const totalCards = nextCompleted.reduce((s, r) => s + r.cards, 0);
      const totalAccounts = nextCompleted.reduce((s, r) => s + r.accounts, 0);
      const institutions = nextCompleted.map((r) => r.institution).join(', ');
      router.push({
        pathname: '/(auth)/banks-connected',
        params: {
          cards: String(totalCards),
          accounts: String(totalAccounts),
          institution: institutions,
        },
      });
      return;
    }

    // Pop the next bank from the queue and reopen the connect widget.
    const next = queue[0];
    setQueue((q) => q.slice(1));
    setCurrentBank(next);
    // Brief close → reopen so the widget loads a fresh session for the next bank.
    setConnectOpen(false);
    setTimeout(() => setConnectOpen(true), 250);
  };

  const onConnectClose = () => {
    setConnectOpen(false);
    // If user bailed mid-sequence, clear the queue so they can edit selection.
    if (queue.length > 0) {
      setQueue([]);
      setCurrentBank(null);
    }
  };

  const currentBankInfo = currentBank ? Banks[currentBank] : null;
  const isFlowing = connectOpen || queue.length > 0;

  // CTA copy
  const ctaText = useMemo(() => {
    if (selected.length === 0) return 'Select your banks';
    if (selected.length === 1) return `CONNECT ${Banks[selected[0]].shortName.toUpperCase()} →`;
    return `CONNECT ${selected.length} BANKS →`;
  }, [selected]);

  // ─── Render ──────────────────────────────────────────────────────────────
  return (
    <View style={[styles.container, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}>
      <View style={styles.nav}>
        <Pressable onPress={() => router.back()} hitSlop={12} disabled={isFlowing}>
          <Text style={[styles.back, isFlowing && { opacity: 0.4 }]}>←</Text>
        </Pressable>
        <Text style={styles.title}>CONNECT_V01</Text>
        <Text style={styles.step}>STEP 02 / 04</Text>
      </View>

      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: '50%' }]} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>BANK CONNECTION · ONE-TIME SETUP</Text>
        </View>

        <Text style={styles.headline}>
          Connect your{'\n'}cards,{' '}
          <Text style={styles.nameHighlight}>{firstName}.</Text>
        </Text>
        <Text style={styles.sub}>
          Pick every Canadian bank where you hold a credit card or chequing
          account. <Text style={styles.subAccent}>Connect once. KLAR keeps your balances current forever.</Text>
        </Text>

        <View style={styles.trustPill}>
          <Text style={styles.trustIcon}>🔒</Text>
          <Text style={styles.trustText}>
            Read-only · 256-bit encrypted · You can disconnect anytime in Settings
          </Text>
        </View>

        <Text style={styles.sectionTitle}>BIG SIX · MOST CANADIANS BANK HERE</Text>

        <View style={styles.grid}>
          {BIG_SIX.map((id) => {
            const bank = Banks[id];
            const isSelected = selected.includes(id);
            const isComplete = completed.some((c) => c.id === id);
            return (
              <Pressable
                key={id}
                style={({ pressed }) => [
                  styles.tile,
                  isSelected && styles.tileSelected,
                  isComplete && styles.tileComplete,
                  pressed && !isFlowing && styles.tilePressed,
                ]}
                onPress={() => toggle(id)}
                disabled={isFlowing}
              >
                <BankLogo bankId={id} size={52} />
                <Text style={[styles.tileName, isSelected && styles.tileNameSelected]} numberOfLines={1}>
                  {bank.shortName}
                </Text>
                {isComplete ? (
                  <View style={[styles.tileCheck, { backgroundColor: Colors.green }]}>
                    <Text style={styles.tileCheckMark}>✓</Text>
                  </View>
                ) : isSelected ? (
                  <View style={styles.tileCheck}>
                    <Text style={styles.tileCheckMark}>✓</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        <Pressable
          style={[styles.addBank, isFlowing && { opacity: 0.5 }]}
          onPress={() => !isFlowing && router.push('/(auth)/add-bank')}
          disabled={isFlowing}
        >
          <Text style={styles.addBankIcon}>+</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.addBankText}>I bank somewhere else</Text>
            <Text style={styles.addBankSub}>100+ Canadian institutions supported</Text>
          </View>
          <Text style={styles.addBankChevron}>›</Text>
        </Pressable>

        {selected.length > 1 && (
          <View style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>YOU'LL CONNECT THESE — IN ORDER</Text>
            <View style={styles.summaryRow}>
              {selected.map((id, i) => {
                const bank = Banks[id];
                const isDone = completed.some((c) => c.id === id);
                const isCurrent = currentBank === id;
                return (
                  <View key={id} style={styles.summaryItem}>
                    <View style={[
                      styles.summaryStep,
                      isDone && { backgroundColor: Colors.green },
                      isCurrent && { backgroundColor: Colors.gold },
                    ]}>
                      <Text style={[
                        styles.summaryStepText,
                        (isDone || isCurrent) && { color: '#06080E' },
                      ]}>
                        {isDone ? '✓' : i + 1}
                      </Text>
                    </View>
                    <BankLogo bankId={id} size={28} />
                    <Text style={styles.summaryName}>{bank.shortName}</Text>
                  </View>
                );
              })}
            </View>
            <Text style={styles.summaryHint}>
              Each bank takes ~30 seconds. After today, KLAR refreshes them automatically.
            </Text>
          </View>
        )}
      </ScrollView>

      {/* Sticky progress band when mid-flow */}
      {isFlowing && currentBankInfo && (
        <View style={styles.progressBand}>
          <Text style={styles.progressBandLabel}>
            CONNECTING {connectedCount + 1} OF {totalToConnect}
          </Text>
          <Text style={styles.progressBandBank}>{currentBankInfo.shortName}</Text>
          <View style={styles.progressBandTrack}>
            <View style={[styles.progressBandFill, { width: `${progress * 100}%` }]} />
          </View>
        </View>
      )}

      <View style={styles.ctaWrap}>
        <Pressable
          style={({ pressed }) => [
            styles.cta,
            pressed && !isFlowing && styles.ctaPressed,
            (selected.length === 0 || isFlowing) && styles.ctaDisabled,
          ]}
          onPress={handleStart}
          disabled={selected.length === 0 || isFlowing}
        >
          {selected.length > 0 && !isFlowing && <View style={styles.ctaShadow} />}
          <View style={[
            styles.ctaInner,
            (selected.length === 0 || isFlowing) && styles.ctaInnerDim,
          ]}>
            <Text style={[
              styles.ctaText,
              (selected.length === 0 || isFlowing) && styles.ctaTextDim,
            ]}>
              {isFlowing ? 'CONNECTING…' : ctaText}
            </Text>
          </View>
        </Pressable>
      </View>

      {/* Provider toggled at build time. EXPO_PUBLIC_BANK_CONNECT_PROVIDER
          decides which widget hosts the connection. Both produce the same
          { cards, accounts, institution, profile_prefill } shape. */}
      {BANK_CONNECT_PROVIDER === 'plaid' ? (
        <PlaidConnect
          visible={connectOpen}
          onClose={onConnectClose}
          onSuccess={onConnectSuccess}
          preSelectInstitution={currentBankInfo?.shortName}
        />
      ) : (
        <FlinksConnect
          visible={connectOpen}
          onClose={onConnectClose}
          onSuccess={onConnectSuccess}
        />
      )}
    </View>
  );
}

const BANK_CONNECT_PROVIDER: 'plaid' | 'flinks' =
  (process.env.EXPO_PUBLIC_BANK_CONNECT_PROVIDER as 'plaid' | 'flinks') ?? 'plaid';

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#06080E' },

  nav: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, marginBottom: 12,
  },
  back: { fontSize: 22, color: Colors.gold },
  title: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 16, color: Colors.gold, letterSpacing: 1 },
  step: { fontFamily: 'JetBrainsMono-Regular', fontSize: 10, color: Colors.text.tertiary, letterSpacing: 1 },

  progressTrack: { height: 3, backgroundColor: 'rgba(255,255,255,0.08)', marginHorizontal: 20, marginBottom: 22 },
  progressFill: { height: 3, backgroundColor: Colors.gold, borderRadius: 2 },

  scroll: { paddingHorizontal: 20, gap: 18, paddingBottom: 16 },

  badge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(201,171,114,0.10)',
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.28)',
    borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4,
  },
  badgeText: { fontFamily: 'JetBrainsMono-Medium', fontSize: 9, color: Colors.gold, letterSpacing: 1.8 },

  headline: { fontFamily: 'DMSans-Bold', fontSize: 32, color: Colors.text.primary, lineHeight: 40 },
  nameHighlight: { fontFamily: 'DMSerifDisplay-Italic', color: Colors.gold },
  sub: { fontFamily: 'DMSans-Regular', fontSize: 14, color: Colors.text.secondary, lineHeight: 21 },
  subAccent: { fontFamily: 'DMSans-SemiBold', color: Colors.gold },

  trustPill: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: 'rgba(34,197,94,0.08)',
    borderWidth: 1, borderColor: 'rgba(34,197,94,0.2)',
    borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12,
  },
  trustIcon: { fontSize: 14 },
  trustText: { flex: 1, fontFamily: 'DMSans-Regular', fontSize: 12, color: Colors.green, lineHeight: 18 },

  sectionTitle: {
    fontFamily: 'JetBrainsMono-Medium',
    fontSize: 10, color: Colors.text.secondary, letterSpacing: 2,
    marginTop: 4,
  },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: {
    width: '31.5%',
    aspectRatio: 1,
    backgroundColor: Colors.bg.surface1,
    borderRadius: 16,
    borderWidth: 1, borderColor: Colors.border.subtle,
    padding: 10,
    alignItems: 'center', justifyContent: 'center',
    gap: 10,
    position: 'relative',
  },
  tileSelected: { borderColor: Colors.gold, backgroundColor: 'rgba(201,171,114,0.06)' },
  tileComplete: { borderColor: Colors.green, backgroundColor: 'rgba(34,197,94,0.06)' },
  tilePressed: { transform: [{ scale: 0.96 }] },
  tileName: { fontFamily: 'DMSans-Bold', fontSize: 13, color: Colors.text.primary },
  tileNameSelected: { color: Colors.gold },
  tileCheck: {
    position: 'absolute', top: 8, right: 8,
    width: 22, height: 22, borderRadius: 11,
    backgroundColor: Colors.gold,
    alignItems: 'center', justifyContent: 'center',
  },
  tileCheckMark: { fontFamily: 'DMSans-Bold', fontSize: 12, color: '#06080E' },

  addBank: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    borderWidth: 1.5, borderColor: 'rgba(77,144,254,0.35)',
    borderStyle: 'dashed', borderRadius: 14,
    paddingVertical: 16, paddingHorizontal: 16,
  },
  addBankIcon: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: 'rgba(77,144,254,0.15)',
    color: Colors.blue,
    fontFamily: 'DMSans-Bold', fontSize: 22,
    textAlign: 'center', textAlignVertical: 'center', lineHeight: 36,
  },
  addBankText: { fontFamily: 'DMSans-Bold', fontSize: 15, color: Colors.blue },
  addBankSub: { fontFamily: 'DMSans-Regular', fontSize: 12, color: 'rgba(77,144,254,0.65)', marginTop: 2 },
  addBankChevron: { fontSize: 22, color: Colors.blue },

  summaryCard: {
    backgroundColor: Colors.bg.surface1,
    borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: Colors.border.subtle,
    gap: 12,
  },
  summaryLabel: { fontFamily: 'JetBrainsMono-Medium', fontSize: 9, color: Colors.gold, letterSpacing: 1.8 },
  summaryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, alignItems: 'flex-start' },
  summaryItem: { alignItems: 'center', gap: 4, minWidth: 56 },
  summaryStep: {
    width: 20, height: 20, borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center', justifyContent: 'center',
  },
  summaryStepText: { fontFamily: 'JetBrainsMono-Medium', fontSize: 10, color: Colors.text.secondary },
  summaryName: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.secondary, letterSpacing: 1 },
  summaryHint: {
    fontFamily: 'DMSans-Regular',
    fontSize: 11, color: Colors.text.tertiary,
    fontStyle: 'italic',
    lineHeight: 16,
  },

  /* Sticky progress band — visible only mid-flow */
  progressBand: {
    paddingHorizontal: 20, paddingVertical: 12,
    backgroundColor: 'rgba(201,171,114,0.05)',
    borderTopWidth: 1, borderTopColor: 'rgba(201,171,114,0.18)',
    gap: 6,
  },
  progressBandLabel: {
    fontFamily: 'JetBrainsMono-Medium', fontSize: 9, color: Colors.gold, letterSpacing: 1.6,
  },
  progressBandBank: {
    fontFamily: 'DMSans-Bold', fontSize: 14, color: Colors.text.primary,
  },
  progressBandTrack: { height: 3, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 2 },
  progressBandFill: { height: 3, backgroundColor: Colors.gold, borderRadius: 2 },

  ctaWrap: { paddingHorizontal: 20, paddingTop: 8 },
  cta: { position: 'relative' },
  ctaPressed: { transform: [{ translateY: 3 }] },
  ctaDisabled: {},
  ctaShadow: {
    position: 'absolute', top: 5, left: 4, right: -4, bottom: -5,
    backgroundColor: Colors.gold, borderRadius: 999, opacity: 0.35,
  },
  ctaInner: { backgroundColor: Colors.gold, borderRadius: 999, paddingVertical: 19, alignItems: 'center' },
  ctaInnerDim: { backgroundColor: 'rgba(201,171,114,0.18)' },
  ctaText: { fontFamily: 'JetBrainsMono-Medium', fontSize: 12, letterSpacing: 2, color: '#06080E', fontWeight: '700' },
  ctaTextDim: { color: 'rgba(201,171,114,0.55)' },
});
