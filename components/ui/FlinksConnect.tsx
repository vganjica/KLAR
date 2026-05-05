import { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Modal, Pressable, ActivityIndicator, Platform } from 'react-native';
import { Colors } from '@/constants/colors';
import { Fonts } from '@/constants/typography';
import { initBankConnect, exchangeBankConnect, BankConnectResult } from '@/lib/api';
import { haptics } from '@/lib/haptics';

// Native WebView is only loaded on iOS/Android. On web we render a real <iframe>
// directly (react-native-webview doesn't support web).
const IS_WEB = Platform.OS === 'web';
const WebView: any = IS_WEB ? null : require('react-native-webview').WebView;
type WebViewMessageEvent = { nativeEvent: { data: string } };

interface Props {
  visible: boolean;
  onClose: () => void;
  onSuccess: (result: BankConnectResult) => void;
  onFailure?: (msg: string) => void;
}

// Hosts the Flinks Connect iframe in a WebView. When the iframe finishes the
// bank login, Flinks dispatches a window.postMessage with `step: REDIRECT`
// (or component_load events on failure). We capture the loginId and call
// /flinks-ingest to land the user's accounts server-side.
//
// Required: react-native-webview installed; FLINKS_INSTANCE + FLINKS_CUSTOMER_ID
// secrets set on the edge functions.

const INJECTED_JS = `
  (function() {
    function relay(payload) {
      try { window.ReactNativeWebView.postMessage(JSON.stringify(payload)); } catch (e) {}
    }
    window.addEventListener('message', function(e) {
      try { relay(typeof e.data === 'string' ? JSON.parse(e.data) : e.data); } catch (err) { relay({ raw: String(e.data) }); }
    });
    true;
  })();
`;

interface FlinksMsg {
  step?: string;                  // REDIRECT, COMPONENT_LOAD_REQUEST, etc.
  loginId?: string;
  institution?: string;
  reason?: string;                // failure reason
  RequestId?: string;
}

