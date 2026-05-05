import { View, Text, StyleSheet } from 'react-native';
import { Banks, BankId } from '@/constants/banks';

// World-class bank logo tile — Apple Wallet / Google Pay convention:
// solid brand-color tile + the bank's short label in premium typography.
//
// We do NOT render Google favicons or Clearbit logos. Both produce low-quality
// 16–32px raster images that look amateurish at 40–60px tile sizes. The right
// long-term answer is bundled SVG assets from each bank's press kit or the
// Flinks partner asset feed; until then, typography-only is what every
// premium fintech wallet ships (Apple Pay, Google Pay, Wealthsimple, KOHO).

interface Props {
  bankId?: BankId | string;
  /** Override colour for non-catalogued institutions (credit unions etc.). */
  color?: string;
  /** Override label — defaults to bank's tileLabel from the catalogue. */
  label?: string;
  size?: number;
  rounded?: 'full' | 'tile';
}

function fallbackLabel(name?: string | null): string {
  if (!name) return '··';
  const words = name.split(/[\s.]+/).filter(Boolean);
  if (words.length === 0) return '··';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function BankLogo({ bankId, color, label, size = 44, rounded = 'tile' }: Props) {
  const cfg = bankId
    ? (Banks as Record<string, { name: string; tileLabel: string; color: string } | undefined>)[bankId]
    : undefined;
  const bg = color ?? cfg?.color ?? '#3A4A6B';
  const labelText = label ?? cfg?.tileLabel ?? fallbackLabel(cfg?.name);
  const radius = rounded === 'full' ? size / 2 : Math.max(8, size * 0.24);

  // Typography that scales with tile size and label length. Tuned so 4-letter
  // labels (CIBC, HSBC) and 2-letter labels (TD) both feel balanced.
  const len = labelText.length;
  const fontSize =
    len <= 2 ? Math.round(size * 0.42)
    : len === 3 ? Math.round(size * 0.34)
    : Math.round(size * 0.28);

  return (
    <View
      style={[
        styles.wrap,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: bg,
        },
      ]}
    >
      {/* Top highlight — the "wallet card catching light" tell */}
      <View style={[styles.gloss, { borderRadius: radius }]} />
      {/* Subtle inner border for depth */}
      <View style={[styles.innerBorder, { borderRadius: radius }]} />

      <Text
        style={[styles.label, { fontSize, letterSpacing: len <= 2 ? 0.5 : 0.2 }]}
        numberOfLines={1}
        allowFontScaling={false}
      >
        {labelText}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.30,
    shadowRadius: 5,
    elevation: 4,
  },
  gloss: {
    position: 'absolute',
    top: 0, left: 0, right: 0, height: '50%',
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  innerBorder: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  label: {
    fontFamily: 'DMSans-Bold',
    color: '#FFFFFF',
    textShadowColor: 'rgba(0,0,0,0.25)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
});
