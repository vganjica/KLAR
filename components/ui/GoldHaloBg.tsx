// GoldHaloBg — radial gold halo for hero/reward moments.
//
// React Native doesn't natively support CSS radial-gradient, so we fake it
// with two stacked LinearGradient ellipses (radial-equivalent via crossing
// gradients) plus a tinted background pad. Same look as the landing site's
// `.hd-stage::before` halo around the phone mockup.

import { StyleSheet, View, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

interface Props {
  /** Halo width — defaults to 280px. */
  size?: number;
  /** Visual intensity 0–1 — defaults 0.6. */
  intensity?: number;
  /** Optional positioning override. */
  style?: ViewStyle;
}

export function GoldHaloBg({ size = 280, intensity = 0.6, style }: Props) {
  return (
    <View
      pointerEvents="none"
      style={[
        styles.wrap,
        { width: size, height: size, marginLeft: -size / 2, marginTop: -size / 2 },
        style,
      ]}
    >
      {/* Vertical gradient — provides the top-bottom fade */}
      <LinearGradient
        colors={[
          `rgba(232,203,148,${0.32 * intensity})`,
          `rgba(201,171,114,${0.08 * intensity})`,
          'transparent',
        ]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {/* Horizontal gradient — provides the left-right fade.
         Stacked, the two gradients approximate a soft radial halo. */}
      <LinearGradient
        colors={[
          'transparent',
          `rgba(232,203,148,${0.18 * intensity})`,
          'transparent',
        ]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    borderRadius: 9999,
    overflow: 'hidden',
  },
});
