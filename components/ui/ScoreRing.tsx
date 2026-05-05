import React, { useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import Animated, {
  useSharedValue,
  useAnimatedProps,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { Colors } from '@/constants/colors';
import { Fonts } from '@/constants/typography';

const AnimatedPath = Animated.createAnimatedComponent(Path);

interface ScoreRingProps {
  score: number;        // 300 - 900
  size?: number;
}

const MIN = 300;
const MAX = 900;
const ARC_DEGREES = 240;
const START_DEGREES = 150; // 240° arc centered at bottom

function polar(cx: number, cy: number, r: number, deg: number) {
  const rad = (deg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function arcPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number) {
  const start = polar(cx, cy, r, startDeg);
  const end = polar(cx, cy, r, endDeg);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${large} 1 ${end.x} ${end.y}`;
}

export function ScoreRing({ score, size = 180 }: ScoreRingProps) {
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 14;

  const trackPath = arcPath(cx, cy, r, START_DEGREES, START_DEGREES + ARC_DEGREES);

  const progress = useSharedValue(0);
  const pct = Math.min(1, Math.max(0, (score - MIN) / (MAX - MIN)));

  useEffect(() => {
    progress.value = withTiming(pct, { duration: 1200, easing: Easing.out(Easing.cubic) });
  }, [pct]);

  const animatedProps = useAnimatedProps(() => {
    const endDeg = START_DEGREES + ARC_DEGREES * progress.value;
    return { d: arcPath(cx, cy, r, START_DEGREES, endDeg) };
  });

  return (
    <View style={[styles.wrapper, { width: size, height: size }]}>
      <Svg width={size} height={size}>
        <Defs>
          <LinearGradient id="scoreGrad" x1="0" y1="1" x2="1" y2="0">
            <Stop offset="0" stopColor={Colors.red} />
            <Stop offset="0.5" stopColor={Colors.amber} />
            <Stop offset="1" stopColor={Colors.green} />
          </LinearGradient>
        </Defs>
        <Path
          d={trackPath}
          stroke="#0F1420"
          strokeWidth={5}
          strokeLinecap="round"
          fill="none"
        />
        <AnimatedPath
          animatedProps={animatedProps}
          stroke="url(#scoreGrad)"
          strokeWidth={5}
          strokeLinecap="round"
          fill="none"
        />
      </Svg>
      <View style={styles.center} pointerEvents="none">
        <Text style={styles.score}>{score}</Text>
        <Text style={styles.label}>SCORE</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  score: {
    fontFamily: Fonts.serifItalic,
    fontSize: 44,
    color: Colors.gold,
    lineHeight: 50,
  },
  label: {
    fontFamily: Fonts.sansBold,
    fontSize: 9,
    letterSpacing: 1.4,
    color: Colors.text.tertiary,
    marginTop: 2,
  },
});
