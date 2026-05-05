import { useEffect } from 'react';
import { View, Text, StyleSheet, Pressable, Modal, ActivityIndicator } from 'react-native';
import { Colors } from '@/constants/colors';
import { Fonts } from '@/constants/typography';
import { StoreItem } from '@/lib/api';
import { useRedeem } from '@/data/useStore';
import { haptics } from '@/lib/haptics';

interface Props {
  item: StoreItem | null;
  balance: number;
  onClose: () => void;
  onSuccess: (redemptionId: string) => void;
}

// Bottom-sheet confirm step. Pre-validates balance client-side (server is the
// authority) so we can show "insufficient" without firing the network.

export function RedeemSheet({ item, balance, onClose, onSuccess }: Props) {
  const { mutate, isPending, error, reset } = useRedeem();

  useEffect(() => { if (item) reset(); }, [item]);

  if (!item) return null;

  const insufficient = balance < item.cost_vc;
  const remainingAfter = balance - item.cost_vc;

  const onConfirm = () => {
    if (insufficient || isPending) return;
    haptics.medium();
    mutate(
      { item },
      {
        onSuccess: (res) => {
          haptics.success();
          onSuccess(res.redemption.id);
        },
        onError: () => haptics.error(),
      },
    );
  };

  const errMsg = error ? (error as { message?: string }).message ?? 'Redemption failed' : null;

  return (
    <Modal visible={!!item} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={isPending ? undefined : onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          {/* Handle */}
          <View style={styles.handle} />

          {/* Item */}
          <View style={styles.headerRow}>
            <View style={[styles.icon, { backgroundColor: `${item.accent_color ?? Colors.gold}22` }]}>
              <Text style={styles.iconEmoji}>{item.icon}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.kicker}>REDEEM</Text>
              <Text style={styles.title}>{item.title}</Text>
              {!!item.subtitle && <Text style={styles.subtitle}>{item.subtitle}</Text>}
            </View>
          </View>

          {!!item.description && <Text style={styles.body}>{item.description}</Text>}

          {/* Cost breakdown */}
          <View style={styles.costCard}>
            <View style={styles.costRow}>
              <Text style={styles.costLabel}>Cost</Text>
              <Text style={styles.costVal}>{item.cost_vc.toLocaleString()} VC</Text>
            </View>
            <View style={styles.costRow}>
              <Text style={styles.costLabel}>Balance</Text>
              <Text style={styles.costVal}>{balance.toLocaleString()} VC</Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.costRow}>
              <Text style={styles.costLabelStrong}>After redemption</Text>
              <Text style={[styles.costValStrong, insufficient && { color: Colors.red }]}>
                {insufficient ? 'Insufficient' : `${remainingAfter.toLocaleString()} VC`}
              </Text>
            </View>
          </View>

          {item.cad_value && (
            <Text style={styles.equiv}>
              ≈ ${Number(item.cad_value).toFixed(2)} CAD value
            </Text>
          )}

          {!!errMsg && <Text style={styles.errText}>{errMsg}</Text>}

          {/* Buttons */}
          <View style={styles.btnRow}>
            <Pressable
              onPress={onClose}
              disabled={isPending}
              style={({ pressed }) => [styles.btnSecondary, pressed && { opacity: 0.7 }]}
            >
              <Text style={styles.btnSecondaryText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={onConfirm}
              disabled={insufficient || isPending}
              style={({ pressed }) => [
                styles.btnPrimary,
                (insufficient || isPending) && styles.btnPrimaryDim,
                pressed && !insufficient && !isPending && { transform: [{ translateY: 2 }] },
              ]}
            >
              {isPending ? (
                <ActivityIndicator size="small" color={Colors.bg.primary} />
              ) : (
                <Text style={[styles.btnPrimaryText, insufficient && { color: 'rgba(8,9,13,0.4)' }]}>
                  {insufficient ? 'Need more VC' : `Confirm · ${item.cost_vc} VC`}
                </Text>
              )}
            </Pressable>
          </View>

          <Text style={styles.fineprint}>
            Redemptions are final. KLAR Coins are debited immediately.
          </Text>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: Colors.bg.surface1,
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32,
    gap: 16,
    borderTopWidth: 1, borderTopColor: Colors.border.subtle,
  },
  handle: {
    width: 40, height: 4, borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignSelf: 'center', marginBottom: 4,
  },

  headerRow: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  icon: { width: 56, height: 56, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  iconEmoji: { fontSize: 28 },
  kicker: { fontFamily: Fonts.monoMedium, fontSize: 9, color: Colors.text.secondary, letterSpacing: 1.8 },
  title: { fontFamily: Fonts.serifItalic, fontSize: 22, color: Colors.text.primary, marginTop: 2 },
  subtitle: { fontFamily: Fonts.monoRegular, fontSize: 10, color: Colors.text.tertiary, letterSpacing: 1, marginTop: 2 },

  body: { fontFamily: Fonts.sansRegular, fontSize: 13, color: Colors.text.secondary, lineHeight: 19 },

  costCard: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 14, padding: 14, gap: 8,
    borderWidth: 1, borderColor: Colors.border.subtle,
  },
  costRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  costLabel: { fontFamily: Fonts.sansRegular, fontSize: 13, color: Colors.text.secondary },
  costVal: { fontFamily: Fonts.monoMedium, fontSize: 14, color: Colors.text.primary },
  costLabelStrong: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.text.primary },
  costValStrong: { fontFamily: Fonts.monoMedium, fontSize: 16, color: Colors.gold },
  divider: { height: 1, backgroundColor: Colors.border.subtle, marginVertical: 2 },

  equiv: { fontFamily: Fonts.sansRegular, fontSize: 12, color: Colors.text.tertiary, textAlign: 'center', marginTop: -8 },

  errText: { fontFamily: Fonts.sansBold, fontSize: 12, color: Colors.red, textAlign: 'center' },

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

  fineprint: {
    fontFamily: Fonts.sansRegular, fontSize: 11, color: Colors.text.tertiary,
    textAlign: 'center', marginTop: -4,
  },
});
