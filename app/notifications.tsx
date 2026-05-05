import { useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { Fonts } from '@/constants/typography';
import { haptics } from '@/lib/haptics';

// All-activity feed: notifications + audited user actions in one timeline.
// Backed by `notifications` + `velocoins_ledger` + `audit_log` once wired;
// shows mocks for now per data-layer pattern.

type ItemKind = 'payment_due' | 'payment_sent' | 'expiry' | 'score' | 'reward' | 'system';

interface FeedItem {
  id: string;
  kind: ItemKind;
  title: string;
  body: string;
  ts: string;          // ISO
  unread?: boolean;
  amount?: string;     // e.g. "+45 VC", "$680"
}

import { BrandedIcon, IconName, IconTheme } from '@/components/ui/BrandedIcon';

const ICON_FOR: Record<ItemKind, { name: IconName; theme: IconTheme }> = {
  payment_due:  { name: 'bell',     theme: 'red'    },
  payment_sent: { name: 'check',    theme: 'green'  },
  expiry:       { name: 'bolt',     theme: 'amber'  },
  score:        { name: 'trending', theme: 'green'  },
  reward:       { name: 'star',     theme: 'gold'   },
  system:       { name: 'spark',    theme: 'blue'   },
};

const NOW = Date.now();
const MOCK_FEED: FeedItem[] = [
  { id: '1', kind: 'payment_due', title: 'TD Visa due in 2 days', body: 'Action needed today to protect your score.', ts: new Date(NOW - 2 * 3600_000).toISOString(), unread: true, amount: '$1,240' },
  { id: '2', kind: 'reward', title: 'You earned KLAR Coins', body: 'Smart Split used for May payment.', ts: new Date(NOW - 4 * 3600_000).toISOString(), unread: true, amount: '+45 VC' },
  { id: '3', kind: 'expiry', title: 'Aeroplan points expiring', body: '14,200 pts at risk in 18 days.', ts: new Date(NOW - 8 * 3600_000).toISOString(), amount: '$213' },
  { id: '4', kind: 'payment_sent', title: 'Payment sent to BMO', body: 'World Elite ••1102 — payment confirmed.', ts: new Date(NOW - 1 * 86400_000).toISOString(), amount: '$170' },
  { id: '5', kind: 'score', title: 'Credit score went up', body: 'Equifax score rose 12 points to 742.', ts: new Date(NOW - 2 * 86400_000).toISOString(), amount: '+12' },
  { id: '6', kind: 'reward', title: 'You earned KLAR Coins', body: 'Bank connection bonus.', ts: new Date(NOW - 4 * 86400_000).toISOString(), amount: '+200 VC' },
  { id: '7', kind: 'system', title: 'KYC verification complete', body: 'You can now make payments.', ts: new Date(NOW - 7 * 86400_000).toISOString() },
];

const FILTERS: { id: 'all' | 'alerts' | 'activity'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'alerts', label: 'Alerts' },
  { id: 'activity', label: 'Activity' },
];

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const hours = Math.floor(diff / 3600_000);
  if (hours < 1) return 'Just now';
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 4) return `${weeks}w ago`;
  return new Date(iso).toLocaleDateString('en-CA', { month: 'short', day: '2-digit' });
}

function groupByDay(items: FeedItem[]) {
  const groups: { label: string; items: FeedItem[] }[] = [];
  for (const it of items) {
    const d = new Date(it.ts);
    const today = new Date();
    const isToday = d.toDateString() === today.toDateString();
    const yesterday = new Date(); yesterday.setDate(today.getDate() - 1);
    const isYesterday = d.toDateString() === yesterday.toDateString();
    const label = isToday ? 'Today' : isYesterday ? 'Yesterday'
      : d.toLocaleDateString('en-CA', { month: 'long', day: 'numeric' });
    let g = groups.find((g) => g.label === label);
    if (!g) { g = { label, items: [] }; groups.push(g); }
    g.items.push(it);
  }
  return groups;
}

