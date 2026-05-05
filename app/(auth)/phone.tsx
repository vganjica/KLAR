import { useState } from 'react';
import {
  View, Text, TextInput, StyleSheet, Pressable,
  KeyboardAvoidingView, Platform, ScrollView,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { useOnboardingStore } from '@/stores/onboardingStore';
import { sendOtp } from '@/lib/api';
import { userMessage } from '@/lib/api-client';

function formatPhone(digits: string) {
  const d = digits.slice(0, 10);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

function StepBar({ current, total }: { current: number; total: number }) {
  return (
    <View style={bar.row}>
      {Array.from({ length: total }).map((_, i) => (
        <View
          key={i}
          style={[bar.seg, i < current ? bar.filled : bar.empty]}
        />
      ))}
      <Text style={bar.label}>STEP {String(current).padStart(2, '0')}/{String(total).padStart(2, '0')}</Text>
    </View>
  );
}

const bar = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  seg: { height: 3, flex: 1, borderRadius: 2 },
  filled: { backgroundColor: Colors.gold },
  empty: { backgroundColor: 'rgba(201,171,114,0.22)' },
  label: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 10,
    color: Colors.text.tertiary,
    letterSpacing: 1.5,
    marginLeft: 8,
  },
});

export default function PhoneScreen() {
  const insets = useSafeAreaInsets();
  const { setPhone } = useOnboardingStore();
  const [rawDigits, setRawDigits] = useState('');
  const [focused, setFocused] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const isValid = rawDigits.length === 10;

  const handleChange = (text: string) => {
    const digits = text.replace(/\D/g, '').slice(0, 10);
    setRawDigits(digits);
    setError('');
  };

  const handleContinue = async () => {
    if (!isValid || loading) return;
    setLoading(true);
    setError('');
    const fullPhone = `+1${rawDigits}`;
    try {
      await sendOtp(fullPhone);
      setPhone(fullPhone);
      router.push('/(auth)/otp');
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={[styles.container, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}>
        {/* Nav */}
        <View style={styles.nav}>
          <Pressable onPress={() => router.back()} hitSlop={12}>
            <Text style={styles.back}>←</Text>
          </Pressable>
          <Text style={styles.brand}>KLAR</Text>
          <Pressable hitSlop={12}>
            <View style={styles.helpBtn}><Text style={styles.helpText}>?</Text></View>
          </Pressable>
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {/* Step bar */}
          <StepBar current={1} total={4} />

          {/* Ghost number */}
          <View style={styles.ghostWrap} pointerEvents="none">
            <Text style={styles.ghostNum}>01</Text>
          </View>

          {/* Headline */}
          <Text style={styles.headline}>What's your{'\n'}Canadian{'\n'}mobile?</Text>
          <Text style={styles.sub}>
            We'll send a high-priority verification code to secure your ledger access.
          </Text>

          {/* Phone input pill */}
          <View style={[styles.inputPill, focused && styles.inputPillFocused, !!error && styles.inputPillError]}>
            <View style={styles.flagSection}>
              <View style={styles.flagBadge}>
                <Text style={styles.flag}>🇨🇦</Text>
              </View>
              <Text style={styles.countryCode}>CA</Text>
              <Text style={styles.callingCode}>+1</Text>
            </View>
            <View style={styles.pillDivider} />
            <TextInput
              style={styles.phoneInput}
              placeholder="(555) 000-0000"
              placeholderTextColor="rgba(241,245,255,0.25)"
              value={formatPhone(rawDigits)}
              onChangeText={handleChange}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              keyboardType="phone-pad"
              autoFocus
              returnKeyType="done"
              onSubmitEditing={handleContinue}
            />
          </View>

          {!!error && <Text style={styles.errorText}>{error}</Text>}

          {/* Consent */}
          <View style={styles.consentRow}>
            <Text style={styles.consentIcon}>🔒</Text>
            <Text style={styles.consentText}>
              By proceeding, you consent to receive an automated SMS. Standard message and data rates may apply to your carrier plan.
            </Text>
          </View>
        </ScrollView>

        {/* CTA */}
        <View style={styles.ctaWrap}>
          <Pressable
            style={({ pressed }) => [styles.cta, pressed && isValid && styles.ctaPressed, !isValid && styles.ctaDim]}
            onPress={handleContinue}
            disabled={!isValid || loading}
          >
            {isValid && <View style={styles.ctaShadow} />}
            <View style={[styles.ctaInner, !isValid && styles.ctaInnerDim]}>
              <Text style={[styles.ctaText, !isValid && styles.ctaTextDim]}>
                {loading ? 'Sending...' : 'Send verification code'} {isValid ? '→' : ''}
              </Text>
            </View>
          </Pressable>
          <Text style={styles.footer}>SECURE TERMINAL PROTOCOL V.4.2</Text>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#08090D', paddingHorizontal: 24 },

  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 },
  back: { fontSize: 20, color: Colors.gold },
  brand: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 22, color: Colors.gold, letterSpacing: 1 },
  helpBtn: {
    width: 28, height: 28, borderRadius: 14,
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.4)',
    alignItems: 'center', justifyContent: 'center',
  },
  helpText: { fontFamily: 'JetBrainsMono-Regular', fontSize: 12, color: Colors.gold },

  content: { gap: 24, paddingBottom: 16 },

  ghostWrap: { position: 'relative', height: 0, overflow: 'visible' },
  ghostNum: {
    position: 'absolute',
    top: -20,
    right: -10,
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 120,
    color: 'rgba(201,171,114,0.05)',
    lineHeight: 120,
  },

  headline: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 42,
    color: Colors.gold,
    lineHeight: 50,
  },
  sub: {
    fontFamily: 'DMSans-Regular',
    fontSize: 16,
    color: 'rgba(241,245,255,0.60)',
    lineHeight: 24,
  },

  inputPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 50,
    overflow: 'hidden',
  },
  inputPillFocused: {
    shadowColor: Colors.gold,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  inputPillError: { shadowColor: Colors.red, shadowOpacity: 0.4 },
  flagSection: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 14, paddingRight: 12, paddingVertical: 18 },
  flagBadge: {
    width: 26, height: 26, borderRadius: 13,
    backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center',
    overflow: 'hidden',
  },
  flag: { fontSize: 14, lineHeight: 16 },
  countryCode: { fontFamily: 'JetBrainsMono-Medium', fontSize: 12, color: 'rgba(241,245,255,0.85)', letterSpacing: 0.5 },
  callingCode: { fontFamily: 'DMSans-Bold', fontSize: 15, color: Colors.gold, letterSpacing: 0.3 },
  pillDivider: { width: 1, height: 28, backgroundColor: 'rgba(255,255,255,0.12)' },
  phoneInput: {
    flex: 1,
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 17,
    color: 'rgba(241,245,255,0.85)',
    paddingHorizontal: 16,
    paddingVertical: 18,
    letterSpacing: 1,
  },

  errorText: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 11,
    color: Colors.red,
    letterSpacing: 0.5,
  },

  consentRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  consentIcon: { fontSize: 14, marginTop: 1 },
  consentText: {
    flex: 1,
    fontFamily: 'DMSans-Regular',
    fontSize: 13,
    color: 'rgba(241,245,255,0.45)',
    lineHeight: 19,
  },

  ctaWrap: { gap: 14 },
  cta: { position: 'relative' },
  ctaPressed: { transform: [{ translateY: 3 }] },
  ctaDim: {},
  ctaShadow: {
    position: 'absolute',
    top: 5, left: 4, right: -4, bottom: -5,
    backgroundColor: Colors.gold,
    borderRadius: 50,
    opacity: 0.35,
  },
  ctaInner: {
    backgroundColor: Colors.gold,
    borderRadius: 50,
    paddingVertical: 19,
    alignItems: 'center',
  },
  ctaInnerDim: { backgroundColor: 'rgba(201,171,114,0.22)' },
  ctaText: {
    fontFamily: 'DMSans-Bold',
    fontSize: 16,
    color: '#08090D',
  },
  ctaTextDim: { color: 'rgba(201,171,114,0.5)' },
  footer: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    color: 'rgba(241,245,255,0.22)',
    textAlign: 'center',
    letterSpacing: 1.5,
  },
});
