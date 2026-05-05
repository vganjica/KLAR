// AmountSlider — snap-aware payment amount control.
//
// Closes PRODUCT_AUDIT.md tier 1.3 (no custom amount input). Lets the user
// drag a thumb between minimum and statement total, with optional snap
// markers (typical: Minimum, Statement, Bank balance) that pull the thumb
// when within 2% of the position. Mirrors a numeric TextInput below.
//
// All values are integer cents. The parent owns state and converts to dollars
// for display where needed.

import { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  GestureResponderEvent,
  LayoutChangeEvent,
} from 'react-native';
import { Colors } from '@/constants/colors';
import { haptics } from '@/lib/haptics';

export interface SliderMarker {
  /** Cents value where the marker sits on the track. */
  valueCents: number;
  /** Short label rendered above the marker (e.g. "MIN", "STATEMENT", "BANK"). */
  label: string;
  /** Optional tone — gold (default) / amber (warn) / red (NSF zone). */
  tone?: 'gold' | 'amber' | 'red';
}

interface Props {
  /** Current value in integer cents. */
  valueCents: number;
  /** Minimum allowed (cents). Typically 0. */
  minCents: number;
  /** Maximum allowed (cents). Typically totalStatementCents. */
  maxCents: number;
  /** Snap markers rendered on the track. */
  markers?: SliderMarker[];
  /** Called with new cents value whenever the user drags or types. */
  onChange: (cents: number) => void;
  /** Called once when the user releases the thumb (good moment to commit). */
  onChangeEnd?: (cents: number) => void;
}

const TRACK_HEIGHT = 6;
const THUMB_SIZE = 28;
const SNAP_THRESHOLD_PCT = 0.02; // snap if within 2% of total range
const MARKER_TONE: Record<NonNullable<SliderMarker['tone']>, string> = {
  gold: Colors.gold,
  amber: '#F59E0B',
  red: '#F43F5E',
};

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

