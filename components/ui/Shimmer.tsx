// Shimmer — gold light sweep across a card. Used for reward moments
// (pay-success rewards card, store featured card). Mirrors the landing
// site's `.hd-shimmer` keyframe.
//
// The shimmer translates left → right once on mount, or repeats every
// `interval` ms. Pure RN Animated.Value — runs at 60fps natively.

import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Easing } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

interface Props {
  /** Repeat the sweep every N ms. Omit for one-shot. */
  interval?: number;
  /** Sweep duration in ms. Defaults 1500. */
  duration?: number;
  /** Delay before first sweep starts. */
  delay?: number;
}

export function Shimmer({ interval, duration = 1500, delay = 0 }: Props) {
  const x = useRef(new Animated.Value(-1)).current;

  useEffect(() => {
    const sweep = () =>
      Animated.timing(x, {
        toValue: 1,
        duration,
        easing: Easing.bezier(0.4, 0, 0.2, 1),
        useNativeDriver: true,
      });

    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = () => {
      x.setValue(-1);
      sweep().start(() => {
        if (interval) {
          timer = setTimeout(run, interval - duration);
        }
      });
    };

    timer = setTimeout(run, delay);
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [duration, delay, interval, x]);

  // Translate from -60% to +280% of parent width — same as landing's keyframe.
  const translateX = x.interpolate({
    inputRange: [-1, 1],
    outputRange: ['-60%', '280%'],
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.wrap, { transform: [{ translateX }] }]}
    >
      <LinearGradient
        colors={['transparent', 'rgba(255,240,200,0.55)', 'transparent']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: '60%',
    overflow: 'hidden',
  },
});
