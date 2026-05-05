import React, { useEffect } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withTiming,
  cancelAnimation,
} from 'react-native-reanimated';
import { Colors, UrgencyLevel } from '@/constants/colors';
import { Typography } from '@/constants/typography';

interface UrgencyBannerProps {
  level: UrgencyLevel;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function UrgencyBanner({ level, message, actionLabel, onAction }: UrgencyBannerProps) {
  const dotOpacity = useSharedValue(1);
  const config = Colors.urgency[level];

  useEffect(() => {
    dotOpacity.value = withRepeat(
      withSequence(
        withTiming(0.4, { duration: 900 }),
        withTiming(1, { duration: 900 })
      ),
      -1,
      false
    );
    return () => cancelAnimation(dotOpacity);
  }, []);

  const dotStyle = useAnimatedStyle(() => ({ opacity: dotOpacity.value }));

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: config.bg,
          borderColor: config.border,
          borderLeftColor: config.accent,
        },
      ]}
    >
      <Animated.View style={[styles.dot, { backgroundColor: config.accent }, dotStyle]} />
      <Text style={styles.message} numberOfLines={2}>
        {message}
      </Text>
      {actionLabel && onAction && (
        <Pressable onPress={onAction}>
          <Text style={[styles.action, { color: config.accent }]}>{actionLabel}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderLeftWidth: 2,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    flexShrink: 0,
  },
  message: {
    ...(Typography.captionMedium as object),
    color: Colors.text.primary,
    flex: 1,
  },
  action: {
    ...(Typography.captionMedium as object),
    flexShrink: 0,
  },
});
