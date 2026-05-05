// SourceBankCard — the bank-balance hero on the pay tab.
//
// Shows institution + last4 + current balance + refresh action so the user
// always knows what they're paying *from* (and that KLAR knows what they have).
// Closes PRODUCT_AUDIT.md tier 1.1 (no NSF surprise) and tier 4.2 (bank
// balance never displayed).

import { View, Text, Pressable, ActivityIndicator, StyleSheet } from 'react-native';
import { Colors } from '@/constants/colors';
import { haptics } from '@/lib/haptics';

interface Props {
  institution: string;
  accountLast4?: string | null;
  balanceCents: number | null;          // null = balance not yet read from rail
  lastFetchedAt?: string | null;        // ISO timestamp; surfaces "stale" pill
  refreshing?: boolean;
  onRefresh?: () => void;
}

const STALE_THRESHOLD_MS = 30 * 60 * 1000;  // 30 min — UI hint only, not blocking

function formatCurrency(cents: number | null): string {
  if (cents === null) return '—';
  return `$${(cents / 100).toLocaleString('en-CA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatRelative(iso: string | null | undefined): { text: string; stale: boolean } {
  if (!iso) return { text: '', stale: false };
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 60_000) return { text: 'just now', stale: false };
  if (ms < 60 * 60_000) return { text: `${Math.floor(ms / 60_000)}m ago`, stale: ms > STALE_THRESHOLD_MS };
  if (ms < 24 * 60 * 60_000) return { text: `${Math.floor(ms / (60 * 60_000))}h ago`, stale: true };
  return { text: `${Math.floor(ms / (24 * 60 * 60_000))}d ago`, stale: true };
}

export function SourceBankCard({
  institution,
  accountLast4,
  balanceCents,
  lastFetchedAt,
  refreshing,
  onRefresh,
}: Props) {
  const fetched = formatRelative(lastFetchedAt);

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <View style={styles.left}>
          <Text style={styles.label}>SOURCE</Text>
          <Text style={styles.institution} numberOfLines={1}>
            {institution || 'Bank account'}
            {accountLast4 ? <Text style={styles.last4}>  ····{accountLast4}</Text> : null}
          </Text>
        </View>

        <Pressable
          onPress={() => {
            haptics.selection();
            onRefresh?.();
          }}
          disabled={refreshing}
          hitSlop={8}
          style={({ pressed }) => [
            styles.refreshBtn,
            pressed && !refreshing && { opacity: 0.6 },
          ]}
          accessibilityLabel="Refresh bank balance"
          accessibilityRole="button"
        >
          {refreshing ? (
            <ActivityIndicator size="small" color={Colors.gold} />
          ) : (
            <Text style={styles.refreshIcon}>↻</Text>
          )}
        </Pressable>
      </View>

      <Text style={styles.balance}>{formatCurrency(balanceCents)}</Text>

      <View style={styles.foot}>
        <Text style={styles.footLabel}>AVAILABLE TO PAY</Text>
        {fetched.text ? (
          <View style={styles.fetchedRow}>
            {fetched.stale ? <View style={styles.staleDot} /> : <View style={styles.freshDot} />}
            <Text style={[styles.fetchedText, fetched.stale && styles.fetchedStale]}>
              {fetched.stale ? 'STALE' : 'FRESH'} · {fetched.text}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: 'rgba(201,171,114,0.22)',
    borderRadius: 18,
    padding: 18,
    backgroundColor: 'rgba(201,171,114,0.04)',
    gap: 10,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  left: { flex: 1, gap: 4 },
  label: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    letterSpacing: 1.6,
    color: 'rgba(241,245,255,0.45)',
  },
  institution: {
    fontFamily: 'DMSans-SemiBold',
    fontSize: 15,
    color: 'rgba(241,245,255,0.92)',
    letterSpacing: 0.2,
  },
  last4: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 12,
    color: 'rgba(241,245,255,0.55)',
    letterSpacing: 1,
  },
  refreshBtn: {
    width: 36, height: 36,
    borderRadius: 18,
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.30)',
    alignItems: 'center', justifyContent: 'center',
  },
  refreshIcon: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 18,
    color: Colors.gold,
  },
  balance: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 42,
    color: Colors.gold,
    lineHeight: 48,
    marginTop: 2,
  },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  footLabel: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    letterSpacing: 1.4,
    color: 'rgba(241,245,255,0.45)',
  },
  fetchedRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  freshDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#22C55E' },
  staleDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#F59E0B' },
  fetchedText: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    letterSpacing: 0.8,
    color: 'rgba(34,197,94,0.85)',
  },
  fetchedStale: { color: 'rgba(245,158,11,0.85)' },
});
