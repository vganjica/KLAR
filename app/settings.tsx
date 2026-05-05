import { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, Pressable, ScrollView, Alert, Share, ActivityIndicator,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { Fonts } from '@/constants/typography';
import { useAuthStore } from '@/stores/authStore';
import { useHomeDashboard } from '@/data/useHomeDashboard';
import { exportAccountData, requestAccountDeletion } from '@/lib/api';
import { registerForPush, clearPushToken } from '@/lib/push';
import { userMessage } from '@/lib/api-client';
import { haptics } from '@/lib/haptics';
import { BankLogo } from '@/components/ui/BankLogo';
import { getBankConfig } from '@/constants/banks';

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { signOut, profile, user } = useAuthStore();
  const userId = user?.id ?? null;
  const { data: dashboard } = useHomeDashboard();

  const [pushOn, setPushOn] = useState(!!profile?.expo_push_token);
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => { setPushOn(!!profile?.expo_push_token); }, [profile?.expo_push_token]);

  const cards = dashboard?.credit_cards ?? [];
  const banks = dashboard?.bank_accounts ?? [];
  const loyalty = dashboard?.loyalty_accounts ?? [];

  const onSignOut = () => {
    Alert.alert('Sign out?', 'You can sign back in anytime with your phone number.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out', style: 'destructive',
        onPress: async () => {
          haptics.medium();
          if (userId) await clearPushToken(userId).catch(() => {});
          await signOut();
          router.replace('/(auth)/splash');
        },
      },
    ]);
  };

  const onTogglePush = async (next: boolean) => {
    if (!userId) return;
    haptics.selection();
    if (next) {
      const token = await registerForPush(userId);
      if (!token) {
        Alert.alert('Permission needed', 'Enable notifications in your device settings to receive payment alerts.');
        return;
      }
      setPushOn(true);
    } else {
      await clearPushToken(userId);
      setPushOn(false);
    }
  };

  const onExport = async () => {
    if (exporting) return;
    setExporting(true);
    haptics.medium();
    try {
      const data = await exportAccountData();
      const blob = JSON.stringify(data, null, 2);
      await Share.share({
        message: blob.length > 50_000 ? blob.slice(0, 50_000) + '\n\n[truncated — full export will be emailed]' : blob,
        title: 'KLAR data export',
      });
    } catch (e) {
      Alert.alert('Export failed', userMessage(e));
    } finally {
      setExporting(false);
    }
  };

  const onDelete = () => {
    Alert.alert(
      'Delete account?',
      'Your account will be scheduled for permanent deletion in 30 days. You can sign back in within that window to cancel.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete', style: 'destructive',
          onPress: async () => {
            if (deleting) return;
            setDeleting(true);
            haptics.error();
            try {
              const res = await requestAccountDeletion();
              Alert.alert(
                'Deletion scheduled',
                `Your data will be permanently removed on ${new Date(res.hard_delete_at).toLocaleDateString('en-CA', { month: 'long', day: 'numeric', year: 'numeric' })}.`,
                [{ text: 'OK', onPress: async () => { await signOut(); router.replace('/(auth)/splash'); } }],
              );
            } catch (e) {
              Alert.alert('Could not schedule deletion', userMessage(e));
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.nav}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={styles.back}>←</Text>
        </Pressable>
        <Text style={styles.navTitle}>Settings</Text>
        <View style={{ width: 28 }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}>
        <Section title="ACCOUNT">
          <Row label="Phone" value={profile?.phone ?? '—'} />
          <Row label="Name" value={profile?.full_name ?? '—'} />
          <Row label="Province" value={profile?.province ?? '—'} />
          <Row label="KYC" value={profile?.kyc_complete ? 'Verified ✓' : 'Pending'} valueColor={profile?.kyc_complete ? Colors.green : Colors.amber} />
        </Section>

        <Section title={`CONNECTED ACCOUNTS · ${cards.length + banks.length}`}>
          {cards.length === 0 && banks.length === 0 && (
            <Pressable onPress={() => router.push('/(auth)/bank-detection')} style={styles.emptyBtn}>
              <Text style={styles.emptyBtnText}>+ Connect a bank</Text>
            </Pressable>
          )}
          {cards.map((c) => {
            const cfg = getBankConfig(c.bank_brand);
            return (
              <View key={c.id} style={styles.acctRow}>
                <BankLogo bankId={cfg?.id} color={cfg?.color} label={cfg?.shortName ?? c.bank_brand} size={36} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.acctName}>{c.card_name}</Text>
                  <Text style={styles.acctSub}>•••• {c.last4}  ·  CARD</Text>
                </View>
              </View>
            );
          })}
          {banks.map((b) => {
            const cfg = getBankConfig(b.bank_brand);
            return (
              <View key={b.id} style={styles.acctRow}>
                <BankLogo bankId={cfg?.id} color={cfg?.color} label={cfg?.shortName ?? b.bank_brand} size={36} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.acctName}>{b.account_name}</Text>
                  <Text style={styles.acctSub}>•••• {b.last4}  ·  {b.account_type.toUpperCase()}</Text>
                </View>
              </View>
            );
          })}
        </Section>

        {loyalty.length > 0 && (
          <Section title="LOYALTY PROGRAMS">
            {loyalty.map((l) => (
              <View key={l.id} style={styles.acctRow}>
                <View style={styles.loyaltyDot} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.acctName}>{l.program.replace(/_/g, ' ').toUpperCase()}</Text>
                  <Text style={styles.acctSub}>{l.points_balance.toLocaleString()} pts  ·  ${Number(l.cad_value).toFixed(0)}</Text>
                </View>
              </View>
            ))}
          </Section>
        )}

        <Section title="NOTIFICATIONS">
          <ToggleRow
            label="Push notifications"
            sub="Payment due alerts, point expiries, score changes"
            value={pushOn}
            onChange={onTogglePush}
          />
        </Section>

        <Section title="PRIVACY & DATA">
          <ActionRow
            label="Download my data"
            sub="Export everything KLAR has on file (PIPEDA right of access)"
            onPress={onExport}
            loading={exporting}
            chevron
          />
          <ActionRow
            label="Privacy policy"
            sub="What we collect and why"
            onPress={() => router.push('/legal/privacy')}
            chevron
          />
          <ActionRow
            label="Terms of service"
            sub="Your agreement with KLAR"
            onPress={() => router.push('/legal/terms')}
            chevron
          />
        </Section>

        <Section title="DANGER ZONE">
          <ActionRow label="Sign out" onPress={onSignOut} />
          <ActionRow
            label="Delete account"
            sub="30-day grace period. Permanently removes all data after."
            onPress={onDelete}
            loading={deleting}
            destructive
          />
        </Section>

        <Text style={styles.footer}>KLAR · v1.0.0  ·  ca-central-1</Text>
      </ScrollView>
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.sectionLabel}>{title}</Text>
      <View style={styles.sectionCard}>{children}</View>
    </View>
  );
}
function Row({ label, value, valueColor }: { label: string; value: string; valueColor?: string }) {
  return (
    <View style={styles.kvRow}>
      <Text style={styles.kvLabel}>{label}</Text>
      <Text style={[styles.kvValue, !!valueColor && { color: valueColor }]} numberOfLines={1}>{value}</Text>
    </View>
  );
}
function ToggleRow({ label, sub, value, onChange }: { label: string; sub?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Pressable style={styles.actionRow} onPress={() => onChange(!value)}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.actionLabel}>{label}</Text>
        {!!sub && <Text style={styles.actionSub}>{sub}</Text>}
      </View>
      <View style={[styles.toggle, value && styles.toggleOn]}>
        <View style={[styles.toggleKnob, value && styles.toggleKnobOn]} />
      </View>
    </Pressable>
  );
}
function ActionRow({
  label, sub, onPress, loading, destructive, chevron,
}: { label: string; sub?: string; onPress: () => void; loading?: boolean; destructive?: boolean; chevron?: boolean }) {
  return (
    <Pressable style={styles.actionRow} onPress={onPress} disabled={loading}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.actionLabel, destructive && { color: Colors.red }]}>{label}</Text>
        {!!sub && <Text style={styles.actionSub}>{sub}</Text>}
      </View>
      {loading ? <ActivityIndicator color={Colors.gold} /> : (chevron && <Text style={styles.chevron}>›</Text>)}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg.primary },
  nav: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 18, paddingVertical: 14,
  },
  back: { fontSize: 24, color: Colors.gold, width: 28 },
  navTitle: { fontFamily: Fonts.serifItalic, fontSize: 22, color: Colors.gold },

  scroll: { paddingHorizontal: 20, gap: 22 },

  sectionLabel: { fontFamily: Fonts.monoMedium, fontSize: 10, color: Colors.text.secondary, letterSpacing: 2, paddingLeft: 4 },
  sectionCard: {
    backgroundColor: Colors.bg.surface1,
    borderRadius: 14,
    borderWidth: 1, borderColor: Colors.border.subtle,
    overflow: 'hidden',
  },

  kvRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border.subtle,
  },
  kvLabel: { fontFamily: Fonts.sansRegular, fontSize: 13, color: Colors.text.secondary },
  kvValue: { fontFamily: Fonts.sansBold, fontSize: 14, color: Colors.text.primary, maxWidth: '60%' },

  acctRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 14, paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border.subtle,
  },
  acctName: { fontFamily: Fonts.sansBold, fontSize: 14, color: Colors.text.primary },
  acctSub: { fontFamily: Fonts.monoRegular, fontSize: 11, color: Colors.text.secondary, letterSpacing: 0.5, marginTop: 2 },
  loyaltyDot: { width: 36, height: 36, borderRadius: 10, backgroundColor: 'rgba(201,171,114,0.18)', borderWidth: 1, borderColor: 'rgba(201,171,114,0.4)' },
  emptyBtn: { paddingVertical: 16, alignItems: 'center' },
  emptyBtnText: { fontFamily: Fonts.sansBold, fontSize: 14, color: Colors.gold },

  actionRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border.subtle,
  },
  actionLabel: { fontFamily: Fonts.sansBold, fontSize: 14, color: Colors.text.primary },
  actionSub: { fontFamily: Fonts.sansRegular, fontSize: 12, color: Colors.text.secondary, lineHeight: 17 },
  chevron: { fontSize: 22, color: Colors.text.tertiary },

  toggle: {
    width: 44, height: 26, borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.10)',
    padding: 2, justifyContent: 'center',
  },
  toggleOn: { backgroundColor: Colors.gold },
  toggleKnob: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF' },
  toggleKnobOn: { transform: [{ translateX: 18 }] },

  footer: {
    fontFamily: Fonts.monoRegular, fontSize: 10, color: Colors.text.tertiary,
    textAlign: 'center', letterSpacing: 1, paddingVertical: 8,
  },
});
