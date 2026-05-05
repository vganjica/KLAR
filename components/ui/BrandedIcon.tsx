// BrandedIcon — premium fintech icon tile.
//
// Visual signature (matches the reference: blue card / green shield / lavender
// chart squircles):
//   • Squircle background (rounded 14-18px) with vertical gradient
//   • Subtle 1px top inset highlight — material edge catch
//   • Soft tinted drop shadow (color matches theme so each tile glows its own hue)
//   • SVG glyph centered in white (or tinted) — vector-crisp at every size
//
// Use everywhere instead of emoji icons for prominent UI elements:
//   onboarding value props · profile rows · status badges · category chips · etc.

import { StyleSheet, View, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';

export type IconName =
  | 'card'        // credit card
  | 'shield'      // security / score protected
  | 'trending'    // insights / score climbing
  | 'coins'       // rewards
  | 'bell'        // notifications
  | 'lock'        // privacy / lock
  | 'bank'        // bank account
  | 'spark'       // AI / coach / magic moment
  | 'check'       // success / confirmed
  | 'bolt'        // fast / instant
  | 'star'        // featured / premium
  | 'gear'        // settings
  | 'user'        // profile
  | 'support';    // help

export type IconTheme =
  | 'blue'
  | 'green'
  | 'gold'
  | 'lavender'
  | 'red'
  | 'amber'
  | 'graphite';

interface Props {
  name: IconName;
  theme?: IconTheme;
  /** Tile size — defaults 44. */
  size?: number;
  style?: ViewStyle;
}

/** Theme palette: [topGradient, bottomGradient, glyphColor, shadowColor] */
const THEMES: Record<IconTheme, [string, string, string, string]> = {
  blue:     ['#3D7CE0', '#1F4FAE', '#FFFFFF', 'rgba(31,79,174,0.55)'],
  green:    ['#3CC58A', '#1E8E5A', '#FFFFFF', 'rgba(30,142,90,0.55)'],
  gold:     ['#F2D88E', '#C9AB72', '#06080E', 'rgba(201,171,114,0.55)'],
  lavender: ['#A593F0', '#7C5CFF', '#FFFFFF', 'rgba(124,92,255,0.50)'],
  red:      ['#FF7E7E', '#E04848', '#FFFFFF', 'rgba(224,72,72,0.55)'],
  amber:    ['#F2C45C', '#D6981A', '#06080E', 'rgba(214,152,26,0.55)'],
  graphite: ['#3a3d4a', '#1d2030', '#F1F5FF', 'rgba(0,0,0,0.5)'],
};

/** SVG paths for each glyph, drawn inside a 24×24 viewBox. */
const GLYPHS: Record<IconName, string> = {
  card:     'M3 7.5C3 6.12 4.12 5 5.5 5h13C19.88 5 21 6.12 21 7.5v9c0 1.38-1.12 2.5-2.5 2.5h-13C4.12 19 3 17.88 3 16.5v-9zm2 1V10h14V8.5C19 8.22 18.78 8 18.5 8h-13c-.28 0-.5.22-.5.5zm0 4V16.5c0 .28.22.5.5.5h13c.28 0 .5-.22.5-.5V12.5H5z',
  shield:   'M12 2.5l8 3.5v6c0 5-3.5 9.2-8 10.5-4.5-1.3-8-5.5-8-10.5V6L12 2.5zm0 2.18L6 7.36v4.64c0 3.7 2.5 7.05 6 8.4 3.5-1.35 6-4.7 6-8.4V7.36L12 4.68zM10.5 13.5L8.7 11.7l-1.4 1.4L10.5 16.3l6-6-1.4-1.4-4.6 4.6z',
  trending: 'M3.5 16.5l5-5 4 4 7.5-7.5M16 8h4v4',
  coins:    'M12 2.5c5.25 0 9.5 4.25 9.5 9.5s-4.25 9.5-9.5 9.5S2.5 17.25 2.5 12 6.75 2.5 12 2.5zm0 2C7.86 4.5 4.5 7.86 4.5 12s3.36 7.5 7.5 7.5 7.5-3.36 7.5-7.5S16.14 4.5 12 4.5zm.4 3.2v.85c1.4.18 2.45 1.06 2.6 2.45h-1.5c-.13-.6-.55-1.05-1.5-1.05-1.05 0-1.5.5-1.5 1.05 0 .55.4.95 1.7 1.25 1.85.4 2.95 1.05 2.95 2.5 0 1.35-1.05 2.2-2.55 2.45v.95h-1.2v-.95c-1.5-.25-2.6-1.15-2.7-2.6h1.5c.1.7.6 1.2 1.8 1.2 1.2 0 1.55-.5 1.55-1.05 0-.7-.45-1.05-1.85-1.4-1.7-.4-2.8-1.05-2.8-2.45 0-1.25 1.05-2.05 2.4-2.3V7.7h1.2z',
  bell:     'M12 2.5c-3.5 0-6 2.5-6 6v3.5L4 14v1.5h16V14l-2-2v-3.5c0-3.5-2.5-6-6-6zM10 17.5c0 1.1.9 2 2 2s2-.9 2-2H10z',
  lock:     'M12 2.5C9.5 2.5 7.5 4.5 7.5 7v3H6c-.83 0-1.5.67-1.5 1.5v8c0 .83.67 1.5 1.5 1.5h12c.83 0 1.5-.67 1.5-1.5v-8c0-.83-.67-1.5-1.5-1.5h-1.5V7c0-2.5-2-4.5-4.5-4.5zm0 2c1.4 0 2.5 1.1 2.5 2.5v3h-5V7c0-1.4 1.1-2.5 2.5-2.5zM12 14c1.1 0 2 .9 2 2s-.9 2-2 2-2-.9-2-2 .9-2 2-2z',
  bank:     'M12 2.5l10 4.5v2H2v-2l10-4.5zM4 11h2v8H4v-8zm5 0h2v8H9v-8zm5 0h2v8h-2v-8zm5 0h2v8h-2v-8zm-17 9h20v2H2v-2z',
  spark:    'M12 2.5l1.5 5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5L12 2.5zM18 14l1 3.5 3 1-3 1L18 23l-1-3.5-3-1 3-1L18 14zM5 14l.7 2.3L8 17l-2.3.7L5 20l-.7-2.3L2 17l2.3-.7L5 14z',
  check:    'M5 12.5l4.5 4.5L19 7',
  bolt:     'M13 2.5L4 13.5h6v8L19 10.5h-6v-8z',
  star:     'M12 2.5l3 6.5 7 1-5 5 1.2 7L12 18.5l-6.2 3.5L7 15l-5-5 7-1L12 2.5z',
  gear:     'M12 8.5c1.93 0 3.5 1.57 3.5 3.5s-1.57 3.5-3.5 3.5-3.5-1.57-3.5-3.5 1.57-3.5 3.5-3.5zm0-6L9.91 5.6 7.5 5l-1.4 2.4-2.4 1L4.4 11l-1.9 2.5 2 1L4 17.4l2.4 1.4L7.5 21l2.41-.6L12 22l2.09-1.6 2.41.6 1.1-2.6 2.4-1L19.6 14.5l1.9-2.5-2-1L20 7l-2.4-1.4L16.5 3l-2.41.6L12 2.5z',
  user:     'M12 2.5C9.5 2.5 7.5 4.5 7.5 7s2 4.5 4.5 4.5 4.5-2 4.5-4.5-2-4.5-4.5-4.5zm0 2c1.4 0 2.5 1.1 2.5 2.5S13.4 9.5 12 9.5 9.5 8.4 9.5 7 10.6 4.5 12 4.5zM4 21.5c0-4.42 3.58-8 8-8s8 3.58 8 8H4z',
  support:  'M12 2.5c5.25 0 9.5 4.25 9.5 9.5s-4.25 9.5-9.5 9.5S2.5 17.25 2.5 12 6.75 2.5 12 2.5zm0 2C7.86 4.5 4.5 7.86 4.5 12s3.36 7.5 7.5 7.5 7.5-3.36 7.5-7.5S16.14 4.5 12 4.5zm.7 13.7c-.3 0-.6-.1-.8-.4-.2-.2-.4-.5-.4-.8 0-.6.5-1.2 1.2-1.2.6 0 1.2.5 1.2 1.2 0 .3-.1.6-.4.8-.2.3-.5.4-.8.4zm1.5-5.7c-.3.4-.5.7-.5 1.3v.6h-1.4v-.7c0-.7.2-1.4.6-1.8l.8-.8c.5-.5.8-1 .8-1.5 0-.7-.5-1.2-1.4-1.2-.8 0-1.4.5-1.4 1.5h-1.4c0-1.7 1.2-2.7 2.8-2.7 1.7 0 2.7 1 2.7 2.4 0 .9-.4 1.5-.9 2.1l-.7.8z',
};

export function BrandedIcon({ name, theme = 'blue', size = 44, style }: Props) {
  const [grad0, grad1, fg, shadow] = THEMES[theme];
  const path = GLYPHS[name];
  const isStrokeOnly = name === 'check' || name === 'trending';
  const radius = Math.round(size * 0.32); // squircle feel

  return (
    <View
      style={[
        styles.wrap,
        {
          width: size,
          height: size,
          borderRadius: radius,
          shadowColor: shadow,
        },
        style,
      ]}
    >
      <LinearGradient
        colors={[grad0, grad1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
      />
      {/* Inset top highlight — light catch on the squircle's top edge */}
      <View
        pointerEvents="none"
        style={[
          styles.highlight,
          { borderRadius: radius, top: 1, left: 4, right: 4 },
        ]}
      />
      <Svg
        width={size * 0.55}
        height={size * 0.55}
        viewBox="0 0 24 24"
        style={styles.glyph}
      >
        <Path
          d={path}
          fill={isStrokeOnly ? 'none' : fg}
          stroke={isStrokeOnly ? fg : undefined}
          strokeWidth={isStrokeOnly ? 2.4 : 0}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    // Floating tinted shadow — each theme glows its own hue
    shadowOpacity: 0.45,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  highlight: {
    position: 'absolute',
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.55)',
  },
  glyph: {
    zIndex: 2,
  },
});
