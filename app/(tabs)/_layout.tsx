import { Tabs } from 'expo-router';
import { View, Text, StyleSheet, Platform, Pressable } from 'react-native';
import { Svg, Path, Rect, Circle } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { haptics } from '@/lib/haptics';

function HomeIcon({ color }: { color: string }) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <Path d="M3 9.5L12 3L21 9.5V20C21 20.55 20.55 21 20 21H15V15H9V21H4C3.45 21 3 20.55 3 20V9.5Z" stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
    </Svg>
  );
}

function PayIcon({ color }: { color: string }) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <Rect x={2} y={5} width={20} height={14} rx={3} stroke={color} strokeWidth={1.6} />
      <Path d="M2 10h20" stroke={color} strokeWidth={1.6} />
      <Rect x={6} y={14} width={4} height={2} rx={1} fill={color} />
    </Svg>
  );
}

function StoreIcon({ color }: { color: string }) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <Path d="M3 9l1-5h16l1 5" stroke={color} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
      <Path d="M4 9v11a1 1 0 001 1h14a1 1 0 001-1V9" stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
      <Path d="M9 21v-6h6v6" stroke={color} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
  );
}

function InsightsIcon({ color }: { color: string }) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <Path d="M3 17l4-6 4 3 4-8 4 4" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M3 21h18" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

function ProfileIcon({ color }: { color: string }) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={8} r={4} stroke={color} strokeWidth={1.6} />
      <Path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

function TabBar({ state, descriptors, navigation }: any) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.wrapper, { paddingBottom: insets.bottom + 12 }]}>
      <View style={styles.pill}>
        {state.routes.map((route: any, index: number) => {
          const { options } = descriptors[route.key];
          const label = options.title ?? route.name;
          const isFocused = state.index === index;

          const onPress = () => {
            haptics.selection();
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          };

          const color = isFocused ? Colors.gold : 'rgba(241,245,255,0.35)';

          let Icon;
          switch (route.name) {
            case 'index': Icon = <HomeIcon color={color} />; break;
            case 'pay': Icon = <PayIcon color={color} />; break;
            case 'store': Icon = <StoreIcon color={color} />; break;
            case 'insights': Icon = <InsightsIcon color={color} />; break;
            case 'profile': Icon = <ProfileIcon color={color} />; break;
            default: Icon = null;
          }

          return (
            <Pressable
              key={route.key}
              style={({ pressed }) => [styles.tabItem, pressed && styles.tabItemPressed]}
              onPress={onPress}
              accessibilityRole="tab"
              accessibilityState={{ selected: isFocused }}
            >
              {isFocused && <View style={styles.activeGlow} />}
              {Icon}
              <Text style={[styles.tabLabel, { color }]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabLayout() {
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <Tabs.Screen name="index" options={{ title: 'HOME' }} />
      <Tabs.Screen name="pay" options={{ title: 'PAY' }} />
      <Tabs.Screen name="store" options={{ title: 'STORE' }} />
      <Tabs.Screen name="insights" options={{ title: 'INSIGHTS' }} />
      <Tabs.Screen name="profile" options={{ title: 'PROFILE' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    pointerEvents: 'box-none',
  },
  pill: {
    flexDirection: 'row',
    backgroundColor: '#13141A',
    borderRadius: 50,
    paddingHorizontal: 6,
    paddingVertical: 10,
    width: 348,
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.5,
        shadowRadius: 20,
      },
      android: {
        elevation: 20,
      },
    }),
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
    paddingVertical: 5,
    paddingHorizontal: 4,
    position: 'relative',
    borderRadius: 40,
  },
  tabItemPressed: {
    opacity: 0.7,
    transform: [{ scale: 0.93 }],
  },
  activeGlow: {
    position: 'absolute',
    top: -4,
    left: '15%',
    right: '15%',
    height: 2,
    backgroundColor: Colors.gold,
    borderRadius: 1,
    opacity: 0.9,
  },
  tabLabel: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 7,
    letterSpacing: 0.8,
  },
});