export function FlinksConnect({ visible, onClose, onSuccess, onFailure }: Props) {
  const [iframeUrl, setIframeUrl] = useState<string | null>(null);
  const [loadingFn, setLoadingFn] = useState(true);
  const [ingesting, setIngesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handled = useRef(false);

  useEffect(() => {
    if (!visible) return;
    handled.current = false;
    setError(null);
    setIframeUrl(null);
    setLoadingFn(true);
    // Calls bank-connect-init (vendor-agnostic). For Flinks, returns the
    // toolbox iframe URL as the `token` field.
    initBankConnect()
      .then((r) => setIframeUrl(r.token))
      .catch((e) => setError((e as Error).message ?? 'Failed to start bank connect'))
      .finally(() => setLoadingFn(false));
  }, [visible]);

  // Single handler for both web (window.message events) and native
  // (WebView.onMessage events). Accepts a raw FlinksMsg-shaped object.
  const handleFlinksMessage = async (msg: FlinksMsg | null) => {
    if (!msg || handled.current) return;

    if (msg.step === 'REDIRECT' && msg.loginId) {
      handled.current = true;
      setIngesting(true);
      try {
        const result = await exchangeBankConnect(msg.loginId, msg.institution ?? 'Bank');
        haptics.success();
        onSuccess(result);
      } catch (err) {
        haptics.error();
        const message = (err as Error).message ?? 'Could not complete bank connect';
        setError(message);
        onFailure?.(message);
      } finally {
        setIngesting(false);
      }
    }

    if (msg.step === 'INSTITUTION_SELECTED' && msg.reason) {
      setError(msg.reason);
    }
  };

  const onMessage = (e: WebViewMessageEvent) => {
    let msg: FlinksMsg | null = null;
    try { msg = JSON.parse(e.nativeEvent.data); } catch { /* ignore */ }
    handleFlinksMessage(msg);
  };

  // Web-only: listen for postMessage events from the Flinks iframe directly.
  // (react-native-webview's INJECTED_JS doesn't run on web — we use the
  // browser's native window.message events instead.)
  useEffect(() => {
    if (!IS_WEB || !visible) return;
    const onWebMessage = (event: MessageEvent) => {
      // Only accept messages from the Flinks iframe origin.
      try {
        if (iframeUrl && !iframeUrl.startsWith(event.origin)) return;
      } catch { /* iframe URL parsing failure — accept anyway */ }

      let msg: FlinksMsg | null = null;
      try {
        msg = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      } catch { /* ignore non-JSON */ }
      handleFlinksMessage(msg);
    };
    window.addEventListener('message', onWebMessage);
    return () => window.removeEventListener('message', onWebMessage);
  }, [visible, iframeUrl]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.nav}>
          <Pressable onPress={onClose} hitSlop={12}>
            <Text style={styles.close}>×</Text>
          </Pressable>
          <Text style={styles.title}>Connect bank</Text>
          <View style={{ width: 28 }} />
        </View>

        <View style={styles.trustPill}>
          <Text style={styles.lock}>🔒</Text>
          <Text style={styles.trustText}>Read-only · 256-bit encrypted via Flinks</Text>
        </View>

        {(loadingFn || ingesting) && (
          <View style={styles.loading}>
            <ActivityIndicator size="large" color={Colors.gold} />
            <Text style={styles.loadingText}>
              {ingesting ? 'Bringing in your accounts…' : 'Starting secure session…'}
            </Text>
          </View>
        )}

        {error && (
          <View style={styles.errBox}>
            <Text style={styles.errTitle}>Couldn't connect</Text>
            <Text style={styles.errMsg}>{error}</Text>
            <Pressable onPress={onClose} style={styles.errBtn}>
              <Text style={styles.errBtnText}>Close</Text>
            </Pressable>
          </View>
        )}

        {iframeUrl && !error && !ingesting && (
          IS_WEB ? (
            // Web: real HTML iframe; postMessage handled by window.addEventListener above.
            <View style={styles.web}>
              <iframe
                src={iframeUrl}
                title="Flinks Connect"
                style={{ width: '100%', height: '100%', border: 0, backgroundColor: '#fff' }}
                allow="payment *; clipboard-read; clipboard-write"
              />
            </View>
          ) : (
            <WebView
              source={{ uri: iframeUrl }}
              style={styles.web}
              javaScriptEnabled
              domStorageEnabled
              onMessage={onMessage}
              injectedJavaScript={INJECTED_JS}
              startInLoadingState
              renderLoading={() => (
                <View style={styles.loading}><ActivityIndicator size="large" color={Colors.gold} /></View>
              )}
            />
          )
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg.primary },
  nav: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 18, paddingTop: 16, paddingBottom: 10,
  },
  close: { fontSize: 26, color: Colors.text.primary, width: 28 },
  title: { fontFamily: Fonts.serifItalic, fontSize: 20, color: Colors.gold },
  trustPill: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: 'rgba(34,197,94,0.10)',
    borderWidth: 1, borderColor: 'rgba(34,197,94,0.25)',
    borderRadius: 50, paddingHorizontal: 14, paddingVertical: 8,
    alignSelf: 'center', marginBottom: 8,
  },
  lock: { fontSize: 12 },
  trustText: { fontFamily: Fonts.sansMedium, fontSize: 12, color: Colors.green },
  web: { flex: 1, backgroundColor: '#FFFFFF' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  loadingText: { fontFamily: Fonts.sansRegular, fontSize: 14, color: Colors.text.secondary },
  errBox: { padding: 24, gap: 10, alignItems: 'center', justifyContent: 'center', flex: 1 },
  errTitle: { fontFamily: Fonts.sansBold, fontSize: 18, color: Colors.text.primary },
  errMsg: { fontFamily: Fonts.sansRegular, fontSize: 13, color: Colors.text.secondary, textAlign: 'center' },
  errBtn: { marginTop: 8, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 50, backgroundColor: Colors.gold },
  errBtnText: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.bg.primary },
});
