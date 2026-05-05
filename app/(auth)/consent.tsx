import { useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { haptics } from '@/lib/haptics';
import { callFn, ApiError, userMessage } from '@/lib/api-client';
import { track } from '@/lib/analytics';
import { USE_MOCK } from '@/constants/dev';

/**
 * Consent screen — closes PRODUCT_AUDIT.md tier 3.1 (PIPEDA consent missing
 * in onboarding) and tier 3.2 (CASL marketing opt-in conflated with privacy).
 *
 * Three explicit, separate consents:
 *   1. PIPEDA — required. Gates the rest of the app.
 *   2. Payment authorization — required before any payment can move.
 *   3. CASL marketing opt-in — optional, off by default. Required to send
 *      promotional emails / push under Canadian Anti-Spam Legislation.
 *
 * Each consent is recorded with its own timestamp on `profiles` so support
 * + legal can audit who agreed to what and when.
 *
 * Placement in the auth flow: between phone-OTP (or KYC) and the home tab.
 * Not gating phone collection so SMS verification still works for existing
 * users; gating payment-init server-side instead.
 *
 * The body copy below is plain-language placeholder. Replace with the
 * counsel-finalised text before public launch (PROD_READINESS.md P0).
 */
export default function ConsentScreen() {
  const insets = useSafeAreaInsets();
  const [pipeda, setPipeda] = useState(false);
  const [paymentAuth, setPaymentAuth] = useState(false);
  const [casl, setCasl] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canContinue = pipeda && paymentAuth && !busy;

  const handleContinue = async () => {
    if (!canContinue) return;
    setBusy(true);
    setError(null);
    haptics.medium();

    try {
      // Mock-mode bypass: skip the edge function (which may not be deployed in dev)
      // and simulate a 200ms latency. Real consent recording runs server-side in prod.
      if (USE_MOCK) {
        await new Promise((r) => setTimeout(r, 200));
      } else {
        await callFn('auth-consent', {
          pipeda_accepted: true,
          payment_authorization_accepted: true,
          marketing_consent: casl,
        }, { mutating: true });
      }

      track('consent.accepted', { pipeda: true, payment_auth: true, casl });

      // Continue into the app — the auth flow's next step is decided by the
      // root layout based on profile completeness.
      router.replace('/(tabs)');
    } catch (e) {
      haptics.error();
      if (e instanceof ApiError) {
        setError(userMessage(e));
      } else {
        setError('Could not save your consent. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
      <View style={styles.header}>
        <Text style={styles.brand}>KLAR</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>Before we go further</Text>
        <Text style={styles.subtitle}>
          KLAR is a Canadian fintech. We need your explicit agreement on three things below — they
          stay separate so you control each one independently.
        </Text>

        <ConsentBlock
          required
          checked={pipeda}
          onToggle={() => { setPipeda((v) => !v); haptics.selection(); }}
          label="Privacy & data handling (PIPEDA)"
          body={`I agree that KLAR may collect and process my personal information (name, contact, banking) to operate this service, in accordance with PIPEDA and Quebec's Law 25. My data stays in Canada (ca-central-1, Toronto). I can request export or deletion at any time from Settings.`}
        />

        <ConsentBlock
          required
          checked={paymentAuth}
          onToggle={() => { setPaymentAuth((v) => !v); haptics.selection(); }}
          label="Payment authorization"
          body={`I authorise KLAR to debit my connected bank account and credit my credit card issuer(s) on the basis of each payment I tap-confirm in the app. KLAR will never move money without that explicit per-payment confirmation.`}
        />

        <ConsentBlock
          required={false}
          checked={casl}
          onToggle={() => { setCasl((v) => !v); haptics.selection(); }}
          label="Marketing emails (CASL)"
          body={`Optional — sign me up for product updates, tips, and promotional offers. I can unsubscribe at any time. Transactional emails (payment confirmations, security alerts) are sent regardless of this choice.`}
        />

        {!!error && <Text style={styles.error}>{error}</Text>}
      </ScrollView>

      <View style={styles.ctaWrap}>
        <Pressable
          onPress={handleContinue}
          disabled={!canContinue}
          style={({ pressed }) => [
            styles.cta,
            pressed && canContinue && styles.ctaPressed,
            !canContinue && styles.ctaDim,
          ]}
        >
          {canContinue && <View style={styles.ctaShadow} />}
          <View style={[styles.ctaInner, !canContinue && styles.ctaInnerDim]}>
            {busy ? (
              <ActivityIndicator size="small" color={Colors.bg.primary} />
            ) : (
              <Text style={styles.ctaText}>I AGREE — CONTINUE →</Text>
            )}
          </View>
        </Pressable>
        <Text style={styles.foot}>
          By continuing, you're recording your agreement timestamps with us. We never assume consent
          you didn't tap.
        </Text>
      </View>
    </View>
  );
}

function ConsentBlock({
  required,
  checked,
  onToggle,
  label,
  body,
}: {
  required: boolean;
  checked: boolean;
  onToggle: () => void;
  label: string;
  body: string;
}) {
  return (
    <Pressable onPress={onToggle} style={[styles.block, checked && styles.blockChecked]}>
      <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
        {checked && <Text style={styles.check}>✓</Text>}
      </View>
      <View style={{ flex: 1, gap: 6 }}>
        <View style={styles.blockHeader}>
          <Text style={styles.blockLabel}>{label}</Text>
          {required ? (
            <Text style={styles.requiredPill}>REQUIRED</Text>
          ) : (
            <Text style={styles.optionalPill}>OPTIONAL</Text>
          )}
        </View>
        <Text style={styles.blockBody}>{body}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#08090D' },
  header: { paddingHorizontal: 24, paddingBottom: 16 },
  brand: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 22, color: Colors.gold, letterSpacing: 1 },

  scroll: { paddingHorizontal: 24, paddingBottom: 24, gap: 14 },

  title: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 36,
    color: Colors.gold,
    lineHeight: 44,
    marginBottom: 4,
  },
  subtitle: {
    fontFamily: 'DMSans-Regular',
    fontSize: 14,
    color: 'rgba(241,245,255,0.65)',
    lineHeight: 20,
    marginBottom: 12,
  },

  block: {
    flexDirection: 'row',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  blockChecked: {
    borderColor: 'rgba(34,197,94,0.45)',
    backgroundColor: 'rgba(34,197,94,0.05)',
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: 'rgba(241,245,255,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkboxChecked: { borderColor: Colors.green, backgroundColor: 'rgba(34,197,94,0.18)' },
  check: { fontSize: 13, color: Colors.green, fontWeight: '700' },

  blockHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  blockLabel: { fontFamily: 'DMSans-SemiBold', fontSize: 15, color: 'rgba(241,245,255,0.92)' },
  requiredPill: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 8,
    color: '#F59E0B',
    backgroundColor: 'rgba(245,158,11,0.12)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    letterSpacing: 1.2,
  },
  optionalPill: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 8,
    color: 'rgba(241,245,255,0.55)',
    backgroundColor: 'rgba(255,255,255,0.06)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    letterSpacing: 1.2,
  },
  blockBody: {
    fontFamily: 'DMSans-Regular',
    fontSize: 12,
    color: 'rgba(241,245,255,0.65)',
    lineHeight: 17,
  },

  error: {
    fontFamily: 'DMSans-SemiBold',
    fontSize: 13,
    color: Colors.red,
    textAlign: 'center',
    marginTop: 8,
  },

  ctaWrap: { paddingHorizontal: 24, gap: 8 },
  cta: { position: 'relative' },
  ctaPressed: { transform: [{ translateY: 3 }] },
  ctaDim: {},
  ctaShadow: {
    position: 'absolute', top: 4, left: 4, right: -4, bottom: -4,
    backgroundColor: Colors.gold, borderRadius: 999, opacity: 0.35,
  },
  ctaInner: { backgroundColor: Colors.gold, borderRadius: 999, paddingVertical: 18, alignItems: 'center' },
  ctaInnerDim: { backgroundColor: 'rgba(201,171,114,0.20)' },
  ctaText: {
    fontFamily: 'JetBrainsMono-Regular', fontSize: 13, letterSpacing: 1.6,
    color: '#08090D', fontWeight: '700',
  },
  foot: {
    fontFamily: 'DMSans-Regular', fontSize: 10,
    color: 'rgba(241,245,255,0.45)', textAlign: 'center', lineHeight: 14,
  },
});
