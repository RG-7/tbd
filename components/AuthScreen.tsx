import React from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { color, radius, shadow } from '../lib/theme';
import { Brand } from './Chrome';
import { Field, FadeIn, Press } from './ui';

export type AuthMode = 'signin' | 'signup' | 'forgot' | 'updatePassword';

type Props = {
  mode: AuthMode;
  onModeChange: (mode: AuthMode) => void;
  email: string;
  onEmailChange: (value: string) => void;
  password: string;
  onPasswordChange: (value: string) => void;
  confirm: string;
  onConfirmChange: (value: string) => void;
  busy: boolean;
  message: string;
  onSubmit: () => void;
  showInstall: boolean;
  onInstall: () => void;
  wide: boolean;
};

const titles: Record<AuthMode, string> = {
  signin: 'Welcome back.',
  signup: 'Make room for what matters.',
  forgot: 'Reset your password.',
  updatePassword: 'Choose a new password.',
};
const subtitles: Record<AuthMode, string> = {
  signin: 'Sign in to see your personal list.',
  signup: 'Create your account to keep your list in sync.',
  forgot: 'We’ll send a secure reset link to your email.',
  updatePassword: 'Use at least 8 characters for your new password.',
};
const buttons: Record<AuthMode, string> = {
  signin: 'Sign in',
  signup: 'Create account',
  forgot: 'Send reset link',
  updatePassword: 'Update password',
};

export function AuthScreen(props: Props) {
  const { mode, onModeChange, busy, message, onSubmit, wide } = props;
  const needsEmail = mode !== 'updatePassword';
  const needsPassword = mode !== 'forgot';
  const needsConfirm = mode === 'signup' || mode === 'updatePassword';

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.pageContent} keyboardShouldPersistTaps="handled">
      <FadeIn>
        <View style={[styles.card, wide && styles.cardWide]}>
          <View style={styles.cardTop}>
            <Brand />
          </View>
          <Text accessibilityRole="header" style={styles.title}>{titles[mode]}</Text>
          <Text style={styles.subtitle}>{subtitles[mode]}</Text>

          {needsEmail && <Field label="Email address" value={props.email} onChangeText={props.onEmailChange} autoCapitalize="none" keyboardType="email-address" autoComplete="email" placeholder="you@example.com" />}
          {needsPassword && <Field label={mode === 'updatePassword' ? 'New password' : 'Password'} value={props.password} onChangeText={props.onPasswordChange} secureTextEntry autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} placeholder="At least 8 characters" onSubmitEditing={onSubmit} />}
          {needsConfirm && <Field label="Confirm password" value={props.confirm} onChangeText={props.onConfirmChange} secureTextEntry placeholder="Enter your password again" onSubmitEditing={onSubmit} />}

          {!!message && <Text accessibilityLiveRegion="polite" style={styles.message}>{message}</Text>}

          <Press accessibilityRole="button" aria-disabled={busy} disabled={busy} onPress={onSubmit} style={[styles.primary, busy && styles.primaryBusy]} innerStyle={styles.primaryInner}>
            {busy ? <ActivityIndicator color={color.white} /> : <Text style={styles.primaryText}>{buttons[mode]}</Text>}
          </Press>

          {mode === 'signin' && <Press accessibilityRole="link" onPress={() => onModeChange('forgot')} style={styles.linkWrap} innerStyle={styles.linkInner}><Text style={styles.link}>Forgot password?</Text></Press>}
          {mode !== 'updatePassword' && (
            <Press accessibilityRole="link" onPress={() => onModeChange(mode === 'signup' ? 'signin' : 'signup')} style={styles.linkWrap} innerStyle={styles.linkInner}>
              <Text style={styles.switch}>{mode === 'signup' ? 'Already have an account? ' : 'New here? '}<Text style={styles.switchStrong}>{mode === 'signup' ? 'Sign in' : 'Create an account'}</Text></Text>
            </Press>
          )}
          {mode === 'forgot' && <Press accessibilityRole="link" onPress={() => onModeChange('signin')} style={styles.linkWrap} innerStyle={styles.linkInner}><Text style={styles.link}>Back to sign in</Text></Press>}
        </View>
      </FadeIn>

      <FadeIn delay={200}>
        <View style={styles.footer}>
          <Ionicons name="lock-closed-outline" size={14} color={color.muted} />
          <Text style={styles.footText}>Your list is private to your account.</Text>
        </View>
      </FadeIn>

      {props.showInstall && Platform.OS === 'web' && (
        <FadeIn delay={300}>
          <Press accessibilityRole="button" onPress={props.onInstall} style={styles.install} innerStyle={styles.installInner}>
            <Ionicons name="phone-portrait-outline" size={16} color={color.sageDeep} />
            <Text style={styles.installText}>Add the app to your home screen</Text>
          </Press>
        </FadeIn>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.bg },
  pageContent: { minHeight: '100%' as any, padding: 20, justifyContent: 'center', alignItems: 'center', gap: 16 },
  card: { width: '100%', maxWidth: 440, backgroundColor: color.surface, borderRadius: 26, padding: 28, borderWidth: 1, borderColor: color.line, ...shadow.card },
  cardWide: { padding: 36 },
  cardTop: { marginBottom: 26 },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.8, color: color.ink },
  subtitle: { fontSize: 15, lineHeight: 22, color: color.muted, marginTop: 8, marginBottom: 6 },
  message: { color: color.inkSoft, fontSize: 14, lineHeight: 20, marginTop: 16, backgroundColor: color.surfaceSoft, padding: 12, borderRadius: radius.sm },
  primary: { height: 52, borderRadius: radius.md, backgroundColor: color.sage, marginTop: 22, ...shadow.card },
  primaryBusy: { opacity: 0.7 },
  primaryInner: { alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: color.white, fontSize: 16, fontWeight: '700' },
  linkWrap: { marginTop: 14 },
  linkInner: { alignItems: 'center', paddingVertical: 6 },
  link: { color: color.sage, fontSize: 14, fontWeight: '600' },
  switch: { color: color.muted, fontSize: 14 },
  switchStrong: { color: color.sageDeep, fontWeight: '700' },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  footText: { color: color.muted, fontSize: 13 },
  install: { borderRadius: radius.pill, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, ...shadow.card },
  installInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 18 },
  installText: { color: color.sageDeep, fontSize: 14, fontWeight: '600' },
});
