import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop, Path } from 'react-native-svg';
import { Colors, UrgencyLevel } from '@/constants/colors';
import { Fonts } from '@/constants/typography';

interface CreditCardProps {
  bankName: string;
  cardName: string;
  last4: string;
  balance: number;
  minPayment: number;
  dueDate: string;
  urgency: UrgencyLevel;
  brandColor: string;
}

const CARD_WIDTH = 232;
const CARD_HEIGHT = 138;

function fmt(n: number) {
  return `$${n.toLocaleString('en-CA', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

export function CreditCard({
  bankName,
  cardName,
  last4,
  balance,
  minPayment,
  dueDate,
  urgency,
  brandColor,
}: CreditCardProps) {
  const accent = Colors.urgency[urgency].accent;

  return (
    <View style={styles.wrapper}>
      <View
        style={[
          styles.card,
          {
            backgroundColor: brandColor,
            shadowColor: accent,
          },
        ]}
      >
        {/* urgency top border */}
        <View style={[styles.urgencyBar, { backgroundColor: accent }]} />

        {/* diagonal shine */}
        <Svg
          width={CARD_WIDTH}
          height={CARD_HEIGHT}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        >
          <Defs>
            <LinearGradient id="shine" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.18" />
              <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0" />
              <Stop offset="1" stopColor="#000000" stopOpacity="0.25" />
            </LinearGradient>
            <LinearGradient id="chip" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#E8C77F" />
              <Stop offset="1" stopColor="#8E6E2E" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width={CARD_WIDTH} height={CARD_HEIGHT} fill="url(#shine)" />
        </Svg>

        {/* top row: bank + NFC */}
        <View style={styles.topRow}>
          <Text style={styles.bank}>{bankName.toUpperCase()}</Text>
          <Svg width={16} height={16} viewBox="0 0 24 24">
            <Path
              d="M3 12c0-3 2-6 5-7M7 12c0-1.5 1-3 2.5-3.5M11 12a1 1 0 11-2 0 1 1 0 012 0z"
              stroke="#FFFFFF"
              strokeOpacity={0.7}
              strokeWidth={1.4}
              fill="none"
              strokeLinecap="round"
            />
          </Svg>
        </View>

        {/* EMV chip */}
        <Svg width={32} height={24} style={styles.chip}>
          <Rect x="0" y="0" width={32} height={24} rx={4} fill="url(#chip)" />
          <Path
            d="M0 8h32M0 16h32M10 0v24M22 0v24"
            stroke="#7A5C28"
            strokeOpacity={0.5}
            strokeWidth={0.6}
          />
        </Svg>

        {/* masked number */}
        <Text style={styles.number}>
          ••••  ••••  ••••  {last4}
        </Text>

        {/* card name */}
        <Text style={styles.cardName} numberOfLines={1}>
          {cardName}
        </Text>

        {/* bottom row */}
        <View style={styles.bottomRow}>
          <View style={styles.bottomItem}>
            <Text style={styles.bottomLabel}>BALANCE</Text>
            <Text style={styles.bottomValue}>{fmt(balance)}</Text>
          </View>
          <View style={styles.bottomItem}>
            <Text style={styles.bottomLabel}>MIN</Text>
            <Text style={styles.bottomValue}>{fmt(minPayment)}</Text>
          </View>
          <View style={styles.bottomItem}>
            <Text style={styles.bottomLabel}>DUE</Text>
            <Text style={styles.bottomValue}>{dueDate}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
  },
  card: {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    borderRadius: 16,
    padding: 14,
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 6,
  },
  urgencyBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  bank: {
    fontFamily: Fonts.sansBold,
    fontSize: 10,
    letterSpacing: 1.4,
    color: '#FFFFFF',
  },
  chip: {
    marginTop: 8,
  },
  number: {
    fontFamily: Fonts.monoMedium,
    fontSize: 13,
    color: '#FFFFFF',
    letterSpacing: 1.5,
    marginTop: 8,
  },
  cardName: {
    fontFamily: Fonts.sansMedium,
    fontSize: 10,
    color: 'rgba(255,255,255,0.85)',
    marginTop: 2,
  },
  bottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 'auto',
  },
  bottomItem: {
    gap: 1,
  },
  bottomLabel: {
    fontFamily: Fonts.sansBold,
    fontSize: 7,
    letterSpacing: 1,
    color: 'rgba(255,255,255,0.6)',
  },
  bottomValue: {
    fontFamily: Fonts.monoMedium,
    fontSize: 11,
    color: '#FFFFFF',
  },
});
