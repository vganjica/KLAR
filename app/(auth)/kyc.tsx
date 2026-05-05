import { useState, useMemo } from 'react';
import { BrandedIcon } from '@/components/ui/BrandedIcon';
import {
  View, Text, StyleSheet, Pressable, ScrollView, TextInput,
  KeyboardAvoidingView, Platform, ActivityIndicator,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { Fonts } from '@/constants/typography';
import { useOnboardingStore } from '@/stores/onboardingStore';
import { haptics } from '@/lib/haptics';
import { submitKyc } from '@/lib/api';
import { userMessage } from '@/lib/api-client';

const PROVINCES = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'] as const;
type Province = typeof PROVINCES[number];

const POSTAL_RE = /^[A-CEGHJ-NPRSTVXY]\d[A-CEGHJ-NPRSTV-Z]\s?\d[A-CEGHJ-NPRSTV-Z]\d$/i;

// Canadian street address: must start with a civic number ("221B Baker St").
// Allows: digit + optional alpha suffix (e.g. "221A", "221B"), then ≥2 chars.
const STREET_RE = /^\s*\d{1,6}[A-Z]?\s+\S{2,}/i;
// Unit / Apt formats: "12", "Apt 304", "Unit 12B", "Suite 200", "#7"
const UNIT_RE = /^([#]?[A-Z0-9-]{1,8}|(?:Apt|Unit|Suite|Ste\.?)\s*[A-Z0-9-]{1,8})$/i;

function formatDob(text: string) {
  const d = text.replace(/\D/g, '').slice(0, 8);
  if (d.length <= 4) return d;
  if (d.length <= 6) return `${d.slice(0, 4)}-${d.slice(4)}`;
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
}

function formatPostal(text: string) {
  const v = text.toUpperCase().replace(/\s/g, '').slice(0, 6);
  return v.length > 3 ? `${v.slice(0, 3)} ${v.slice(3)}` : v;
}

function ageFrom(dob: string): number | null {
  const m = dob.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00`);
  if (isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const md = now.getMonth() - d.getMonth();
  if (md < 0 || (md === 0 && now.getDate() < d.getDate())) age--;
  return age;
}

export default function KycScreen() {
  const insets = useSafeAreaInsets();
  const onboardingFullName = useOnboardingStore((s) => s.fullName);

  // Pre-fill priority: Flinks Identity (post-bank-connect) > onboarding name
  const flinksFirst = useOnboardingStore((s) => s.flinksFirstName);
  const flinksLast = useOnboardingStore((s) => s.flinksLastName);
  const [firstName, setFirstName] = useState(() => {
    if (flinksFirst) return flinksFirst;
    const parts = (onboardingFullName ?? '').trim().split(/\s+/);
    return parts[0] ?? '';
  });
  const [lastName, setLastName] = useState(() => {
    if (flinksLast) return flinksLast;
    const parts = (onboardingFullName ?? '').trim().split(/\s+/);
    return parts.slice(1).join(' ');
  });
  // Greeting reads from the live state field (updates as user edits)
  const greetingFirstName = firstName.trim() || 'there';
  const [dob, setDob] = useState('');
  const [unit, setUnit] = useState('');
  const [street, setStreet] = useState('');
  const [city, setCity] = useState('');
  const [postal, setPostal] = useState('');
  const [province, setProvince] = useState<Province | null>(null);
  const [certified, setCertified] = useState(false);

  const age = useMemo(() => ageFrom(dob), [dob]);
  const dobValid = age !== null && age >= 18 && age <= 120;
  const postalValid = POSTAL_RE.test(postal);
  const firstValid = firstName.trim().length >= 1;
  const lastValid = lastName.trim().length >= 1;
  const nameValid = firstValid && lastValid;
  // Street: civic number required; unit (if filled) must look like a unit token.
  const streetValid = STREET_RE.test(street.trim());
  const unitValid = unit.trim().length === 0 || UNIT_RE.test(unit.trim());
  const addressValid =
    streetValid && unitValid && city.trim().length >= 2 && postalValid && !!province;

  const isReady = nameValid && dobValid && addressValid && certified;

  // Step completion: 0–4
  const stepsDone =
    (nameValid ? 1 : 0) +
    (dobValid ? 1 : 0) +
    (addressValid ? 1 : 0) +
    (certified ? 1 : 0);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const handleSubmit = async () => {
    if (!isReady || submitting) return;
    setSubmitError(null);
    setSubmitting(true);
    haptics.medium();
    try {
      await submitKyc({
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        dob,
        unit: unit.trim() || undefined,
        street: street.trim(),
        city: city.trim(),
        postal,
        province: province!,
      });
      haptics.success();
      router.push('/(auth)/bank-detection');
    } catch (e) {
      haptics.error();
      setSubmitError(userMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.container, { paddingTop: insets.top + 8 }]}>
        {/* Nav */}
        <View style={styles.nav}>
          <Pressable onPress={() => router.back()} hitSlop={12}>
            <Text style={styles.back}>←</Text>
          </Pressable>
          <View style={styles.navCenter}>
            <Text style={styles.navTitle}>Verify identity</Text>
            <Text style={styles.navStep}>FINTRAC · ONE-TIME</Text>
          </View>
          <View style={styles.lockBadge}>
            <Text style={styles.lockEmoji}>🔒</Text>
          </View>
        </View>

        {/* Progress */}
        <View style={styles.progressRow}>
          {[0, 1, 2, 3].map((i) => (
            <View
              key={i}
              style={[styles.progressSeg, i < stepsDone ? styles.progressSegDone : styles.progressSegEmpty]}
            />
          ))}
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 120 }]}
          keyboardShouldPersistTaps="handled"
        >
          {/* Hero */}
          <View style={styles.hero}>
            <Text style={styles.kicker}>VERIFY · ONE-TIME</Text>
            <Text style={styles.headline}>
              Quick check to{'\n'}unlock payments,{' '}
              <Text style={styles.headlineGold}>{greetingFirstName}.</Text>
            </Text>
            <Text style={styles.sub}>
              Canadian law (FINTRAC) requires us to confirm your identity before you can move money. Takes 60 seconds.
            </Text>
          </View>

          {/* Trust pills */}
          <View style={styles.trustRow}>
            <View style={styles.trustPill}>
              <BrandedIcon name="shield" theme="green" size={22} />
              <Text style={styles.trustText}>Encrypted</Text>
            </View>
            <View style={styles.trustPill}>
              <BrandedIcon name="bank" theme="blue" size={22} />
              <Text style={styles.trustText}>Canadian servers</Text>
            </View>
            <View style={styles.trustPill}>
              <BrandedIcon name="lock" theme="gold" size={22} />
              <Text style={styles.trustText}>FINTRAC-compliant</Text>
            </View>
          </View>

          {/* 1. Legal name */}
          <Section
            number="01"
            title="Legal name"
            hint="Exactly as it appears on your government ID"
            done={nameValid}
          >
            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <FloatingInput
                  label="FIRST NAME"
                  value={firstName}
                  onChangeText={setFirstName}
                  placeholder="Jordan"
                  autoCapitalize="words"
                  autoComplete="name-given"
                  textContentType="givenName"
                />
              </View>
              <View style={{ flex: 1 }}>
                <FloatingInput
                  label="LAST NAME"
                  value={lastName}
                  onChangeText={setLastName}
                  placeholder="Smith"
                  autoCapitalize="words"
                  autoComplete="name-family"
                  textContentType="familyName"
                />
              </View>
            </View>
          </Section>

          {/* 2. DOB */}
          <Section
            number="02"
            title="Date of birth"
            hint={age !== null ? (dobValid ? `Age ${age} ✓` : 'You must be 18+') : 'You must be 18 or older'}
            done={dobValid}
            warn={age !== null && !dobValid}
          >
            <FloatingInput
              label="YYYY-MM-DD"
              value={dob}
              onChangeText={(t) => setDob(formatDob(t))}
              placeholder="1995-04-12"
              keyboardType="number-pad"
            />
          </Section>

          {/* 3. Address */}
          <Section
            number="03"
            title="Canadian address"
            hint={
              streetValid || street.length === 0
                ? 'Where you currently live'
                : 'Include the street number (e.g. "221 Baker St")'
            }
            done={addressValid}
            warn={street.length > 4 && !streetValid}
          >
            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <FloatingInput
                  label="UNIT / APT  (OPTIONAL)"
                  value={unit}
                  onChangeText={setUnit}
                  placeholder="Apt 304"
                  autoCapitalize="characters"
                  invalid={unit.length > 0 && !unitValid}
                />
              </View>
              <View style={{ flex: 2 }}>
                <FloatingInput
                  label="STREET ADDRESS"
                  value={street}
                  onChangeText={setStreet}
                  placeholder="221 Baker Street"
                  autoCapitalize="words"
                  autoComplete="street-address"
                  textContentType="streetAddressLine1"
                  invalid={street.length > 4 && !streetValid}
                />
              </View>
            </View>
            <View style={styles.row2}>
              <View style={{ flex: 1.4 }}>
                <FloatingInput
                  label="CITY"
                  value={city}
                  onChangeText={setCity}
                  placeholder="Toronto"
                  autoCapitalize="words"
                  textContentType="addressCity"
                />
              </View>
              <View style={{ flex: 1 }}>
                <FloatingInput
                  label="POSTAL"
                  value={postal}
                  onChangeText={(t) => setPostal(formatPostal(t))}
                  placeholder="M5V 3A8"
                  autoCapitalize="characters"
                  invalid={postal.length === 7 && !postalValid}
                />
              </View>
            </View>

            <Text style={styles.fieldLabel}>PROVINCE / TERRITORY</Text>
            <View style={styles.provinceGrid}>
              {PROVINCES.map((p) => {
                const sel = province === p;
                return (
                  <Pressable
                    key={p}
                    onPress={() => { haptics.selection(); setProvince(p); }}
                    style={[styles.provinceChip, sel && styles.provinceChipActive]}
                  >
                    <Text style={[styles.provinceText, sel && styles.provinceTextActive]}>{p}</Text>
                  </Pressable>
                );
              })}
            </View>
          </Section>

          {/* FINTRAC disclosure */}
          <View style={styles.disclosureCard}>
            <View style={styles.disclosureHeader}>
              <Text style={styles.disclosureBadge}>FINTRAC</Text>
              <Text style={styles.disclosureTitle}>Why we ask</Text>
            </View>
            <Text style={styles.disclosureBody}>
              KLAR is required by federal law to collect, verify, and monitor customer information under the
              Proceeds of Crime (Money Laundering) and Terrorist Financing Act. Your data is stored only in
              Canada and is never sold.
            </Text>
          </View>

          {/* Certification */}
          <Pressable
            style={[styles.certCard, certified && styles.certCardActive]}
            onPress={() => { haptics.selection(); setCertified(!certified); }}
          >
            <View style={[styles.certBox, certified && styles.certBoxActive]}>
              {certified && <Text style={styles.certCheck}>✓</Text>}
            </View>
            <Text style={styles.certText}>
              I certify that I am a Canadian resident, at least 18 years of age, and the information above is
              accurate and belongs to me.
            </Text>
          </Pressable>
        </ScrollView>

        {/* Sticky CTA */}
        <View style={[styles.ctaWrap, { paddingBottom: insets.bottom + 16 }]}>
          {!!submitError && <Text style={styles.errText}>{submitError}</Text>}
          <Pressable
            onPress={handleSubmit}
            disabled={!isReady || submitting}
            style={({ pressed }) => [
              styles.cta,
              pressed && isReady && !submitting && { transform: [{ translateY: 3 }] },
            ]}
          >
            {isReady && <View style={styles.ctaShadow} />}
            <View style={[styles.ctaInner, !isReady && styles.ctaInnerDim]}>
              {submitting
                ? <ActivityIndicator size="small" color={Colors.bg.primary} />
                : <Text style={[styles.ctaText, !isReady && styles.ctaTextDim]}>
                    {isReady ? 'Verify identity →' : `${stepsDone}/4 complete`}
                  </Text>}
            </View>
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

// ── Sub-components ───────────────────────────────────────────────────────────

function Section({
  number, title, hint, done, warn, children,
}: {
  number: string; title: string; hint: string;
  done?: boolean; warn?: boolean; children: React.ReactNode;
}) {
  return (
    <View style={[styles.section, done && styles.sectionDone]}>
      <View style={styles.sectionHeader}>
        <View style={[styles.sectionNum, done && styles.sectionNumDone]}>
          {done ? <Text style={styles.sectionNumCheck}>✓</Text> : <Text style={styles.sectionNumText}>{number}</Text>}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.sectionTitle}>{title}</Text>
          <Text style={[styles.sectionHint, warn && { color: Colors.amber }]}>{hint}</Text>
        </View>
      </View>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function FloatingInput({
  label, value, onChangeText, placeholder, invalid, ...rest
}: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  invalid?: boolean;
} & Omit<React.ComponentProps<typeof TextInput>, 'value' | 'onChangeText' | 'placeholder'>) {
  const [focused, setFocused] = useState(false);
  const active = focused || value.length > 0;
  return (
    <View style={[styles.floatWrap, focused && styles.floatWrapFocused, invalid && styles.floatWrapInvalid]}>
      <Text style={[styles.floatLabel, active && styles.floatLabelActive]}>{label}</Text>
      <TextInput
        {...rest}
        style={styles.floatInput}
        value={value}
        onChangeText={onChangeText}
        placeholder={focused ? placeholder : ''}
        placeholderTextColor="rgba(241,245,255,0.18)"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        contextMenuHidden
        selectTextOnFocus={false}
        autoCorrect={false}
        spellCheck={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg.primary },

  nav: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 20, paddingBottom: 12,
  },
  back: { fontSize: 22, color: Colors.gold, width: 32 },
  navCenter: { flex: 1, alignItems: 'center' },
  navTitle: { fontFamily: Fonts.serifItalic, fontSize: 18, color: Colors.gold },
  navStep: { fontFamily: Fonts.monoMedium, fontSize: 9, color: Colors.text.tertiary, letterSpacing: 1.5, marginTop: 2 },
  lockBadge: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: Colors.goldGlow,
    borderWidth: 1, borderColor: Colors.goldBorder,
    alignItems: 'center', justifyContent: 'center',
  },
  lockEmoji: { fontSize: 14 },

  progressRow: {
    flexDirection: 'row', gap: 4,
    paddingHorizontal: 20, marginBottom: 16,
  },
  progressSeg: { flex: 1, height: 3, borderRadius: 2 },
  progressSegDone: { backgroundColor: Colors.gold },
  progressSegEmpty: { backgroundColor: 'rgba(201,171,114,0.15)' },

  scroll: { paddingHorizontal: 20, gap: 18 },

  hero: { gap: 8 },
  kicker: { fontFamily: Fonts.monoMedium, fontSize: 10, color: Colors.text.secondary, letterSpacing: 2 },
  headline: { fontFamily: Fonts.sansBold, fontSize: 30, color: Colors.text.primary, lineHeight: 38 },
  headlineGold: { fontFamily: Fonts.serifItalic, color: Colors.gold },
  sub: { fontFamily: Fonts.sansRegular, fontSize: 14, color: Colors.text.secondary, lineHeight: 21 },

  trustRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  trustPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: Colors.bg.surface1,
    borderWidth: 1, borderColor: Colors.border.subtle,
    borderRadius: 50, paddingHorizontal: 10, paddingVertical: 6,
  },
  trustEmoji: { fontSize: 12 },
  trustText: { fontFamily: Fonts.sansMedium, fontSize: 11, color: Colors.text.primary },

  // Section card
  section: {
    backgroundColor: Colors.bg.surface1,
    borderWidth: 1, borderColor: Colors.border.subtle,
    borderRadius: 18,
    padding: 16,
    gap: 14,
  },
  sectionDone: { borderColor: 'rgba(34,197,94,0.3)' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sectionNum: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1, borderColor: Colors.border.medium,
    alignItems: 'center', justifyContent: 'center',
  },
  sectionNumDone: { backgroundColor: Colors.green, borderColor: Colors.green },
  sectionNumText: { fontFamily: Fonts.monoMedium, fontSize: 11, color: Colors.text.secondary },
  sectionNumCheck: { fontFamily: Fonts.sansBold, fontSize: 14, color: Colors.bg.primary },
  sectionTitle: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.text.primary },
  sectionHint: { fontFamily: Fonts.sansRegular, fontSize: 12, color: Colors.text.secondary, marginTop: 1 },
  sectionBody: { gap: 12 },
  row2: { flexDirection: 'row', gap: 10 },

  fieldLabel: { fontFamily: Fonts.monoMedium, fontSize: 9, color: Colors.text.secondary, letterSpacing: 1.5, marginTop: 4 },

  // Floating-label input
  floatWrap: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1, borderColor: Colors.border.subtle,
    borderRadius: 12,
    paddingHorizontal: 14, paddingTop: 14, paddingBottom: 10,
    minHeight: 56,
  },
  floatWrapFocused: { borderColor: Colors.gold, backgroundColor: 'rgba(201,171,114,0.04)' },
  floatWrapInvalid: { borderColor: Colors.red },
  floatLabel: {
    fontFamily: Fonts.monoMedium, fontSize: 10, color: Colors.text.tertiary,
    letterSpacing: 1.5, marginBottom: 4,
  },
  floatLabelActive: { color: Colors.gold },
  floatInput: {
    fontFamily: Fonts.sansMedium, fontSize: 16,
    color: Colors.text.primary,
    padding: 0, margin: 0,
  },

  // Province chips
  provinceGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  provinceChip: {
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1, borderColor: Colors.border.subtle,
    minWidth: 48, alignItems: 'center',
  },
  provinceChipActive: { backgroundColor: Colors.gold, borderColor: Colors.gold },
  provinceText: { fontFamily: Fonts.monoMedium, fontSize: 12, color: Colors.text.primary, letterSpacing: 1 },
  provinceTextActive: { color: Colors.bg.primary },

  // Disclosure
  disclosureCard: {
    backgroundColor: 'rgba(201,171,114,0.05)',
    borderLeftWidth: 3, borderLeftColor: Colors.gold,
    borderRadius: 10, padding: 14, gap: 8,
  },
  disclosureHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  disclosureBadge: {
    fontFamily: Fonts.monoMedium, fontSize: 9, color: Colors.gold, letterSpacing: 1.5,
    backgroundColor: 'rgba(201,171,114,0.12)',
    paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999,
  },
  disclosureTitle: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.text.primary },
  disclosureBody: { fontFamily: Fonts.sansRegular, fontSize: 12, color: Colors.text.secondary, lineHeight: 18 },

  // Cert
  certCard: {
    flexDirection: 'row', gap: 12, alignItems: 'flex-start',
    backgroundColor: Colors.bg.surface1,
    borderWidth: 1, borderColor: Colors.border.subtle,
    borderRadius: 14, padding: 14,
  },
  certCardActive: { borderColor: Colors.gold, backgroundColor: 'rgba(201,171,114,0.04)' },
  certBox: {
    width: 22, height: 22, borderRadius: 8,
    borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center', justifyContent: 'center',
    marginTop: 1,
  },
  certBoxActive: { backgroundColor: Colors.gold, borderColor: Colors.gold },
  certCheck: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.bg.primary },
  certText: { flex: 1, fontFamily: Fonts.sansRegular, fontSize: 13, color: Colors.text.secondary, lineHeight: 19 },

  // Sticky CTA
  ctaWrap: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    paddingHorizontal: 20, paddingTop: 12,
    backgroundColor: Colors.bg.primary,
    borderTopWidth: 1, borderTopColor: Colors.border.subtle,
  },
  cta: { position: 'relative' },
  ctaShadow: {
    position: 'absolute', top: 5, left: 4, right: -4, bottom: -5,
    backgroundColor: Colors.gold, borderRadius: 50, opacity: 0.35,
  },
  ctaInner: { backgroundColor: Colors.gold, borderRadius: 50, paddingVertical: 18, alignItems: 'center' },
  ctaInnerDim: { backgroundColor: 'rgba(201,171,114,0.18)' },
  ctaText: { fontFamily: Fonts.sansBold, fontSize: 15, color: Colors.bg.primary },
  ctaTextDim: { color: 'rgba(201,171,114,0.5)' },
  errText: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.red, textAlign: 'center', paddingBottom: 8 },
});
