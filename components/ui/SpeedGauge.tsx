import React, { useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop, Circle } from 'react-native-svg';
import Animated, {
  useSharedValue,
  useAnimatedProps,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { Colors } from '@/constants/colors';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface SpeedGaugeProps {
  score: number;       // 300 - 900
  width?: number;
  height?: number;
}

const MIN = 300;
const MAX = 900;

/**
 * Horizontal red→amber→green gradient bar with a tick marker showing
 * the current score position. Used inside the Credit Health card.
 */
export function SpeedGauge({ score, width = 120, height = 60 }: SpeedGaugeProps) {
  const pct = Math.min(1, Math.max(0, (score - MIN) / (MAX - MIN)));
  const tickX = useSharedValue(0);

  useEffect(() => {
    tickX.value = withTiming(pct * width, { duration: 1000, easing: Easing.out(Easing.cubic) });
  }, [pct, width]);

  const tickProps = useAnimatedProps(() => ({ cx: tickX.value }));

  const barH = 8;
  const barY = height - barH - 4;

  return (
    <View style={[styles.wrapper, { width, height }]}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="gauge" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={Colors.red} />
            <Stop offset="0.5" stopColor={Colors.amber} />
            <Stop offset="1" stopColor={Colors.green} />
          </LinearGradient>
        </Defs>

        {/* Bar */}
        <Path
          d={`M 4 ${barY + barH / 2}
              Q 0 ${barY + barH / 2}, 0 ${barY + barH / 2}
              L ${width - 4} ${barY + barH / 2}`}
          stroke="url(#gauge)"
          strokeWidth={barH}
          strokeLinecap="round"
          fill="none"
        />

        {/* Marker tick — outer ring + inner dot */}
        <AnimatedCircle
          animatedProps={tickProps}
          cy={barY + barH / 2}
          r={6}
          fill="#0B0E18"
          stroke="#F1F5FF"
          strokeWidth={1.5}
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    justifyContent: 'flex-end',
  },
});
