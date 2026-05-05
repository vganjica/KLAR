import { useState, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, Pressable, Animated as RNAnimated } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { useOnboardingStore } from '@/stores/onboardingStore';
import { useAuthStore } from '@/stores/authStore';
import { verifyOtp, sendOtp } from '@/lib/api';
import { ApiError, userMessage } from '@/lib/api-client';

const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

const CODE_LENGTH = 6;

function StepBar({ current, total }: { current: number; total: number }) {
  return (
    <View style={bar.row}>
      {Array.from({ length: total }).map((_, i) => (
        <View key={i} style={[bar.seg, i < current ? bar.filled : bar.empty]} />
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

const NUMPAD = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['⊙', '0', '⌫'],
];

export default function OtpScreen() {
  const insets = useSafeAreaInsets();
  const { phone } = useOnboardingStore();
  const { setSession } = useAuthStore();
  const [code, setCode] = useState<string[]>(Array(CODE_LENGTH).fill(''));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [seconds, setSeconds] = useState(60);    // resend window aligned with rate-limit (1/min/phone)
  const [resending, setResending] = useState(false);
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  const [lockoutTick, setLockoutTick] = useState(0);

  const shakeAnim = useRef(new RNAnimated.Value(0)).current;

  useEffect(() => {
    const t = setInterval(() => {
      setSeconds((s) => Math.max(0, s - 1));
      // tick the lockout countdown
      setLockoutTick((n) => n + 1);
    }, 1000);
    return () => clearInterval(t);
  }, []);

  // Auto-clear lockout when it expires
  useEffect(() => {
    if (lockedUntil && Date.now() >= lockedUntil) {
      setLockedUntil(null);
      setError('');
    }
  }, [lockoutTick, lockedUntil]);

  const isLocked = lockedUntil !== null && Date.now() < lockedUntil;
  const lockoutSeconds = isLocked ? Math.ceil(((lockedUntil ?? 0) - Date.now()) / 1000) : 0;
  const lockoutMmSs =
    `${String(Math.floor(lockoutSeconds / 60)).padStart(2, '0')}:${String(lockoutSeconds % 60).padStart(2, '0')}`;

  const shake = () => {
    RNAnimated.sequence([
      RNAnimated.timing(shakeAnim, { toValue: -10, duration: 60, useNativeDriver: true }),
      RNAnimated.timing(shakeAnim, { toValue: 10, duration: 60, useNativeDriver: true }),
      RNAnimated.timing(shakeAnim, { toValue: -8, duration: 60, useNativeDriver: true }),
      RNAnimated.timing(shakeAnim, { toValue: 8, duration: 60, useNativeDriver: true }),
      RNAnimated.timing(shakeAnim, { toValue: 0, duration: 60, useNativeDriver: true }),
    ]).start();
  };

  const filled = code.filter(Boolean).length;
  const isComplete = filled === CODE_LENGTH;

  const handlePress = (key: string) => {
    if (loading || isLocked) return;
    if (key === '⌫') {
      const lastFilled = code.map((c, i) => c ? i : -1).filter(i => i >= 0).pop();
      if (lastFilled !== undefined) {
        const newCode = [...code];
        newCode[lastFilled] = '';
        setCode(newCode);
        setError('');
      }
      return;
    }
    if (key === '⊙') return;
    if (filled >= CODE_LENGTH) return;

    const nextEmpty = code.findIndex((c) => !c);
    if (nextEmpty === -1) return;
    const newCode = [...code];
    newCode[nextEmpty] = key;
    setCode(newCode);
    setError('');

    if (nextEmpty === CODE_LENGTH - 1) {
      submitCode(newCode.join(''));
    }
  };

  const submitCode = async (fullCode: string) => {
    if (isLocked) return;
    setLoading(true);
    setError('');
    try {
      const { session } = await verifyOtp(phone, fullCode);
      if (session) {
        setSession(session);
        router.push('/(auth)/name');
      }
    } catch (e) {
      // Lockout: server returned 423 — block input for 15 minutes locally.
      // Still also save the timestamp on AsyncStorage if you want persistence
      // across app restarts; in-memory is sufficient for the immediate UX.
      if (e instanceof ApiError && (e.code === 'locked_out' || e.status === 423)) {
        setLockedUntil(Date.now() + LOCKOUT_DURATION_MS);
      }
      setError(userMessage(e));
      setCode(Array(CODE_LENGTH).fill(''));
      shake();
    } finally {
      setLoading(false);
    }
  };

  const maskedPhone = phone ? `+1 ••• ••• ${phone.slice(-4)}` : '...';
  const timer = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

  return (
    <View style={[styles.container, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
      {/* Nav */}
      <View style={styles.nav}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={styles.back}>←</Text>
        </Pressable>
        <Text style={styles.brand}>KLAR</Text>
        <View style={styles.helpBtn}><Text style={styles.helpText}>?</Text></View>
      </View>

      {/* Step bar */}
      <View style={styles.padH}>
        <StepBar current={2} total={4} />
      </View>

      {/* Ghost */}
      <View style={styles.ghostWrap} pointerEvents="none">
        <Text style={styles.ghostNum}>02</Text>
      </View>

      {/* Headline */}
      <View style={styles.padH}>
        <Text style={styles.headline}>Enter the 6-digit{'\n'}code.</Text>
        <Text style={styles.sub}>
          A security ledger entry was sent to{' '}
          <Text style={styles.subHighlight}>{maskedPhone}</Text>
        </Text>
      </View>

      {/* Code boxes */}
      <RNAnimated.View style={[styles.codeRow, { transform: [{ translateX: shakeAnim }] }]}>
        {code.map((digit, i) => {
          const isCurrent = filled === i;
          return (
            <View
              key={i}
              style={[
                styles.codeBox,
                digit ? styles.codeBoxFilled : styles.codeBoxEmpty,
                isCurrent && styles.codeBoxActive,
                loading && styles.codeBoxLoading,
              ]}
            >
              <Text style={styles.codeDigit}>{digit || (isCurrent ? '|' : '')}</Text>
            </View>
          );
        })}
      </RNAnimated.View>

      {isLocked ? (
        <View style={styles.lockoutBanner}>
          <Text style={styles.lockoutLabel}>TOO MANY ATTEMPTS</Text>
          <Text style={styles.lockoutCountdown}>{lockoutMmSs}</Text>
          <Text style={styles.lockoutSub}>
            For your security, code entry is paused. Try again when the timer hits zero.
          </Text>
        </View>
      ) : (
        !!error && <Text style={styles.errorText}>{error}</Text>
      )}

      {/* Timer + resend */}
      {!isLocked && (
        <View style={styles.timerRow}>
          <Text style={styles.timerText}>
            🕐 REQUEST NEW IN <Text style={styles.timerValue}>{timer}</Text>
          </Text>
          <Pressable
            disabled={seconds > 0 || resending || !phone}
            onPress={async () => {
              if (seconds > 0 || !phone) return;
              setResending(true);
              try {
                await sendOtp(phone);
                setSeconds(60);
                setError('');
              } catch (e) {
                if (e instanceof ApiError && (e.code === 'locked_out' || e.status === 423)) {
                  setLockedUntil(Date.now() + LOCKOUT_DURATION_MS);
                }
                setError(userMessage(e));
              } finally {
                setResending(false);
              }
            }}
          >
            <Text style={[styles.resendText, (seconds > 0 || resending) && { opacity: 0.4 }]}>
              {resending ? 'SENDING...' : 'RESEND CODE'}
            </Text>
          </Pressable>
        </View>
      )}

      {/* CTA */}
      {isComplete && !isLocked && (
        <View style={styles.ctaWrap}>
          <Pressable
            style={({ pressed }) => [styles.cta, pressed && styles.ctaPressed]}
            onPress={() => submitCode(code.join(''))}
            disabled={loading}
          >
            <View style={styles.ctaShadow} />
            <View style={styles.ctaInner}>
              <Text style={styles.ctaText}>{loading ? 'VERIFYING...' : 'VERIFIED — CONTINUE'} →</Text>
            </View>
          </Pressable>
        </View>
      )}

      {/* Numpad */}
      <View style={styles.numpad}>
        {NUMPAD.map((row, ri) => (
          <View key={ri} style={styles.numpadRow}>
            {row.map((key) => (
              <Pressable
                key={key}
                style={({ pressed }) => [styles.numpadKey, pressed && styles.numpadKeyPressed]}
                onPress={() => handlePress(key)}
              >
                <Text style={key === '⌫' || key === '⊙' ? styles.numpadSpecial : styles.numpadDigit}>
                  {key}
                </Text>
              </Pressable>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#08090D' },
  padH: { paddingHorizontal: 24 },

  nav: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 24, marginBottom: 20,
  },
  back: { fontSize: 20, color: Colors.gold },
  brand: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 22, color: Colors.gold, letterSpacing: 1 },
  helpBtn: {
    width: 28, height: 28, borderRadius: 14,
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.4)',
    alignItems: 'center', justifyContent: 'center',
  },
  helpText: { fontFamily: 'JetBrainsMono-Regular', fontSize: 12, color: Colors.gold },

  ghostWrap: { height: 0, overflow: 'visible', paddingHorizontal: 24 },
  ghostNum: {
    position: 'absolute',
    top: -10,
    right: 10,
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 110,
    color: 'rgba(201,171,114,0.05)',
    lineHeight: 110,
  },

  headline: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 38,
    color: Colors.gold,
    lineHeight: 46,
    marginTop: 20,
    marginBottom: 12,
  },
  sub: {
    fontFamily: 'DMSans-Regular',
    fontSize: 15,
    color: 'rgba(241,245,255,0.55)',
    lineHeight: 22,
    marginBottom: 28,
  },
  subHighlight: {
    fontFamily: 'JetBrainsMono-Regular',
    color: 'rgba(241,245,255,0.75)',
  },

  codeRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 24, marginBottom: 8 },
  codeBox: {
    flex: 1,
    height: 60,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeBoxEmpty: { backgroundColor: 'rgba(255,255,255,0.06)' },
  codeBoxFilled: { backgroundColor: 'rgba(201,171,114,0.15)', borderWidth: 1.5, borderColor: Colors.gold },
  codeBoxActive: { borderWidth: 1.5, borderColor: 'rgba(99,130,255,0.7)', backgroundColor: 'rgba(99,130,255,0.08)' },
  codeBoxLoading: { opacity: 0.5 },
  codeDigit: { fontFamily: 'JetBrainsMono-Regular', fontSize: 22, color: Colors.gold },

  errorText: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 11,
    color: Colors.red,
    textAlign: 'center',
    paddingHorizontal: 24,
    marginBottom: 4,
  },

  lockoutBanner: {
    marginHorizontal: 24,
    marginTop: 8,
    marginBottom: 16,
    paddingVertical: 18,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: 'rgba(244,63,94,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(244,63,94,0.30)',
    alignItems: 'center',
  },
  lockoutLabel: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 10,
    letterSpacing: 2,
    color: '#F87171',
    marginBottom: 6,
  },
  lockoutCountdown: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 36,
    color: '#F87171',
    lineHeight: 40,
    marginBottom: 8,
  },
  lockoutSub: {
    fontFamily: 'DMSans-Regular',
    fontSize: 12,
    color: 'rgba(241,245,255,0.55)',
    textAlign: 'center',
    lineHeight: 18,
  },

  timerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    marginBottom: 12,
    marginTop: 4,
  },
  timerText: { fontFamily: 'JetBrainsMono-Regular', fontSize: 10, color: 'rgba(241,245,255,0.4)', letterSpacing: 0.5 },
  timerValue: { color: '#637DFF' },
  resendText: { fontFamily: 'JetBrainsMono-Regular', fontSize: 10, color: Colors.gold, letterSpacing: 1 },

  ctaWrap: { paddingHorizontal: 24, marginBottom: 16 },
  cta: { position: 'relative' },
  ctaPressed: { transform: [{ translateY: 3 }] },
  ctaShadow: {
    position: 'absolute',
    top: 4, left: 4, right: -4, bottom: -4,
    backgroundColor: Colors.gold, borderRadius: 6, opacity: 0.35,
  },
  ctaInner: { backgroundColor: Colors.gold, borderRadius: 6, paddingVertical: 16, alignItems: 'center' },
  ctaText: { fontFamily: 'JetBrainsMono-Regular', fontSize: 12, letterSpacing: 2, color: '#08090D', fontWeight: '700' },

  numpad: { flex: 1, justifyContent: 'flex-end', gap: 2, paddingHorizontal: 16 },
  numpadRow: { flexDirection: 'row', justifyContent: 'space-around' },
  numpadKey: {
    width: 80, height: 56,
    alignItems: 'center', justifyContent: 'center',
    borderRadius: 12,
  },
  numpadKeyPressed: { backgroundColor: 'rgba(255,255,255,0.06)' },
  numpadDigit: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 28,
    color: 'rgba(241,245,255,0.85)',
  },
  numpadSpecial: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 20,
    color: 'rgba(241,245,255,0.55)',
  },
});
