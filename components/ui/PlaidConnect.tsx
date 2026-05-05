// PlaidConnect — hosts Plaid Link in a WebView and exchanges the resulting
// public_token for accounts via our edge function.
//
// Why WebView (not react-native-plaid-link-sdk):
//   • Works in Expo Go without a custom dev client
//   • One code path for iOS + Android + web
//   • Same architecture as our existing FlinksConnect component
//
// Flow:
//   1. Modal opens → call initBankConnect() → get { token, provider }
//   2. Load Plaid's hosted Link page (cdn.plaid.com) with the token
//   3. Listen for window.postMessage events (Plaid emits structured events)
//   4. On 'success' → capture public_token + institution → exchangeBankConnect()
//   5. On exchange success → onSuccess() with { accounts, cards, institution, profile_prefill }
//   6. On 'exit' / failure → close gracefully

import { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Modal, Pressable, ActivityIndicator, Platform } from 'react-native';
import { Colors } from '@/constants/colors';
import { Fonts } from '@/constants/typography';
import { initBankConnect, exchangeBankConnect, BankConnectResult } from '@/lib/api';
import { haptics } from '@/lib/haptics';

const IS_WEB = Platform.OS === 'web';
const WebView: any = IS_WEB ? null : require('react-native-webview').WebView;
type WebViewMessageEvent = { nativeEvent: { data: string } };

interface Props {
  visible: boolean;
  onClose: () => void;
  onSuccess: (result: BankConnectResult) => void;
  onFailure?: (msg: string) => void;
  /** Optional: pre-select institution (display only — Plaid Link still picks). */
  preSelectInstitution?: string;
}

// Bridge script — Plaid Link's hosted page emits postMessage events.
// We forward them to the React Native WebView host via ReactNativeWebView.
const INJECTED_JS = `
  (function() {
    function relay(payload) {
      try { window.ReactNativeWebView.postMessage(JSON.stringify(payload)); } catch (e) {}
    }
    window.addEventListener('message', function(e) {
      try {
        var data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        relay(data);
      } catch (err) {
        relay({ raw: String(e.data) });
      }
    });
    true;
  })();
`;

interface PlaidEvent {
  // Plaid Link structured events:
  //   { type: 'EVENT', eventName: 'OPEN' | 'SELECT_INSTITUTION' | 'HANDOFF' | 'EXIT' | ... }
  //   { type: 'SUCCESS', publicToken: string, metadata: { institution: { name } } }
  //   { type: 'EXIT', error?: { display_message } }
  type?: string;
  eventName?: string;
  publicToken?: string;
  public_token?: string;
  metadata?: {
    institution?: { name?: string; institution_id?: string };
    accounts?: { id: string; name: string }[];
  };
  error?: { display_message?: string; error_message?: string };
}

