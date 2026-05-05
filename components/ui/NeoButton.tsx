import React from 'react';
import { Pressable, Text, StyleSheet, ViewStyle, TextStyle, ActivityIndicator } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
} from 'react-native-reanimated';
import { Colors } from '@/constants/colors';
import { Typography } from '@/constants/typography';

interface NeoButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: 'gold' | 'red' | 'outline';
  style?: ViewStyle;
  textStyle?: TextStyle;
  icon?: React.ReactNode;
}

const SPRING = { damping: 15, stiffness: 350 };

export function NeoButton({
  label,
  onPress,
  disabled = false,
  loading = false,
  variant = 'gold',
  style,
  textStyle,
  icon,
}: NeoButtonProps) {
  const pressed = useSharedValue(0);

  const animStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: withSpring(pressed.value * 4, SPRING) },
      { translateY: withSpring(pressed.value * 4, SPRING) },
    ],
  }));

  const shadowStyle = useAnimatedStyle(() => ({
    opacity: withSpring(pressed.value === 1 ? 0 : 1, SPRING),
  }));

  const bg =
    disabled
      ? Colors.border.subtle
      : variant === 'red'
      ? Colors.red
      : variant === 'outline'
      ? 'transparent'
      : Colors.gold;

  const textColor =
    disabled
      ? Colors.text.tertiary
      : variant === 'outline'
      ? Colors.gold
      : '#000000';

  return (
    <Pressable
      onPressIn={() => { pressed.value = 1; }}
      onPressOut={() => { pressed.value = 0; }}
      onPress={disabled || loading ? undefined : onPress}
      style={styles.wrapper}
    >
      {/* Hard shadow layer */}
      <Animated.View
        style={[
          styles.shadow,
          {
            backgroundColor:
              variant === 'red'
                ? '#8B1A2B'
                : variant === 'outline'
                ? 'transparent'
                : '#7A5C28',
          },
          shadowStyle,
        ]}
      />
      {/* Button face */}
      <Animated.View
        style={[
          styles.button,
          {
            backgroundColor: bg,
            borderWidth: variant === 'outline' ? 1 : 0,
            borderColor: variant === 'outline' ? Colors.gold : 'transparent',
          },
          animStyle,
          style,
        ]}
      >
        {loading ? (
          <ActivityIndicator color={textColor} size="small" />
        ) : (
          <>
            {icon}
            <Text style={[styles.label, { color: textColor }, textStyle]}>{label}</Text>
          </>
        )}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
  },
  shadow: {
    position: 'absolute',
    top: 4,
    left: 4,
    right: -4,
    bottom: -4,
    borderRadius: 14,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: 14,
  },
  label: {
    ...(Typography.neoButton as TextStyle),
  },
});
