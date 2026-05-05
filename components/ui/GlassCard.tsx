// GlassCard — premium card surface replacing the flat
// `rgba(255,255,255,0.04)` blocks used across the app.
//
// Visual signature:
//   • Diagonal gradient (top-left light → bottom-right shadow) — depth
//   • 1px hairline border + 1px inset top highlight — material edge
//   • Default tone: neutral-glass. tone="gold" tints toward gold for
//     hero/reward moments. tone="green" / "red" reserved for state cards.

import { ReactNode } from 'react';
import { View, StyleSheet, ViewStyle, ViewProps } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

type Tone = 'neutral' | 'gold' | 'green' | 'red';

interface Props extends ViewProps {
  tone?: Tone;
  /** Tighter padding for nested cards. */
  compact?: boolean;
  children: ReactNode;
  style?: ViewStyle | ViewStyle[];
}

const GRADIENTS: Record<Tone, [string, string, string]> = {
  neutral: ['rgba(255,255,255,0.06)', 'rgba(255,255,255,0.02)', 'rgba(0,0,0,0.18)'],
  gold:    ['rgba(232,203,148,0.14)', 'rgba(201,171,114,0.05)', 'rgba(40,28,12,0.20)'],
  green:   ['rgba(74,222,128,0.10)',  'rgba(34,197,94,0.04)',  'rgba(0,0,0,0.18)'],
  red:     ['rgba(255,107,107,0.10)', 'rgba(220,38,38,0.04)',  'rgba(0,0,0,0.18)'],
};

const BORDERS: Record<Tone, string> = {
  neutral: 'rgba(255,255,255,0.08)',
  gold:    'rgba(201,171,114,0.30)',
  green:   'rgba(74,222,128,0.28)',
  red:     'rgba(255,107,107,0.28)',
};

export function GlassCard({ tone = 'neutral', compact, children, style, ...rest }: Props) {
  const grad = GRADIENTS[tone];
  const border = BORDERS[tone];
  const padding = compact ? 12 : 16;

  return (
    <View
      style={[
        styles.wrap,
        { borderColor: border, padding },
        style as ViewStyle,
      ]}
      {...rest}
    >
      <LinearGradient
        colors={grad}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {/* Top inset highlight — material edge catch */}
      <View style={styles.topHighlight} pointerEvents="none" />
      <View style={styles.content}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    backgroundColor: 'transparent',
  },
  topHighlight: {
    position: 'absolute',
    top: 0,
    left: 12,
    right: 12,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  content: {
    position: 'relative',
  },
});
