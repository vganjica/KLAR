import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { useAuthStore } from '@/stores/authStore';
import { useOnboardingStore } from '@/stores/onboardingStore';
import { useProfile } from '@/data/useProfile';
import { useHomeDashboard } from '@/data/useHomeDashboard';

// Card / referral surface — backend-derived where possible. The fields that
// don't yet have a source (last4, expiry, vc_earned-this-month) come from
// dashboard-level computations or are TODO Sprint 4.

import { BrandedIcon, IconName, IconTheme } from '@/components/ui/BrandedIcon';

const MENU_ITEMS: { label: string; iconName: IconName; iconTheme: IconTheme; badge?: string; route: string }[] = [
  { label: 'Notifications',     iconName: 'bell',     iconTheme: 'amber',    route: '/settings' },
  { label: 'Security & Privacy', iconName: 'shield',  iconTheme: 'green',    route: '/settings' },
  { label: 'Connected Banks',    iconName: 'bank',    iconTheme: 'blue',     badge: '3 ACTIVE', route: '/settings' },
  { label: 'Loyalty Programs',   iconName: 'star',    iconTheme: 'gold',     route: '/coins' },
];

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { signOut, profile: authProfile } = useAuthStore();
  const onboardingName = useOnboardingStore((s) => s.fullName);
  const { data: serverProfile } = useProfile();
  const { data: dashboard } = useHomeDashboard();

  const displayName = onboardingName?.trim() || authProfile?.full_name || serverProfile?.full_name || 'Member';
  const phone = serverProfile?.phone ?? '';
  const referralCode = serverProfile?.referral_code ?? null;

  // KLAR-issued card metadata. Null until card-issuer integration ships;
  // any UI that depends on `last4`/`expiry` must hide when these are null.
  // Typed as a union so the conditional access doesn't narrow to `never`.
  const issuedCard = null as { last4: string; expiry: string } | null;

  const profile = {
    name: displayName,
    email: phone ? `${phone.slice(-4)} · ${(serverProfile?.city ?? '').toUpperCase()}` : '',
    last4: issuedCard?.last4 ?? null,
    expiry: issuedCard?.expiry ?? null,
    hasIssuedCard: !!issuedCard,
    velocoins: dashboard?.velocoins_balance ?? 0,
    vc_earned: 0, // TODO: compute from velocoins_ledger this month
    referral: referralCode ? `velo.club/ref/${referralCode}` : null,
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.sysBar}>
        <View style={styles.sysLeft}>
          <Text style={styles.termIcon}>⊞</Text>
          <Text style={styles.brand}>KLAR</Text>
        </View>
        <Text style={styles.memberStatus}>MEMBER STATUS: ELITE</Text>
        <View style={styles.avatarCircle}><Text style={{ fontSize: 16 }}>👤</Text></View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {/* KLAR Card — only when actually issued */}
        {profile.hasIssuedCard && profile.last4 && profile.expiry && (
          <View style={styles.veloCard}>
            <View style={styles.cardTopRow}>
              <Text style={styles.cardBrand}>KLAR</Text>
              <Text style={styles.cardTier}>WORLD ELITE</Text>
            </View>
            <View style={styles.cardMiddleRow}>
              <View style={styles.cardContactless}><Text style={{ fontSize: 18 }}>📶</Text></View>
              <View style={styles.cardMemberInfo}>
                <Text style={styles.cardMemberLabel}>CARD MEMBER</Text>
                <Text style={styles.cardMemberName}>{profile.name}</Text>
              </View>
              <View style={styles.cardLogoWrap}><Text style={styles.cardLogo}>⚡</Text></View>
            </View>
            <View style={styles.cardBottomRow}>
              <Text style={styles.cardNum}>• • • •  {profile.last4}</Text>
              <Text style={styles.cardExp}>EXP {profile.expiry}</Text>
            </View>
          </View>
        )}

        {/* Profile row */}
        <View style={styles.profileRow}>
          <View style={styles.profileAvatar}><Text style={{ fontSize: 22 }}>👤</Text></View>
          <View style={styles.profileInfo}>
            <Text style={styles.profileName}>{profile.name}</Text>
            <Text style={styles.profileEmail}>{profile.email}</Text>
          </View>
          <Pressable style={styles.editBtn}><Text style={styles.editText}>EDIT</Text></Pressable>
        </View>

        {/* KLAR Coins */}
        <View style={styles.vcSection}>
          <View style={styles.vcHeader}>
            <Text style={styles.vcLabel}>VELOCOINS BALANCE</Text>
            <Pressable onPress={() => router.push('/store')}><Text style={styles.vcHistory}>STORE →</Text></Pressable>
          </View>
          <View style={styles.vcCard}>
            <View style={styles.vcLeft}>
              <Text style={styles.vcAmount}>{profile.velocoins} <Text style={styles.vcUnit}>VC</Text></Text>
              {profile.vc_earned > 0 && (
                <Text style={styles.vcEarned}>+{profile.vc_earned} earned this month</Text>
              )}
            </View>
            <View style={styles.vcRight}>
              <Text style={styles.vcReward}>Amazon Prime</Text>
              <Text style={styles.vcReward}>Lounge Entry</Text>
            </View>
          </View>
        </View>

        {/* Referral */}
        <View style={styles.referralCard}>
          <View style={styles.referralHeader}>
            <Text style={styles.referralIcon}>🎁</Text>
            <Text style={styles.referralTitle}>Earn KLAR Coins</Text>
          </View>
          <Text style={styles.referralDesc}>
            Refer a contemporary to join the KLAR ecosystem and receive 500 VC upon their first transaction.
          </Text>
          {profile.referral && (
            <View style={styles.referralRow}>
              <Text style={styles.referralLink} numberOfLines={1}>{profile.referral}</Text>
              <Pressable style={styles.copyBtn}><Text style={styles.copyText}>COPY</Text></Pressable>
            </View>
          )}
        </View>

        {/* Menu */}
        <Text style={styles.prefLabel}>ACCOUNT PREFERENCES</Text>
        <View style={styles.menuList}>
          {MENU_ITEMS.map((item, i) => (
            <Pressable
              key={item.label}
              style={[styles.menuItem, i < MENU_ITEMS.length - 1 && styles.menuItemBorder]}
              onPress={() => router.push(item.route as any)}
            >
              <BrandedIcon name={item.iconName} theme={item.iconTheme} size={36} style={{ marginRight: 12 }} />
              <Text style={styles.menuLabel}>{item.label}</Text>
              {item.badge && (
                <View style={styles.menuBadge}><Text style={styles.menuBadgeText}>{item.badge}</Text></View>
              )}
              <Text style={styles.menuChevron}>›</Text>
            </Pressable>
          ))}
          <Pressable style={styles.menuItem} onPress={() => signOut?.()}>
            <BrandedIcon name="user" theme="red" size={36} style={{ marginRight: 12 }} />
            <Text style={[styles.menuLabel, { color: Colors.red }]}>Logout</Text>
          </Pressable>
        </View>

        <Text style={styles.versionText}>KLAR OS V.2.4.19 — BUILD 802</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg.primary },
  scroll: { paddingHorizontal: 16, gap: 14, paddingBottom: 100 },

  sysBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, gap: 8 },
  sysLeft: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  termIcon: { fontSize: 14, color: Colors.gold },
  brand: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 18, color: Colors.gold, letterSpacing: 1 },
  memberStatus: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.gold, letterSpacing: 1, marginRight: 8 },
  avatarCircle: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },

  veloCard: {
    backgroundColor: 'rgba(201,171,114,0.12)',
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.3)',
    borderRadius: 16, padding: 20, gap: 16,
  },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardBrand: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 24, color: Colors.gold, letterSpacing: 2 },
  cardTier: { fontFamily: 'JetBrainsMono-Regular', fontSize: 10, color: Colors.text.tertiary, letterSpacing: 2 },
  cardMiddleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardContactless: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center', justifyContent: 'center' },
  cardMemberInfo: { flex: 1, gap: 2 },
  cardMemberLabel: { fontFamily: 'JetBrainsMono-Regular', fontSize: 8, color: Colors.text.tertiary, letterSpacing: 1 },
  cardMemberName: { fontFamily: 'DMSans-Bold', fontSize: 16, color: 'rgba(241,245,255,0.9)' },
  cardLogoWrap: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center', justifyContent: 'center' },
  cardLogo: { fontSize: 22 },
  cardBottomRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardNum: { fontFamily: 'JetBrainsMono-Regular', fontSize: 16, color: 'rgba(241,245,255,0.6)', letterSpacing: 4 },
  cardExp: { fontFamily: 'JetBrainsMono-Regular', fontSize: 11, color: Colors.text.tertiary, letterSpacing: 1 },

  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 14, padding: 14 },
  profileAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  profileInfo: { flex: 1, gap: 3 },
  profileName: { fontFamily: 'DMSans-Bold', fontSize: 16, color: 'rgba(241,245,255,0.9)' },
  profileEmail: { fontFamily: 'DMSans-Regular', fontSize: 12, color: Colors.text.tertiary },
  editBtn: { backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 6, paddingHorizontal: 12, paddingVertical: 5, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  editText: { fontFamily: 'JetBrainsMono-Regular', fontSize: 10, color: Colors.text.secondary, letterSpacing: 1 },

  vcSection: { gap: 8 },
  vcHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  vcLabel: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, letterSpacing: 2 },
  vcHistory: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.gold, letterSpacing: 1 },
  vcCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 14, padding: 18 },
  vcLeft: { gap: 4 },
  vcAmount: { fontFamily: 'JetBrainsMono-Regular', fontSize: 36, color: Colors.gold, letterSpacing: -1 },
  vcUnit: { fontSize: 18, color: 'rgba(201,171,114,0.6)' },
  vcEarned: { fontFamily: 'JetBrainsMono-Regular', fontSize: 10, color: Colors.text.tertiary },
  vcRight: { alignItems: 'flex-end', gap: 4 },
  vcReward: { fontFamily: 'DMSans-Regular', fontSize: 13, color: Colors.text.secondary },

  referralCard: {
    backgroundColor: 'rgba(201,171,114,0.08)',
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.2)',
    borderRadius: 14, padding: 16, gap: 12,
  },
  referralHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  referralIcon: { fontSize: 18 },
  referralTitle: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 20, color: Colors.gold },
  referralDesc: { fontFamily: 'DMSans-Regular', fontSize: 14, color: 'rgba(241,245,255,0.6)', lineHeight: 20 },
  referralRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10 },
  referralLink: { flex: 1, fontFamily: 'JetBrainsMono-Regular', fontSize: 11, color: 'rgba(241,245,255,0.5)' },
  copyBtn: { backgroundColor: Colors.gold, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 },
  copyText: { fontFamily: 'JetBrainsMono-Regular', fontSize: 10, color: '#08090D', fontWeight: '700', letterSpacing: 1 },

  prefLabel: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, letterSpacing: 2 },
  menuList: { backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 14, overflow: 'hidden' },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  menuItemBorder: { borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  menuIcon: { fontSize: 18, width: 24 },
  menuLabel: { flex: 1, fontFamily: 'DMSans-Regular', fontSize: 15, color: 'rgba(241,245,255,0.85)' },
  menuBadge: { backgroundColor: 'rgba(201,171,114,0.15)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, borderWidth: 1, borderColor: 'rgba(201,171,114,0.3)' },
  menuBadgeText: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.gold, letterSpacing: 0.5 },
  menuChevron: { fontSize: 18, color: Colors.text.tertiary },

  versionText: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: 'rgba(241,245,255,0.15)', textAlign: 'center', letterSpacing: 1 },
});
