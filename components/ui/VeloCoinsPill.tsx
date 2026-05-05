import React, { useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withDelay,
  withTiming,
  cancelAnimation,
  Easing,
} from 'react-native-reanimated';
import { Colors } from '@/constants/colors';
import { Typography } from '@/constants/typography';

interface KlarCoinsPillProps {
  balance: number;
}

export function KlarCoinsPill({ balance }: KlarCoinsPillProps) {
  const shimmer = useSharedValue(0);

  useEffect(() => {
    shimmer.value = withRepeat(
      withDelay(
        8000,
        withSequence(
          withTiming(1, { duration: 600, easing: Easing.ease }),
          withTiming(0, { duration: 600, easing: Easing.ease })
        )
      ),
      -1,
      false
    );
    return () => cancelAnimation(shimmer);
  }, []);

  const shimmerStyle = useAnimatedStyle(() => ({
    opacity: 0.3 + shimmer.value * 0.7,
  }));

  return (
    <View style={styles.container}>
      {/* Gold V circle */}
      <View style={styles.kCircle}>
        <Animated.Text style={[styles.kText, shimmerStyle]}>V</Animated.Text>
      </View>
      <Text style={styles.balance}>{balance.toLocaleString()}</Text>
      <Text style={styles.label}>KLAR Coins</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.bg.surface1,
    borderWidth: 1,
    borderColor: Colors.goldBorder,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  kCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kText: {
    fontFamily: 'DMSans-Bold',
    fontSize: 11,
    color: '#000',
    lineHeight: 14,
  },
  balance: {
    fontFamily: 'JetBrainsMono-Medium',
    fontSize: 13,
    color: Colors.gold,
    lineHeight: 18,
  },
  label: {
    ...(Typography.captionMedium as object),
    color: Colors.text.secondary,
  },
});