export function PlaidConnect({ visible, onClose, onSuccess, onFailure, preSelectInstitution }: Props) {
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [loadingToken, setLoadingToken] = useState(true);
  const [exchanging, setExchanging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handled = useRef(false);

  // Load the Plaid link_token on open.
  useEffect(() => {
    if (!visible) return;
    handled.current = false;
    setError(null);
    setLinkToken(null);
    setLoadingToken(true);
    initBankConnect()
      .then((r) => setLinkToken(r.token))
      .catch((e) => setError((e as Error).message ?? 'Failed to start bank connect'))
      .finally(() => setLoadingToken(false));
  }, [visible]);

  const processPlaidMessage = async (msg: PlaidEvent | null) => {
    if (!msg || handled.current) return;
    const publicToken = msg.publicToken ?? msg.public_token;
    if (msg.type === 'SUCCESS' && publicToken) {
      handled.current = true;
      setExchanging(true);
      try {
        const institution = msg.metadata?.institution?.name ?? preSelectInstitution ?? 'Bank';
        const result = await exchangeBankConnect(publicToken, institution);
        haptics.success();
        onSuccess(result);
      } catch (err) {
        handled.current = false;
        haptics.error();
        const fail = (err as Error).message ?? 'Bank connection failed';
        setError(fail);
        onFailure?.(fail);
      } finally {
        setExchanging(false);
      }
      return;
    }
    if (msg.type === 'EXIT') {
      const reason = msg.error?.display_message ?? msg.error?.error_message;
      if (reason) {
        haptics.error();
        setError(reason);
        onFailure?.(reason);
      }
      handled.current = true;
      onClose();
    }
  };

  const handleMessage = (e: WebViewMessageEvent) => {
    let msg: PlaidEvent | null = null;
    try { msg = JSON.parse(e.nativeEvent.data); } catch { /* ignore */ }
    processPlaidMessage(msg);
  };

  // Web fallback — listen on window.message events from the Plaid iframe.
  useEffect(() => {
    if (!IS_WEB || !visible) return;
    const onWebMessage = (event: MessageEvent) => {
      let msg: PlaidEvent | null = null;
      try {
        msg = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      } catch { /* ignore non-JSON */ }
      processPlaidMessage(msg);
    };
    window.addEventListener('message', onWebMessage);
    return () => window.removeEventListener('message', onWebMessage);
  }, [visible]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>CONNECT BANK</Text>
          <Pressable onPress={onClose} hitSlop={12} disabled={exchanging}>
            <Text style={[styles.close, exchanging && { opacity: 0.4 }]}>×</Text>
          </Pressable>
        </View>

        {loadingToken && (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={Colors.gold} />
            <Text style={styles.centerHint}>Initializing secure connection…</Text>
          </View>
        )}

        {!loadingToken && error && !linkToken && (
          <View style={styles.center}>
            <Text style={styles.centerTitle}>Couldn't start bank connect</Text>
            <Text style={styles.centerHint}>{error}</Text>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeBtnText}>CLOSE</Text>
            </Pressable>
          </View>
        )}

        {!loadingToken && linkToken && (
          IS_WEB ? (
            <View style={styles.webview}>
              <iframe
                src={`https://cdn.plaid.com/link/v2/stable/link.html?isWebview=true&token=${encodeURIComponent(linkToken)}`}
                title="Plaid Link"
                style={{ width: '100%', height: '100%', border: 0, backgroundColor: '#fff' }}
                allow="payment *; clipboard-read; clipboard-write"
              />
            </View>
          ) : (
          <WebView
            source={{
              uri: `https://cdn.plaid.com/link/v2/stable/link.html?isWebview=true&token=${encodeURIComponent(linkToken)}`,
            }}
            injectedJavaScript={INJECTED_JS}
            onMessage={handleMessage}
            style={styles.webview}
            javaScriptEnabled
            domStorageEnabled
            originWhitelist={['*']}
          />
          )
        )}

        {exchanging && (
          <View style={styles.overlay} pointerEvents="auto">
            <ActivityIndicator size="large" color={Colors.gold} />
            <Text style={styles.centerHint}>Securing your accounts…</Text>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg.primary },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border.subtle,
  },
  headerTitle: {
    fontFamily: Fonts.monoMedium,
    fontSize: 11,
    letterSpacing: 2,
    color: Colors.gold,
  },
  close: { fontSize: 28, color: Colors.text.primary, paddingHorizontal: 4 },
  webview: { flex: 1, backgroundColor: '#fff' },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 12,
  },
  centerTitle: {
    fontFamily: Fonts.sansBold,
    fontSize: 16,
    color: Colors.text.primary,
    textAlign: 'center',
  },
  centerHint: {
    fontFamily: Fonts.sansRegular,
    fontSize: 13,
    color: Colors.text.secondary,
    textAlign: 'center',
    lineHeight: 19,
    maxWidth: 320,
  },
  closeBtn: {
    marginTop: 16,
    backgroundColor: Colors.gold,
    borderRadius: 999,
    paddingHorizontal: 28,
    paddingVertical: 12,
  },
  closeBtnText: {
    fontFamily: Fonts.monoMedium,
    fontSize: 11,
    letterSpacing: 1.5,
    color: Colors.bg.primary,
  },
  overlay: {
    position: 'absolute',
    inset: 0,
    backgroundColor: 'rgba(6,8,14,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  } as any,
});