export default function NotificationsScreen() {
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<'all' | 'alerts' | 'activity'>('all');
  const [readIds, setReadIds] = useState<Set<string>>(new Set());

  const filtered = useMemo(() => {
    if (filter === 'all') return MOCK_FEED;
    if (filter === 'alerts') return MOCK_FEED.filter((i) =>
      i.kind === 'payment_due' || i.kind === 'expiry' || i.kind === 'system');
    return MOCK_FEED.filter((i) =>
      i.kind === 'payment_sent' || i.kind === 'reward' || i.kind === 'score');
  }, [filter]);

  const groups = useMemo(() => groupByDay(filtered), [filtered]);
  const unreadCount = MOCK_FEED.filter((i) => i.unread && !readIds.has(i.id)).length;

  const markRead = (id: string) => {
    haptics.selection();
    setReadIds((prev) => new Set(prev).add(id));
  };
  const markAllRead = () => {
    haptics.medium();
    setReadIds(new Set(MOCK_FEED.map((i) => i.id)));
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={styles.back}>←</Text>
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={styles.title}>Activity</Text>
          {unreadCount > 0 && (
            <Text style={styles.subtitle}>{unreadCount} unread</Text>
          )}
        </View>
        {unreadCount > 0 ? (
          <Pressable onPress={markAllRead} hitSlop={10}>
            <Text style={styles.markAll}>Mark read</Text>
          </Pressable>
        ) : (
          <View style={{ width: 70 }} />
        )}
      </View>

      {/* Filter */}
      <View style={styles.filterRow}>
        {FILTERS.map((f) => (
          <Pressable
            key={f.id}
            onPress={() => { haptics.selection(); setFilter(f.id); }}
            style={[styles.filterChip, filter === f.id && styles.filterChipActive]}
          >
            <Text style={[styles.filterText, filter === f.id && styles.filterTextActive]}>{f.label}</Text>
          </Pressable>
        ))}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
      >
        {groups.length === 0 && (
          <View style={styles.empty}>
            <Text style={styles.emptyIcon}>✓</Text>
            <Text style={styles.emptyTitle}>All caught up</Text>
            <Text style={styles.emptySub}>No new activity in this filter.</Text>
          </View>
        )}

        {groups.map((g) => (
          <View key={g.label} style={{ gap: 8 }}>
            <Text style={styles.dayLabel}>{g.label.toUpperCase()}</Text>
            {g.items.map((item) => {
              const icon = ICON_FOR[item.kind];
              const isUnread = item.unread && !readIds.has(item.id);
              return (
                <Pressable
                  key={item.id}
                  onPress={() => markRead(item.id)}
                  style={({ pressed }) => [
                    styles.row, isUnread && styles.rowUnread, pressed && styles.rowPressed,
                  ]}
                >
                  <BrandedIcon name={icon.name} theme={icon.theme} size={40} style={{ marginRight: 12 }} />
                  <View style={styles.body}>
                    <View style={styles.titleRow}>
                      <Text style={styles.itemTitle} numberOfLines={1}>{item.title}</Text>
                      {isUnread && <View style={styles.unreadDot} />}
                    </View>
                    <Text style={styles.itemBody} numberOfLines={2}>{item.body}</Text>
                    <Text style={styles.timeText}>{relativeTime(item.ts)}</Text>
                  </View>
                  {item.amount && (
                    <Text style={[
                      styles.amount,
                      item.amount.startsWith('+') && { color: Colors.green },
                      item.amount.startsWith('-') && { color: Colors.red },
                    ]}>
                      {item.amount}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg.primary },

  header: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 20, paddingVertical: 14,
  },
  back: { fontSize: 22, color: Colors.gold, width: 32 },
  headerCenter: { flex: 1, alignItems: 'center' },
  title: { fontFamily: Fonts.serifItalic, fontSize: 22, color: Colors.gold },
  subtitle: { fontFamily: Fonts.monoMedium, fontSize: 9, color: Colors.text.secondary, letterSpacing: 1.2, marginTop: 1 },
  markAll: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.blue },

  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 20, marginBottom: 12 },
  filterChip: {
    paddingHorizontal: 16, paddingVertical: 8, borderRadius: 50,
    backgroundColor: Colors.bg.surface1,
    borderWidth: 1, borderColor: Colors.border.subtle,
  },
  filterChipActive: { backgroundColor: Colors.gold, borderColor: Colors.gold },
  filterText: { fontFamily: Fonts.sansMedium, fontSize: 13, color: Colors.text.primary },
  filterTextActive: { color: Colors.bg.primary, fontFamily: Fonts.sansBold },

  scroll: { paddingHorizontal: 20, gap: 16 },

  dayLabel: {
    fontFamily: Fonts.monoMedium, fontSize: 10, color: Colors.text.secondary,
    letterSpacing: 1.8, paddingTop: 6,
  },

  row: {
    flexDirection: 'row', gap: 12, alignItems: 'flex-start',
    backgroundColor: Colors.bg.surface1,
    borderWidth: 1, borderColor: Colors.border.subtle,
    borderRadius: 14, padding: 14,
  },
  rowUnread: { backgroundColor: 'rgba(201,171,114,0.05)', borderColor: 'rgba(201,171,114,0.18)' },
  rowPressed: { transform: [{ scale: 0.99 }], backgroundColor: Colors.bg.surface2 },

  iconWrap: {
    width: 36, height: 36, borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  iconText: { fontFamily: Fonts.sansBold, fontSize: 15 },

  body: { flex: 1, gap: 3 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemTitle: { flex: 1, fontFamily: Fonts.sansBold, fontSize: 14, color: Colors.text.primary },
  unreadDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Colors.gold },
  itemBody: { fontFamily: Fonts.sansRegular, fontSize: 12, color: Colors.text.secondary, lineHeight: 17 },
  timeText: { fontFamily: Fonts.monoRegular, fontSize: 10, color: Colors.text.tertiary, marginTop: 2 },

  amount: { fontFamily: Fonts.monoMedium, fontSize: 13, color: Colors.text.primary, alignSelf: 'flex-start', marginTop: 1 },

  empty: { alignItems: 'center', gap: 8, paddingVertical: 64 },
  emptyIcon: { fontFamily: Fonts.sansBold, fontSize: 36, color: Colors.green },
  emptyTitle: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.text.primary },
  emptySub: { fontFamily: Fonts.sansRegular, fontSize: 13, color: Colors.text.secondary },
});