function formatDollars(cents: number): string {
  return (cents / 100).toLocaleString('en-CA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function AmountSlider({
  valueCents,
  minCents,
  maxCents,
  markers = [],
  onChange,
  onChangeEnd,
}: Props) {
  const [trackWidth, setTrackWidth] = useState(0);
  const [inputDraft, setInputDraft] = useState<string | null>(null);

  const range = Math.max(1, maxCents - minCents);
  const pct = clamp((valueCents - minCents) / range, 0, 1);
  const thumbX = pct * trackWidth - THUMB_SIZE / 2;

  const onTrackLayout = useCallback((e: LayoutChangeEvent) => {
    setTrackWidth(e.nativeEvent.layout.width);
  }, []);

  const computeValueFromX = useCallback(
    (x: number): number => {
      if (trackWidth <= 0) return valueCents;
      const ratio = clamp(x / trackWidth, 0, 1);
      let cents = Math.round(minCents + ratio * range);
      // Snap-to-marker if within threshold.
      const snapWindow = range * SNAP_THRESHOLD_PCT;
      for (const m of markers) {
        if (Math.abs(cents - m.valueCents) <= snapWindow) {
          if (cents !== m.valueCents) haptics.selection();
          return m.valueCents;
        }
      }
      return cents;
    },
    [trackWidth, minCents, range, markers, valueCents],
  );

  const handleTouch = useCallback(
    (e: GestureResponderEvent) => {
      const x = e.nativeEvent.locationX;
      const next = computeValueFromX(x);
      if (next !== valueCents) onChange(next);
    },
    [computeValueFromX, onChange, valueCents],
  );

  const handleRelease = useCallback(
    (e: GestureResponderEvent) => {
      const x = e.nativeEvent.locationX;
      const next = computeValueFromX(x);
      onChangeEnd?.(next);
    },
    [computeValueFromX, onChangeEnd],
  );

  // Numeric input ↔ slider sync.
  const handleInputChange = (raw: string) => {
    // Allow only digits + one decimal point.
    const cleaned = raw.replace(/[^0-9.]/g, '');
    setInputDraft(cleaned);
    const dollars = parseFloat(cleaned);
    if (!Number.isFinite(dollars)) return;
    const cents = clamp(Math.round(dollars * 100), minCents, maxCents);
    if (cents !== valueCents) onChange(cents);
  };
  const handleInputBlur = () => {
    setInputDraft(null);
    onChangeEnd?.(valueCents);
  };

  // Marker positions on the track, relative to width.
  const markerNodes = useMemo(
    () =>
      markers.map((m) => {
        const mx = clamp((m.valueCents - minCents) / range, 0, 1);
        return { ...m, mx };
      }),
    [markers, minCents, range],
  );

  return (
    <View style={styles.container}>
      {/* Marker labels */}
      {markerNodes.length > 0 && trackWidth > 0 && (
        <View style={[styles.labelsRow, { width: trackWidth }]}>
          {markerNodes.map((m) => (
            <Text
              key={`${m.label}-${m.valueCents}`}
              style={[
                styles.markerLabel,
                {
                  left: m.mx * trackWidth - 28, // label is ~56px wide, centered
                  color: MARKER_TONE[m.tone ?? 'gold'],
                },
              ]}
              numberOfLines={1}
            >
              {m.label}
            </Text>
          ))}
        </View>
      )}

      {/* Track + thumb (touch surface) */}
      <View
        style={styles.trackHit}
        onLayout={onTrackLayout}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={handleTouch}
        onResponderMove={handleTouch}
        onResponderRelease={handleRelease}
        accessibilityRole="adjustable"
        accessibilityLabel={`Payment amount slider, currently $${formatDollars(valueCents)}`}
      >
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${pct * 100}%` }]} />

          {/* Marker ticks on the track */}
          {markerNodes.map((m) => (
            <View
              key={`tick-${m.label}-${m.valueCents}`}
              style={[
                styles.tick,
                {
                  left: `${m.mx * 100}%`,
                  backgroundColor: MARKER_TONE[m.tone ?? 'gold'],
                },
              ]}
            />
          ))}
        </View>

        <View
          style={[
            styles.thumb,
            { transform: [{ translateX: thumbX }] },
          ]}
        />
      </View>

      {/* Numeric input + range hints */}
      <View style={styles.inputRow}>
        <Pressable
          onPress={() => onChange(minCents)}
          hitSlop={6}
          style={styles.rangeBtn}
        >
          <Text style={styles.rangeText}>MIN ${formatDollars(minCents)}</Text>
        </Pressable>

        <View style={styles.amountInputWrap}>
          <Text style={styles.dollarSign}>$</Text>
          <TextInput
            style={styles.amountInput}
            value={inputDraft ?? formatDollars(valueCents)}
            onChangeText={handleInputChange}
            onBlur={handleInputBlur}
            onFocus={() => setInputDraft(formatDollars(valueCents))}
            keyboardType="decimal-pad"
            inputMode="decimal"
            selectTextOnFocus
            accessibilityLabel="Payment amount"
          />
        </View>

        <Pressable
          onPress={() => onChange(maxCents)}
          hitSlop={6}
          style={styles.rangeBtn}
        >
          <Text style={styles.rangeText}>MAX ${formatDollars(maxCents)}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14 },

  labelsRow: {
    height: 14,
    position: 'relative',
  },
  markerLabel: {
    position: 'absolute',
    top: 0,
    width: 56,
    textAlign: 'center',
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    letterSpacing: 1.2,
  },

  trackHit: {
    height: THUMB_SIZE + 8,
    justifyContent: 'center',
    paddingHorizontal: THUMB_SIZE / 2,
    marginHorizontal: -THUMB_SIZE / 2, // hit area extends past visual track
  },
  track: {
    height: TRACK_HEIGHT,
    borderRadius: TRACK_HEIGHT / 2,
    backgroundColor: 'rgba(255,255,255,0.08)',
    overflow: 'visible',
    position: 'relative',
  },
  fill: {
    height: TRACK_HEIGHT,
    borderRadius: TRACK_HEIGHT / 2,
    backgroundColor: Colors.gold,
  },
  tick: {
    position: 'absolute',
    top: -3,
    width: 2,
    height: TRACK_HEIGHT + 6,
    borderRadius: 1,
    transform: [{ translateX: -1 }],
  },
  thumb: {
    position: 'absolute',
    top: (THUMB_SIZE + 8 - THUMB_SIZE) / 2,
    left: THUMB_SIZE / 2,
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: Colors.gold,
    borderWidth: 3,
    borderColor: '#0B0E18',
    elevation: 4,
    shadowColor: Colors.gold,
    shadowOpacity: 0.4,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
  },

  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rangeBtn: { flexShrink: 1 },
  rangeText: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    letterSpacing: 1.2,
    color: 'rgba(241,245,255,0.45)',
  },
  amountInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(201,171,114,0.30)',
    backgroundColor: 'rgba(201,171,114,0.06)',
  },
  dollarSign: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 22,
    color: Colors.gold,
  },
  amountInput: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 22,
    color: Colors.gold,
    minWidth: 100,
    textAlign: 'center',
    padding: 0,
  },
});
