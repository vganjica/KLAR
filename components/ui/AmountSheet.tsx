import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Modal } from 'react-native';
import { Colors } from '@/constants/colors';
import { Fonts } from '@/constants/typography';
import { haptics } from '@/lib/haptics';

interface Props {
  visible: boolean;
  initialAmount: number;
  totalOwed: number;
  totalMin: number;
  onClose: () => void;
  onConfirm: (amount: number) => void;
}

// Custom numeric pad sheet — premium fintech feel; no system keyboard.
// Caps at totalOwed, never less than 0. "MIN" / "FULL" quick-fills.

export function AmountSheet({
  visible, initialAmount, totalOwed, totalMin, onClose, onConfirm,
}: Props) {
  const [amount, setAmount] = useState<string>('');

  useEffect(() => {
    if (visible) setAmount(initialAmount > 0 ? String(initialAmount) : '');
  }, [visible, initialAmount]);

  const num = Number(amount) || 0;
  const tooLow = num > 0 && num < totalMin;
  const tooHigh = num > totalOwed;

  const press = (key: string) => {
    haptics.selection();
    if (key === 'BS') {
      setAmount((s) => s.slice(0, -1));
      return;
    }
    if (key === '00') {
      if (amount === '' || amount === '0') return;
      setAmount((s) => (s + '00').slice(0, 7));
      return;
    }
    if (amount.length >= 7) return; // cap at $9,999,999
    if (key === '0' && amount === '') return;
    setAmount((s) => s + key);
  };

  const setMin = () => { haptics.light(); setAmount(String(Math.round(totalMin))); };
  const setFull = () => { haptics.light(); setAmount(String(Math.round(totalOwed))); };

  const confirm = () => {
    if (num <= 0 || tooHigh) return;
    haptics.medium();
    onConfirm(Math.round(num));
  };

  const display = amount === '' ? '0' : amount;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.handle} />

          <Text style={styles.kicker}>HOW MUCH TO PAY TODAY</Text>

          <View style={styles.amountRow}>
            <Text style={styles.dollar}>$</Text>
            <Text style={[styles.amount, tooHigh && { color: Colors.red }]}>
              {Number(display).toLocaleString('en-CA')}
            </Text>
          </View>

          <View style={styles.metaRow}>
            <Text style={styles.metaLine}>
              <Text style={styles.metaLabel}>MIN </Text>
              <Text style={styles.metaVal}>${totalMin.toLocaleString('en-CA')}</Text>
            </Text>
            <Text style={styles.metaSep}>·</Text>
            <Text style={styles.metaLine}>
              <Text style={styles.metaLabel}>OWED </Text>
              <Text style={styles.metaVal}>${totalOwed.toLocaleString('en-CA')}</Text>
            </Text>
          </View>

          {tooHigh && (
            <Text style={styles.warn}>You can't pay more than you owe — capped at ${totalOwed.toLocaleString('en-CA')}.</Text>
          )}
          {tooLow && !tooHigh && (
            <Text style={styles.warnAmber}>Below total minimums — some cards may be reported late.</Text>
          )}

          {/* Quick-fills */}
          <View style={styles.quickRow}>
            <Pressable style={styles.quickBtn} onPress={setMin}>
              <Text style={styles.quickText}>MIN</Text>
              <Text style={styles.quickSub}>${totalMin}</Text>
            </Pressable>
            <Pressable style={styles.quickBtn} onPress={setFull}>
              <Text style={styles.quickText}>FULL</Text>
              <Text style={styles.quickSub}>${totalOwed.toLocaleString('en-CA')}</Text>
            </Pressable>
          </View>

          {/* Numpad */}
          <View style={styles.pad}>
            {(['1','2','3','4','5','6','7','8','9','00','0','BS'] as const).map((k) => (
              <Pressable
                key={k}
                onPress={() => press(k)}
                style={({ pressed }) => [styles.padKey, pressed && styles.padKeyPressed]}
              >
                <Text style={k === 'BS' ? styles.padBs : styles.padDigit}>
                  {k === 'BS' ? '⌫' : k}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.btnRow}>
            <Pressable onPress={onClose} style={styles.btnSecondary}>
              <Text style={styles.btnSecondaryText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={confirm}
              disabled={num <= 0 || tooHigh}
              style={({ pressed }) => [
                styles.btnPrimary,
                (num <= 0 || tooHigh) && styles.btnPrimaryDim,
                pressed && num > 0 && !tooHigh && { transform: [{ translateY: 2 }] },
              ]}
            >
              <Text style={[styles.btnPrimaryText, (num <= 0 || tooHigh) && { color: 'rgba(8,9,13,0.4)' }]}>
                Run Smart Split
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: Colors.bg.surface1,
    borderTopLeftRadius: 26, borderTopRightRadius: 26,
    paddingHorizontal: 18, paddingTop: 10, paddingBottom: 24,
    gap: 14,
    borderTopWidth: 1, borderTopColor: Colors.border.subtle,
  },
  handle: {
    width: 40, height: 4, borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignSelf: 'center',
  },
  kicker: { fontFamily: Fonts.monoMedium, fontSize: 10, color: Colors.text.secondary, letterSpacing: 2, textAlign: 'center' },

  amountRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-start', gap: 4 },
  dollar: { fontFamily: Fonts.serifItalic, fontSize: 32, color: Colors.gold, marginTop: 12 },
  amount: { fontFamily: Fonts.serifItalic, fontSize: 64, color: Colors.gold, lineHeight: 72 },

  metaRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 },
  metaLine: { fontFamily: Fonts.monoMedium, fontSize: 11, letterSpacing: 0.5 },
  metaLabel: { color: Colors.text.tertiary, letterSpacing: 1.2 },
  metaVal: { color: Colors.text.primary },
  metaSep: { color: Colors.text.tertiary, fontSize: 12 },

  warn: { fontFamily: Fonts.sansBold, fontSize: 12, color: Colors.red, textAlign: 'center' },
  warnAmber: { fontFamily: Fonts.sansBold, fontSize: 12, color: Colors.amber, textAlign: 'center' },

  quickRow: { flexDirection: 'row', gap: 8 },
  quickBtn: {
    flex: 1, paddingVertical: 10, borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1, borderColor: Colors.border.subtle,
    alignItems: 'center', gap: 2,
  },
  quickText: { fontFamily: Fonts.monoMedium, fontSize: 11, color: Colors.gold, letterSpacing: 1.5 },
  quickSub: { fontFamily: Fonts.monoRegular, fontSize: 10, color: Colors.text.secondary },

  pad: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  padKey: {
    width: '32%', flexGrow: 1,
    paddingVertical: 14,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 14,
    alignItems: 'center', justifyContent: 'center',
  },
  padKeyPressed: { backgroundColor: 'rgba(255,255,255,0.10)' },
  padDigit: { fontFamily: Fonts.serifItalic, fontSize: 26, color: Colors.text.primary },
  padBs: { fontFamily: Fonts.sansRegular, fontSize: 22, color: Colors.text.secondary },

  btnRow: { flexDirection: 'row', gap: 10 },
  btnSecondary: {
    flex: 1, paddingVertical: 16, borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center', justifyContent: 'center',
  },
  btnSecondaryText: { fontFamily: Fonts.sansBold, fontSize: 14, color: Colors.text.primary },
  btnPrimary: {
    flex: 2, paddingVertical: 16, borderRadius: 14,
    backgroundColor: Colors.gold,
    alignItems: 'center', justifyContent: 'center',
  },
  btnPrimaryDim: { backgroundColor: 'rgba(201,171,114,0.25)' },
  btnPrimaryText: { fontFamily: Fonts.sansBold, fontSize: 14, color: Colors.bg.primary, letterSpacing: 0.3 },
});
