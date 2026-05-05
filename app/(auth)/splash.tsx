import { useEffect } from 'react';
import { View, Text, StyleSheet, Pressable, Dimensions } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withDelay,
  Easing,
} from 'react-native-reanimated';
import { Colors } from '@/constants/colors';
import { useOnboardingStore } from '@/stores/onboardingStore';

const { width } = Dimensions.get('window');

// Progress pip — first active (wider, gold), rest inactive (shorter, dim)
function ProgressPips({ total = 3, active = 0 }: { total?: number; active?: number }) {
  return (
    <View style={pip.row}>
      {Array.from({ length: total }).map((_, i) => (
        <View
          key={i}
          style={[
            pip.base,
            i === active ? pip.active : pip.inactive,
          ]}
        />
      ))}
    </View>
  );
}

const pip = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  base: { height: 3, borderRadius: 2 },
  active: { width: 32, backgroundColor: Colors.gold },
  inactive: { width: 18, backgroundColor: 'rgba(201,171,114,0.28)' },
});

export default function SplashScreen() {
  const insets = useSafeAreaInsets();
  const { markSplashSeen } = useOnboardingStore();

  const brandOpacity = useSharedValue(0);
  const brandY      = useSharedValue(24);
  const tagOpacity  = useSharedValue(0);
  const ctaOpacity  = useSharedValue(0);
  const ctaY        = useSharedValue(16);

  useEffect(() => {
    brandOpacity.value = withTiming(1, { duration: 800, easing: Easing.out(Easing.cubic) });
    brandY.value       = withTiming(0, { duration: 800, easing: Easing.out(Easing.cubic) });

    tagOpacity.value   = withDelay(500, withTiming(1, { duration: 700 }));

    ctaOpacity.value   = withDelay(900, withTiming(1, { duration: 600 }));
    ctaY.value         = withDelay(900, withTiming(0, { duration: 600, easing: Easing.out(Easing.cubic) }));
  }, []);

  const brandStyle = useAnimatedStyle(() => ({
    opacity: brandOpacity.value,
    transform: [{ translateY: brandY.value }],
  }));
  const tagStyle = useAnimatedStyle(() => ({ opacity: tagOpacity.value }));
  const ctaStyle = useAnimatedStyle(() => ({
    opacity: ctaOpacity.value,
    transform: [{ translateY: ctaY.value }],
  }));

  const handleStart = () => {
    markSplashSeen();
    router.push('/(auth)/problem');
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom + 32 }]}>
      {/* Bottom ambient glow */}
      <View style={styles.bottomGlow} />

      {/* Centre content — brand + tagline */}
      <View style={styles.center}>
        <Animated.View style={brandStyle}>
          <Text style={styles.brand}>KLAR</Text>
        </Animated.View>

        <Animated.View style={tagStyle}>
          <Text style={styles.tagline}>Own every dollar you've earned.</Text>
        </Animated.View>
      </View>

      {/* Bottom — pips + CTA */}
      <Animated.View style={[styles.bottom, ctaStyle]}>
        <ProgressPips total={3} active={0} />

        <Pressable
          style={({ pressed }) => [styles.cta, pressed && styles.ctaPressed]}
          onPress={handleStart}
          accessibilityRole="button"
          accessibilityLabel="Get started"
        >
          <Text style={styles.ctaText}>GET STARTED</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#08090D',
  },

  // Warm amber glow radiating from bottom-centre
  bottomGlow: {
    position: 'absolute',
    bottom: -60,
    alignSelf: 'center',
    width: width * 1.1,
    height: 340,
    borderRadius: width * 0.55,
    backgroundColor: 'rgba(185,140,60,0.18)',
    // soft shadow approximation — RN doesn't support box-shadow blur natively
    // we layer two overlapping ovals
    transform: [{ scaleY: 0.35 }],
  },

  // Vertically centred brand block, slightly above true centre
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'flex-start',
    paddingHorizontal: 36,
    paddingBottom: 40,
    gap: 20,
  },

  brand: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 96,
    lineHeight: 100,
    color: Colors.gold,
    letterSpacing: -1,
  },

  tagline: {
    fontFamily: 'DMSans-Regular',
    fontSize: 17,
    color: 'rgba(241,245,255,0.72)',
    letterSpacing: 0.1,
    lineHeight: 24,
  },

  // Bottom section: pips + button
  bottom: {
    paddingHorizontal: 36,
    gap: 28,
  },

  cta: {
    backgroundColor: Colors.gold,
    borderRadius: 6,
    paddingVertical: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.985 }],
  },
  ctaText: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 13,
    letterSpacing: 2.5,
    color: '#08090D',
    fontWeight: '700',
  },
});
