import React, { useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { Colors } from '@/constants/colors';

export interface Segment {
  id: string;
  amount: number;
  color: string;
}

interface AllocationBarProps {
  segments: Segment[];
  height?: number;
}

export function AllocationBar({ segments, height = 8 }: AllocationBarProps) {
  const total = segments.reduce((s, x) => s + x.amount, 0) || 1;

  return (
    <View style={[styles.track, { height, borderRadius: height * 0.75 }]}>
      {segments.map((seg, i) => (
        <AnimatedSegment
          key={seg.id}
          color={seg.color}
          pct={(seg.amount / total) * 100}
          height={height}
          isFirst={i === 0}
          isLast={i === segments.length - 1}
        />
      ))}
    </View>
  );
}

function AnimatedSegment({
  color,
  pct,
  height,
  isFirst,
  isLast,
}: {
  color: string;
  pct: number;
  height: number;
  isFirst: boolean;
  isLast: boolean;
}) {
  const width = useSharedValue(0);
  const target = useSharedValue(pct);

  useEffect(() => {
    // initial spring grow on mount
    width.value = withSpring(pct, { damping: 18, stiffness: 120 });
    target.value = pct;
  }, []);

  useEffect(() => {
    if (target.value !== pct) {
      width.value = withTiming(pct, { duration: 400, easing: Easing.inOut(Easing.ease) });
      target.value = pct;
    }
  }, [pct]);

  const animStyle = useAnimatedStyle(() => ({
    width: `${width.value}%`,
  }));

  return (
    <Animated.View
      style={[
        {
          backgroundColor: color,
          height,
          borderTopLeftRadius: isFirst ? height * 0.75 : 2,
          borderBottomLeftRadius: isFirst ? height * 0.75 : 2,
          borderTopRightRadius: isLast ? height * 0.75 : 2,
          borderBottomRightRadius: isLast ? height * 0.75 : 2,
          marginRight: isLast ? 0 : 3,
        },
        animStyle,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    backgroundColor: '#0A0F1A',
    overflow: 'hidden',
    width: '100%',
  },
});
