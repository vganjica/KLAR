import React from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import { Colors } from '@/constants/colors';
import { captureError } from '@/lib/sentry';

/**
 * App-level error boundary. Wraps the entire app so a crash in any screen
 * shows a recoverable fallback instead of a white screen / native exit.
 *
 * Errors are reported to Sentry (no-op until DSN is configured) with the
 * component stack as context. Users get a "Restart app" action that resets
 * the boundary state — most JS errors recover after a remount.
 */

interface Props {
  children: React.ReactNode;
}

interface State {
  error: Error | null;
  info: React.ErrorInfo | null;
}

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null, info: null };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    this.setState({ info });
    captureError(error, {
      kind: 'react_error_boundary',
      componentStack: info.componentStack,
    });
  }

  reset = () => {
    this.setState({ error: null, info: null });
  };

  render() {
    if (this.state.error) {
      return (
        <View style={styles.container}>
          <ScrollView contentContainerStyle={styles.scroll}>
            <Text style={styles.label}>SOMETHING UNEXPECTED HAPPENED</Text>
            <Text style={styles.title}>We&apos;ve logged it.</Text>
            <Text style={styles.body}>
              This screen crashed. The error has been reported to our team. You can try
              again — most of the time, restarting fixes it.
            </Text>

            {__DEV__ && this.state.error && (
              <View style={styles.devBox}>
                <Text style={styles.devLabel}>DEV — error details</Text>
                <Text style={styles.devError}>{this.state.error.message}</Text>
                {this.state.info?.componentStack && (
                  <Text style={styles.devStack}>{this.state.info.componentStack}</Text>
                )}
              </View>
            )}

            <Pressable style={styles.cta} onPress={this.reset}>
              <Text style={styles.ctaText}>RESTART APP →</Text>
            </Pressable>
          </ScrollView>
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg.primary },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 32 },
  label: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 10,
    letterSpacing: 2,
    color: 'rgba(241,245,255,0.45)',
    marginBottom: 12,
  },
  title: {
    fontFamily: 'DMSerifDisplay-Italic',
    fontSize: 36,
    color: Colors.gold,
    lineHeight: 40,
    marginBottom: 16,
  },
  body: {
    fontFamily: 'DMSans-Regular',
    fontSize: 15,
    color: 'rgba(241,245,255,0.65)',
    lineHeight: 22,
    marginBottom: 32,
  },
  devBox: {
    backgroundColor: 'rgba(244,63,94,0.06)',
    borderColor: 'rgba(244,63,94,0.3)',
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    marginBottom: 24,
  },
  devLabel: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 9,
    letterSpacing: 1.5,
    color: '#F43F5E',
    marginBottom: 6,
  },
  devError: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 12,
    color: 'rgba(241,245,255,0.85)',
    marginBottom: 8,
  },
  devStack: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 10,
    color: 'rgba(241,245,255,0.45)',
    lineHeight: 14,
  },
  cta: {
    backgroundColor: Colors.gold,
    borderRadius: 6,
    paddingVertical: 16,
    alignItems: 'center',
  },
  ctaText: {
    fontFamily: 'JetBrainsMono-Regular',
    fontSize: 12,
    letterSpacing: 2,
    color: '#08090D',
    fontWeight: '700',
  },
});
