import { useState } from 'react';
import { View, Text, TextInput, StyleSheet, Pressable, KeyboardAvoidingView, Platform } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { useOnboardingStore } from '@/stores/onboardingStore';

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

export default function NameScreen() {
  const insets = useSafeAreaInsets();
  const { setFullName } = useOnboardingStore();
  const [name, setName] = useState('');

  const initials = name.trim().split(' ').map((w) => w[0] ?? '').join('').slice(0, 2).toUpperCase();
  const displayName = name.trim() || 'You';
  const isValid = name.trim().length >= 2;

  const handleContinue = () => {
    if (!isValid) return;
    setFullName(name.trim());
    router.push('/(auth)/kyc');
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
          <View style={styles.stepBadge}>
            <Text style={styles.stepText}>STEP 3 OF 4</Text>
          </View>
          <Pressable hitSlop={12}>
            <View style={styles.helpBtn}><Text style={styles.helpText}>?</Text></View>
          </Pressable>
        </View>

        {/* Section label */}
        <View style={styles.sectionRow}>
          <View style={styles.sectionLine} />
          <Text style={styles.sectionLabel}>PROFILE IDENTITY</Text>
          <View style={styles.sectionLine} />
        </View>

        {/* Headline */}
        <Text style={styles.headline}>What should we{'\n'}call you?</Text>

        {/* Name input */}
        <TextInput
          style={styles.nameInput}
          placeholder="Your name"
          placeholderTextColor="rgba(201,171,114,0.35)"
          value={name}
          onChangeText={setName}
          autoFocus
          autoCapitalize="words"
          returnKeyType="done"
          onSubmitEditing={handleContinue}
        />
        <View style={styles.inputUnderline} />

        {/* Live preview card */}
        <View style={styles.previewCard}>
          {/* Background watermark */}
          <Text style={styles.previewWatermark} numberOfLines={1}>
            {displayName}
          </Text>

          {/* Avatar */}
          <View style={styles.avatarWrap}>
            <View style={styles.avatar}>
              <Text style={styles.avatarInitials}>{initials || '?'}</Text>
            </View>
            <View style={styles.verifiedBadge}>
              <Text style={styles.verifiedCheck}>✓</Text>
            </View>
          </View>

          <Text style={styles.previewLabel}>LIVE PREVIEW</Text>
          <Text style={styles.previewGreeting}>{getGreeting()}, {displayName}.</Text>
        </View>

        <View style={{ flex: 1 }} />

        {/* CTA */}
        <Pressable
          style={({ pressed }) => [styles.cta, pressed && isValid && styles.ctaPressed, !isValid && styles.ctaDim]}
          onPress={handleContinue}
          disabled={!isValid}
        >
          {isValid && <View style={styles.ctaShadow} />}
          <View style={[styles.ctaInner, !isValid && styles.ctaInnerDim]}>
            <Text style={[styles.ctaText, !isValid && styles.ctaTextDim]}>
              {isValid ? `Let's go, ${name.trim()} →` : "Let's go →"}
            </Text>
          </View>
        </Pressable>

        <Text style={styles.footer}>
          This is how your name will appear on your digital{'\n'}ledger and terminal interface.
        </Text>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#08090D', paddingHorizontal: 24, gap: 20 },

  nav: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  back: { fontSize: 20, color: Colors.gold, marginRight: 4 },
  brand: { fontFamily: 'DMSerifDisplay-Italic', fontSize: 22, color: Colors.gold, letterSpacing: 1, flex: 1 },
  stepBadge: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  stepText: { fontFamily: 'JetBrainsMono-Regular', fontSize: 9, color: Colors.text.tertiary, letterSpacing: 1 },
  helpBtn: {
    width: 28, height: 28, borderRadius: 14,
    borderWidth: 1, borderColor: 'rgba(201,171,114,0.4)',
    alignItems: 'center', justifyContent: 'center',
  },
  helpText: { fontFamily: 'JetBrainsMono-Regular', fontSize: 12, color: Colors.gold },

  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sectionLine: { flex: 1, height: 1, backgroundColor: 'rgba(201,171,114,0.25)' },
  sectionLabel: { fontFamily: 'JetBrainsMono-Regular', fontSize: 10, color: Colors.text.tertiary, letterSpacing: 2 },

  headline: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 40,
    color: Colors.gold,
    lineHeight: 48,
  },

  nameInput: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 36,
    color: 'rgba(241,245,255,0.92)',
    paddingVertical: 4,
    letterSpacing: -0.5,
  },
  inputUnderline: { height: 1.5, backgroundColor: Colors.gold, opacity: 0.4 },

  previewCard: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    gap: 10,
    overflow: 'hidden',
    minHeight: 180,
    justifyContent: 'center',
  },
  previewWatermark: {
    position: 'absolute',
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 80,
    color: 'rgba(201,171,114,0.06)',
    right: -10,
    bottom: -10,
    letterSpacing: -2,
  },
  avatarWrap: { position: 'relative' },
  avatar: {
    width: 72, height: 72, borderRadius: 36,
    backgroundColor: Colors.gold,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarInitials: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 26,
    color: '#08090D',
    fontWeight: '700',
  },
  verifiedBadge: {
    position: 'absolute',
    bottom: 0, right: -4,
    width: 26, height: 26, borderRadius: 13,
    backgroundColor: '#3B82F6',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: '#08090D',
  },
  verifiedCheck: { color: '#fff', fontSize: 12, fontWeight: '700' },
  previewLabel: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    color: Colors.text.tertiary,
    letterSpacing: 2,
  },
  previewGreeting: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 20,
    color: 'rgba(241,245,255,0.88)',
  },

  cta: { position: 'relative' },
  ctaPressed: { transform: [{ translateY: 3 }] },
  ctaDim: {},
  ctaShadow: {
    position: 'absolute',
    top: 4, left: 4, right: -4, bottom: -4,
    backgroundColor: Colors.gold, borderRadius: 6, opacity: 0.35,
  },
  ctaInner: { backgroundColor: Colors.gold, borderRadius: 6, paddingVertical: 19, alignItems: 'center' },
  ctaInnerDim: { backgroundColor: 'rgba(201,171,114,0.2)' },
  ctaText: { fontFamily: 'DMSans-Bold', fontSize: 17, color: '#08090D' },
  ctaTextDim: { color: 'rgba(201,171,114,0.5)' },

  footer: {
    fontFamily: 'DMSans-Regular',
    fontSize: 13,
    color: 'rgba(241,245,255,0.35)',
    textAlign: 'center',
    lineHeight: 19,
  },
});
