// GradientCTA — premium gold-to-bronze gradient button matching the
// landing page HeroDemo CTA. Replaces the flat `Colors.gold` rectangle
// pattern used across pay/pay-review/paywall/splash/kyc/consent.
//
// Visual signature:
//   • Vertical gradient (#DCBE7E → #C9AB72) — light catches the top edge
//   • Inset 1px white-alpha highlight at the very top — brushed-metal feel
//   • Soft gold-tinted shadow (32% opacity, 16px blur) — floats off the page
//   • 999px radius — premium pill, not generic rectangle
//
// Subtitle line below renders inside the same Pressable for hit-target unity.

import { ReactNode } from 'react';
import { Pressable, View, Text, StyleSheet, ActivityIndicator, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Colors } from '@/constants/colors';

interface Props {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  loading?: boolean;
  /** Optional caption rendered below in muted gold caps. */
  sub?: string;
  /** Override pill width — defaults to 100%. */
  style?: ViewStyle;
  /** Optional leading element (icon, etc.) */
  leading?: ReactNode;
}

export function GradientCTA({ label, onPress, disabled, loading, sub, style, leading }: Props) {
  const inactive = disabled || loading;
  return (
    <View style={style}>
      <Pressable
        onPress={inactive ? undefined : onPress}
        disabled={inactive}
        style={({ pressed }) => [
          styles.wrap,
          pressed && !inactive && styles.pressed,
          inactive && styles.disabled,
        ]}
      >
        <LinearGradient
          colors={inactive ? ['#3a341e', '#2a2614'] : ['#DCBE7E', '#C9AB72']}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={styles.grad}
        >
          {/* Inset top highlight — the brushed-metal "light catch" */}
          {!inactive && <View style={styles.highlight} pointerEvents="none" />}

          <View style={styles.content}>
            {loading ? (
              <ActivityIndicator size="small" color={Colors.bg.primary} />
            ) : (
              <>
                {leading}
                <Text style={[styles.label, inactive && styles.labelDim]}>{label}</Text>
              </>
            )}
          </View>
        </LinearGradient>
      </Pressable>

      {sub ? <Text style={styles.sub}>{sub}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 999,
    overflow: 'hidden',
    // Soft gold halo — makes the button float, not stamp
    shadowColor: Colors.gold,
    shadowOpacity: 0.32,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 12 },
    elevation: 6,
  },
  pressed: {
    transform: [{ translateY: 1 }, { scale: 0.985 }],
    shadowOpacity: 0.18,
  },
  disabled: {
    shadowOpacity: 0,
    elevation: 0,
  },
  grad: {
    borderRadius: 999,
    paddingVertical: 16,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  highlight: {
    position: 'absolute',
    top: 0,
    left: 8,
    right: 8,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.55)',
    borderRadius: 1,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  label: {
    fontFamily: 'DMSans-Bold',
    fontSize: 15,
    color: '#06080E',
    letterSpacing: 0.2,
  },
  labelDim: {
    color: 'rgba(201,171,114,0.5)',
  },
  sub: {
    marginTop: 10,
    textAlign: 'center',
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 10,
    letterSpacing: 1.5,
    color: Colors.text.tertiary,
  },
});
