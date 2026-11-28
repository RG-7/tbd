import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { createClient, Session, SupabaseClient } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';

type Kind = 'work' | 'purchase';
type Entry = { id: string; title: string; kind: Kind; completed: boolean; created_at: string; due?: string; amount?: string; note?: string; owner_id?: string };
type Filter = 'All items' | 'Work' | 'To buy' | 'Completed';
const STORAGE_KEY = 'tobedone.entries.v1';
const cacheKey = (userId: string) => `${STORAGE_KEY}.${userId}`;
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const appStorage = {
  getItem: async (key: string) => Platform.OS === 'web' && typeof window !== 'undefined' ? window.localStorage.getItem(key) : AsyncStorage.getItem(key),
  setItem: async (key: string, value: string) => { if (Platform.OS === 'web' && typeof window !== 'undefined') window.localStorage.setItem(key, value); else await AsyncStorage.setItem(key, value); },
  removeItem: async (key: string) => { if (Platform.OS === 'web' && typeof window !== 'undefined') window.localStorage.removeItem(key); else await AsyncStorage.removeItem(key); },
};
const supabase: SupabaseClient | null = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey, { auth: { storage: appStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: Platform.OS === 'web' } }) : null;
const filters: Filter[] = ['All items', 'Work', 'To buy', 'Completed'];

export default function App() {
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const phone = width < 560;
  const tinyPhone = width < 390;
  const [items, setItems] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('All items');
  const [query, setQuery] = useState('');
  const [modal, setModal] = useState(false);
  const [kind, setKind] = useState<Kind>('work');
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [due, setDue] = useState('Today');
  const [notice, setNotice] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(!supabase);
  const [authMode, setAuthMode] = useState<'signin' | 'signup' | 'forgot' | 'updatePassword'>('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirm, setAuthConfirm] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState('');
  const [databaseStatus, setDatabaseStatus] = useState<'checking' | 'connected' | 'unavailable' | 'local'>('checking');
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (window.navigator as any).standalone === true;
    setInstalled(Boolean(standalone));
    const capturePrompt = (event: Event) => { event.preventDefault(); setInstallPrompt(event); };
    const markInstalled = () => { setInstalled(true); setInstallPrompt(null); };
    window.addEventListener('beforeinstallprompt', capturePrompt);
    window.addEventListener('appinstalled', markInstalled);
    return () => { window.removeEventListener('beforeinstallprompt', capturePrompt); window.removeEventListener('appinstalled', markInstalled); };
  }, []);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true); setDatabaseStatus('local');
      void appStorage.getItem(STORAGE_KEY).then(saved => { if (saved) setItems(JSON.parse(saved) as Entry[]); }).catch(() => {}).finally(() => setLoading(false));
      return;
    }
    const { data: authListener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      if (event === 'PASSWORD_RECOVERY') setAuthMode('updatePassword');
    });
    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) setAuthMessage(error.message);
      setSession(data.session);
      setAuthReady(true);
    });
    const handleAuthLink = async (url: string) => {
      const params = Linking.parse(url).queryParams;
      const code = params?.code;
      if (typeof code === 'string') {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (!error && params?.type === 'recovery') setAuthMode('updatePassword');
        else if (error) setAuthMessage(error.message);
      }
    };
    const linkListener = Linking.addEventListener('url', ({ url }) => { void handleAuthLink(url); });
    void Linking.getInitialURL().then(url => { if (url) void handleAuthLink(url); });
    return () => { authListener.subscription.unsubscribe(); linkListener.remove(); };
  }, []);

  useEffect(() => {
    if (!supabase || !authReady) return;
    if (!session) { setItems([]); setLoading(false); setDatabaseStatus('checking'); return; }
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const { data, error } = await supabase.from('entries').select('*').order('created_at', { ascending: false });
        if (error) throw error;
        if (cancelled) return;
        const rows = (data ?? []) as Entry[];
        setItems(rows);
        setDatabaseStatus('connected');
        await appStorage.setItem(cacheKey(session.user.id), JSON.stringify(rows));
      } catch (error) {
        if (cancelled) return;
        const cached = await appStorage.getItem(cacheKey(session.user.id)).catch(() => null);
        if (cached) { try { setItems(JSON.parse(cached) as Entry[]); } catch { /* ignore an invalid local cache */ } }
        setDatabaseStatus('unavailable');
        setNotice(error instanceof Error ? `Database unavailable: ${error.message}` : 'Database unavailable. Apply the Supabase schema and try again.');
      } finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [session, authReady]);

  const persist = async (next: Entry[], operation?: { type: 'insert' | 'update' | 'delete'; entry: Entry }) => {
    setItems(next);
    try { if (session?.user.id) await appStorage.setItem(cacheKey(session.user.id), JSON.stringify(next)); else await appStorage.setItem(STORAGE_KEY, JSON.stringify(next)); }
    catch { setNotice('Could not save on this device. Check your browser storage settings.'); setTimeout(() => setNotice(''), 3200); return; }
    if (supabase) {
      try {
        if (!session?.user.id || !operation) throw new Error('Sign in to sync your list.');
        let result;
        if (operation.type === 'delete') result = await supabase.from('entries').delete().eq('id', operation.entry.id).eq('owner_id', session.user.id);
        else if (operation.type === 'update') result = await supabase.from('entries').update({ completed: operation.entry.completed }).eq('id', operation.entry.id).eq('owner_id', session.user.id);
        else result = await supabase.from('entries').insert({ ...operation.entry, owner_id: session.user.id });
        if (result.error) throw result.error;
        setDatabaseStatus('connected');
      } catch (error) {
        setDatabaseStatus('unavailable');
        setNotice(error instanceof Error ? `Saved here, but cloud sync failed: ${error.message}` : 'Saved here, but cloud sync failed.');
      }
    }
    setTimeout(() => setNotice(''), 3200);
  };

  const authRedirect = () => Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'tobedone://auth/callback';
  const submitAuth = async () => {
    if (!supabase) { setAuthMessage('Add your Supabase URL and anon key to .env, then restart the app.'); return; }
    setAuthMessage('');
    if (!authEmail.trim()) { setAuthMessage('Enter your email address.'); return; }
    if ((authMode === 'signup' || authMode === 'updatePassword') && authPassword.length < 8) { setAuthMessage('Use a password with at least 8 characters.'); return; }
    if ((authMode === 'signup' || authMode === 'updatePassword') && authPassword !== authConfirm) { setAuthMessage('Those passwords do not match.'); return; }
    setAuthBusy(true);
    try {
      if (authMode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email: authEmail.trim(), password: authPassword, options: { emailRedirectTo: authRedirect() } });
        if (error) throw error;
        if (data.session) setAuthMessage('Your account is ready.');
        else setAuthMessage('Check your email to confirm your account, then sign in.');
      } else if (authMode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email: authEmail.trim(), password: authPassword });
        if (error) throw error;
      } else if (authMode === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(authEmail.trim(), { redirectTo: authRedirect() });
        if (error) throw error;
        setAuthMessage('If an account exists for that email, a password reset link is on its way.');
      } else {
        const { error } = await supabase.auth.updateUser({ password: authPassword });
        if (error) throw error;
        setAuthMessage('Password updated. You are signed in.');
        setAuthMode('signin'); setAuthPassword(''); setAuthConfirm('');
      }
    } catch (error) { setAuthMessage(error instanceof Error ? error.message : 'Authentication failed. Please try again.'); }
    finally { setAuthBusy(false); }
  };
  const visible = useMemo(() => items.filter(x => {
    const matches = filter === 'All items' || (filter === 'Work' && x.kind === 'work') || (filter === 'To buy' && x.kind === 'purchase') || (filter === 'Completed' && x.completed);
    return matches && x.title.toLowerCase().includes(query.toLowerCase());
  }), [items, filter, query]);
  const installApp = async () => {
    if (installPrompt) { await installPrompt.prompt(); setInstallPrompt(null); return; }
    if (typeof window !== 'undefined') {
      const ios = /iphone|ipad|ipod/i.test(window.navigator.userAgent);
      window.alert(ios ? 'In Safari, tap Share, then “Add to Home Screen”.' : 'Open your browser menu and choose “Install app” or “Add to Home screen”.');
    }
  };
  const openComposer = (nextKind: Kind = 'work') => { setKind(nextKind); setTitle(''); setDetail(''); setDue('Today'); setModal(true); };
  const addEntry = () => {
    if (!title.trim()) return;
    const entry: Entry = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, title: title.trim(), kind, completed: false, created_at: new Date().toISOString(), ...(kind === 'work' ? { due } : { amount: detail.trim() || 'Personal' }), ...(kind === 'work' && detail.trim() ? { note: detail.trim() } : {}) };
    void persist([entry, ...items], { type: 'insert', entry }); setModal(false);
  };
  const toggle = (entry: Entry) => { const updated = { ...entry, completed: !entry.completed }; void persist(items.map(x => x.id === entry.id ? updated : x), { type: 'update', entry: updated }); };
  const remove = (entry: Entry) => void persist(items.filter(x => x.id !== entry.id), { type: 'delete', entry });
  const workCount = items.filter(x => x.kind === 'work' && !x.completed).length;
  const buyCount = items.filter(x => x.kind === 'purchase' && !x.completed).length;

  if (!authReady) return <View style={authStyles.loading}><ActivityIndicator size="large" color="#56745e" /><Text style={authStyles.loadingText}>Checking your account…</Text></View>;
  if (supabase && (!session || authMode === 'updatePassword')) return <ScrollView style={authStyles.page} contentContainerStyle={authStyles.pageContent} keyboardShouldPersistTaps="handled"><View style={authStyles.card}><View style={authStyles.mark}><Ionicons name="checkmark" size={24} color="#fff" /></View><Text style={authStyles.brand}>to be done</Text><Text style={authStyles.title}>{authMode === 'signup' ? 'Make room for what matters.' : authMode === 'forgot' ? 'Reset your password.' : authMode === 'updatePassword' ? 'Choose a new password.' : 'Welcome back.'}</Text><Text style={authStyles.subtitle}>{authMode === 'signup' ? 'Create your account to keep your list in sync.' : authMode === 'forgot' ? 'We’ll send a secure reset link to your email.' : authMode === 'updatePassword' ? 'Use at least 8 characters for your new password.' : 'Sign in to see your personal list.'}</Text>
    {authMode !== 'updatePassword' && <><Text style={authStyles.label}>EMAIL ADDRESS</Text><TextInput value={authEmail} onChangeText={setAuthEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" placeholder="you@example.com" placeholderTextColor="#a3aaa4" style={authStyles.input} /></>}
    {authMode !== 'forgot' && <><Text style={authStyles.label}>{authMode === 'updatePassword' ? 'NEW PASSWORD' : 'PASSWORD'}</Text><TextInput value={authPassword} onChangeText={setAuthPassword} secureTextEntry autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'} placeholder="At least 8 characters" placeholderTextColor="#a3aaa4" style={authStyles.input} /></>}
    {(authMode === 'signup' || authMode === 'updatePassword') && <><Text style={authStyles.label}>CONFIRM PASSWORD</Text><TextInput value={authConfirm} onChangeText={setAuthConfirm} secureTextEntry placeholder="Enter your password again" placeholderTextColor="#a3aaa4" style={authStyles.input} onSubmitEditing={submitAuth} /></>}
    {!!authMessage && <Text style={authStyles.message}>{authMessage}</Text>}
    <Pressable disabled={authBusy} onPress={submitAuth} style={[authStyles.primary, authBusy && { opacity: 0.65 }]}>{authBusy ? <ActivityIndicator color="#fff" /> : <Text style={authStyles.primaryText}>{authMode === 'signup' ? 'Create account' : authMode === 'forgot' ? 'Send reset link' : authMode === 'updatePassword' ? 'Update password' : 'Sign in'}</Text>}</Pressable>
    {authMode === 'signin' && <Pressable onPress={() => { setAuthMode('forgot'); setAuthMessage(''); }}><Text style={authStyles.link}>Forgot password?</Text></Pressable>}
    {authMode !== 'updatePassword' && <Pressable onPress={() => { setAuthMode(authMode === 'signup' ? 'signin' : 'signup'); setAuthMessage(''); }}><Text style={authStyles.switch}>{authMode === 'signup' ? 'Already have an account? ' : 'New here? '}<Text style={authStyles.linkInline}>{authMode === 'signup' ? 'Sign in' : 'Create an account'}</Text></Text></Pressable>}
    {authMode === 'forgot' && <Pressable onPress={() => { setAuthMode('signin'); setAuthMessage(''); }}><Text style={authStyles.link}>Back to sign in</Text></Pressable>}
  </View><Text style={authStyles.foot}>Your list is private to your account.</Text>{phone && Platform.OS === 'web' && !installed && <Pressable onPress={() => { void installApp(); }} style={authStyles.installLink}><Ionicons name="phone-portrait-outline" size={15} color="#55745e" /><Text style={authStyles.installLinkText}>Add the app to your home screen</Text></Pressable>}</ScrollView>;

  return <View style={styles.app}>
    <ExpoStatusBar style="dark" />
    <View style={[styles.shell, wide && styles.shellWide]}>
      {wide && <View style={styles.sidebar}>
        <View style={styles.brand}><View style={styles.brandIcon}><Ionicons name="checkmark" size={21} color="#fff" /></View><Text style={styles.brandName}>to be done</Text></View>
        <Text style={styles.sideLabel}>WORKSPACE</Text>
        <SideNav icon="grid-outline" label="Overview" active />
        <SideNav icon="briefcase-outline" label="Work" count={workCount} onPress={() => setFilter('Work')} />
        <SideNav icon="bag-handle-outline" label="To buy" count={buyCount} onPress={() => setFilter('To buy')} />
        <SideNav icon="checkmark-done-outline" label="Completed" onPress={() => setFilter('Completed')} />
        <View style={styles.sidebarBottom}><View style={styles.avatar}><Text style={styles.avatarText}>{session?.user.email?.[0]?.toUpperCase() || 'Y'}</Text></View><View style={{ flex: 1, minWidth: 0 }}><Text style={styles.profileName} numberOfLines={1}>{session?.user.email || 'Your space'}</Text><Text style={styles.profileCaption}>Personal workspace</Text></View></View>
      </View>}
      <View style={styles.main}>
        <View style={[styles.topbar, phone && styles.topbarPhone, tinyPhone && styles.topbarTiny]}><View style={styles.mobileBrand}>{!wide && <><View style={[styles.brandIcon, phone && styles.brandIconPhone]}><Ionicons name="checkmark" size={18} color="#fff" /></View><Text style={[styles.brandName, phone && styles.brandNamePhone]}>to be done</Text></>}</View><View style={[styles.topRight, phone && styles.topRightPhone]}>{!tinyPhone && <View style={styles.syncPill}><View style={[styles.syncDot, { backgroundColor: databaseStatus === 'connected' ? '#6b9673' : databaseStatus === 'unavailable' ? '#bd7f5d' : '#c5a75f' }]} /><Text style={styles.syncText}>{databaseStatus === 'connected' ? 'Synced' : databaseStatus === 'unavailable' ? 'Offline' : databaseStatus === 'local' ? 'On device' : 'Connecting'}</Text></View>}{wide && <View style={styles.datePill}><Ionicons name="calendar-clear-outline" size={15} color="#737b74" /><Text style={styles.dateText}>{new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</Text></View>}<Pressable style={[styles.addTop, phone && styles.addTopPhone]} onPress={() => openComposer()}><Ionicons name="add" size={19} color="#fff" />{!tinyPhone && <Text style={styles.addTopText}>New item</Text>}</Pressable>{!!session && <Pressable accessibilityRole="button" accessibilityLabel="Sign out" onPress={() => { void supabase?.auth.signOut(); }} style={styles.signOut}><Ionicons name="log-out-outline" size={18} color="#78817a" /></Pressable>}</View></View>
        <ScrollView contentContainerStyle={[styles.content, !wide && styles.contentMobile]} showsVerticalScrollIndicator={false}>
          <View style={styles.eyebrow}><View style={styles.liveDot} /><Text style={styles.eyebrowText}>YOUR PERSONAL DASHBOARD</Text></View>
          {phone && Platform.OS === 'web' && !installed && <Pressable onPress={() => { void installApp(); }} style={styles.installBanner}><View style={styles.installIcon}><Ionicons name="phone-portrait-outline" size={17} color="#54725c" /></View><View style={styles.installCopy}><Text style={styles.installTitle}>Use it like an app</Text><Text style={styles.installCaption}>Add To Be Done to your home screen</Text></View><Text style={styles.installAction}>Install</Text></Pressable>}
          <Text style={[styles.heading, phone && styles.headingPhone]}>A little more{ '\n' }<Text style={styles.headingAccent}>organized.</Text></Text>
          <Text style={styles.subtitle}>Keep the things you need to do, and the things you need to get, all in one place.</Text>
          <ScrollView horizontal={phone} showsHorizontalScrollIndicator={false} style={phone ? styles.statsScroll : undefined} contentContainerStyle={[styles.statsRow, phone && styles.statsRowPhone]}>
            <StatCard compact={phone} label="UP NEXT" value={`${workCount}`} caption="things to do" icon="sunny-outline" tint="#f5f1e8" iconColor="#a68138" />
            <StatCard compact={phone} label="ON YOUR LIST" value={`${buyCount}`} caption="things to get" icon="bag-handle-outline" tint="#eef3f0" iconColor="#668477" />
            <StatCard compact={phone} label="ALL CAUGHT UP" value={`${items.filter(x => x.completed).length}`} caption="already done" icon="checkmark-circle-outline" tint="#f0eef5" iconColor="#82719a" />
          </ScrollView>
          <View style={[styles.quickRow, phone && styles.quickRowPhone]}>
            <Pressable onPress={() => openComposer('work')} style={({ pressed }) => [styles.quickCard, pressed && styles.pressed]}><View style={[styles.quickIcon, { backgroundColor: '#edf2ee' }]}><Ionicons name="briefcase-outline" size={21} color="#5b7765" /></View><View style={styles.quickText}><Text style={styles.quickTitle}>Add something to do</Text><Text style={styles.quickCaption}>A task, errand, or reminder</Text></View><Ionicons name="arrow-forward" size={18} color="#7e8c82" /></Pressable>
            <Pressable onPress={() => openComposer('purchase')} style={({ pressed }) => [styles.quickCard, pressed && styles.pressed]}><View style={[styles.quickIcon, { backgroundColor: '#f5f0e9' }]}><Ionicons name="bag-handle-outline" size={21} color="#a17e50" /></View><View style={styles.quickText}><Text style={styles.quickTitle}>Add something to buy</Text><Text style={styles.quickCaption}>Keep track of what you need</Text></View><Ionicons name="arrow-forward" size={18} color="#8f877b" /></Pressable>
          </View>
          <View style={[styles.listHead, phone && styles.listHeadPhone]}><View><Text style={styles.sectionTitle}>Your list</Text><Text style={styles.sectionCaption}>{visible.length} {visible.length === 1 ? 'item' : 'items'} to keep in view</Text></View><View style={[styles.search, phone && styles.searchPhone]}><Ionicons name="search" size={16} color="#929b93" /><TextInput value={query} onChangeText={setQuery} placeholder="Find an item" placeholderTextColor="#9da39e" style={styles.searchInput} /></View></View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>{filters.map(f => <Pressable key={f} onPress={() => setFilter(f)} style={[styles.filterChip, filter === f && styles.filterActive]}><Text style={[styles.filterText, filter === f && styles.filterTextActive]}>{f}</Text>{f === 'All items' && <Text style={[styles.filterCount, filter === f && styles.filterTextActive]}>{items.length}</Text>}</Pressable>)}</ScrollView>
          <View style={styles.listCard}>{loading ? <View style={styles.empty}><ActivityIndicator color="#54735f" /><Text style={styles.emptyText}>Getting your list ready…</Text></View> : visible.length ? visible.map((item, index) => <EntryRow key={item.id} entry={item} last={index === visible.length - 1} compact={phone} onToggle={() => toggle(item)} onRemove={() => remove(item)} />) : <View style={styles.empty}><View style={styles.emptyIcon}><Ionicons name="leaf-outline" size={21} color="#65816e" /></View><Text style={styles.emptyTitle}>{query ? 'Nothing found' : 'A little breathing room'}</Text><Text style={styles.emptyText}>{query ? 'Try another search.' : 'Add your first task or purchase above.'}</Text></View>}</View>
          <Text style={styles.footer}>A clear mind starts with a clear list.</Text>
        </ScrollView>
      </View>
    </View>
    {!wide && <View style={[styles.bottomNav, phone && styles.bottomNavPhone]}><BottomItem icon="grid" label="Overview" active={filter === 'All items'} onPress={() => setFilter('All items')} /><BottomItem icon="briefcase-outline" label="Work" active={filter === 'Work'} onPress={() => setFilter('Work')} /><BottomItem icon="bag-handle-outline" label="To buy" active={filter === 'To buy'} onPress={() => setFilter('To buy')} /><BottomItem icon="checkmark-done-outline" label="Done" active={filter === 'Completed'} onPress={() => setFilter('Completed')} /></View>}
    {!!notice && <View style={styles.toast}><Ionicons name="cloud-offline-outline" size={16} color="#fff" /><Text style={styles.toastText}>{notice}</Text></View>}
    {modal && <View style={styles.overlay}><Pressable style={styles.scrim} onPress={() => setModal(false)} /><View style={styles.dialog}><View style={styles.dialogTop}><View><Text style={styles.dialogEyebrow}>MAKE A NOTE</Text><Text style={styles.dialogTitle}>{kind === 'work' ? 'Add something to do' : 'Add something to buy'}</Text></View><Pressable onPress={() => setModal(false)} style={styles.close}><Ionicons name="close" size={20} color="#67716a" /></Pressable></View>
      <View style={styles.kindSwitch}>{(['work', 'purchase'] as Kind[]).map(k => <Pressable key={k} onPress={() => setKind(k)} style={[styles.kindChoice, kind === k && styles.kindChosen]}><Ionicons name={k === 'work' ? 'briefcase-outline' : 'bag-handle-outline'} size={16} color={kind === k ? '#45644f' : '#899089'} /><Text style={[styles.kindLabel, kind === k && styles.kindLabelChosen]}>{k === 'work' ? 'To do' : 'To buy'}</Text></Pressable>)}</View>
      <Text style={styles.inputLabel}>{kind === 'work' ? 'WHAT NEEDS DOING?' : 'WHAT DO YOU NEED?'}</Text><TextInput autoFocus value={title} onChangeText={setTitle} placeholder={kind === 'work' ? 'e.g. Send the project proposal' : 'e.g. Fresh flowers'} placeholderTextColor="#a3aaa4" style={styles.field} onSubmitEditing={addEntry} />
      <Text style={styles.inputLabel}>{kind === 'work' ? 'A LITTLE MORE CONTEXT' : 'CATEGORY'}</Text><TextInput value={detail} onChangeText={setDetail} placeholder={kind === 'work' ? 'Add a note (optional)' : 'e.g. Home, groceries, office'} placeholderTextColor="#a3aaa4" style={styles.field} />
      {kind === 'work' && <><Text style={styles.inputLabel}>WHEN?</Text><View style={styles.dueRow}>{['Today', 'Tomorrow', 'Whenever'].map(d => <Pressable key={d} onPress={() => setDue(d)} style={[styles.dueChip, due === d && styles.dueSelected]}><Text style={[styles.dueText, due === d && styles.dueTextSelected]}>{d}</Text></Pressable>)}</View></>}
      <Pressable onPress={addEntry} style={({ pressed }) => [styles.submit, pressed && styles.pressed]}><Text style={styles.submitText}>Add to my list</Text><Ionicons name="arrow-forward" size={17} color="#fff" /></Pressable>
    </View></View>}
  </View>;
}

function SideNav({ icon, label, active, count, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; active?: boolean; count?: number; onPress?: () => void }) { return <Pressable onPress={onPress} style={[styles.sideNav, active && styles.sideNavActive]}><Ionicons name={icon} size={18} color={active ? '#4f705c' : '#828a84'} /><Text style={[styles.sideNavText, active && styles.sideNavTextActive]}>{label}</Text>{!!count && <Text style={styles.sideCount}>{count}</Text>}</Pressable>; }
function BottomItem({ icon, label, active, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; active?: boolean; onPress: () => void }) { return <Pressable onPress={onPress} style={styles.bottomItem}><Ionicons name={icon} size={20} color={active ? '#526f5c' : '#909890'} /><Text style={[styles.bottomLabel, active && styles.bottomLabelActive]}>{label}</Text></Pressable>; }
function StatCard({ label, value, caption, icon, tint, iconColor, compact }: { label: string; value: string; caption: string; icon: keyof typeof Ionicons.glyphMap; tint: string; iconColor: string; compact?: boolean }) { return <View style={[styles.statCard, compact && styles.statCardPhone]}><View style={styles.statTop}><Text style={styles.statLabel}>{label}</Text><View style={[styles.statIcon, { backgroundColor: tint }]}><Ionicons name={icon} size={16} color={iconColor} /></View></View><Text style={styles.statValue}>{value}</Text><Text style={styles.statCaption}>{caption}</Text></View>; }
function EntryRow({ entry, last, onToggle, onRemove, compact }: { entry: Entry; last: boolean; onToggle: () => void; onRemove: () => void; compact?: boolean }) { return <View style={[styles.entryRow, compact && styles.entryRowPhone, last && styles.entryLast]}><Pressable onPress={onToggle} style={[styles.checkbox, entry.completed && styles.checked]}>{entry.completed && <Ionicons name="checkmark" size={14} color="#fff" />}</Pressable><View style={styles.entryBody}><View style={styles.entryTitleRow}><Text style={[styles.entryTitle, entry.completed && styles.entryDone]} numberOfLines={1}>{entry.title}</Text><View style={[styles.tag, entry.kind === 'work' ? styles.workTag : styles.buyTag]}><Text style={[styles.tagText, entry.kind === 'work' ? styles.workTagText : styles.buyTagText]}>{entry.kind === 'work' ? 'TO DO' : 'TO BUY'}</Text></View></View>{!!(entry.note || entry.amount) && <Text style={styles.entryNote} numberOfLines={1}>{entry.note || entry.amount}</Text>}</View><Text style={[styles.entryWhen, compact && styles.entryWhenPhone]}>{entry.kind === 'work' ? entry.due : entry.amount}</Text><Pressable onPress={onRemove} hitSlop={10} style={styles.deleteButton}><Ionicons name="trash-outline" size={16} color="#b4bbb5" /></Pressable></View>; }

const styles = StyleSheet.create({
  "app": {
    "flex": 1,
    "backgroundColor": "#f7f8f6",
    "minHeight": "100vh" as any
  },
  "shell": {
    "flex": 1,
    "flexDirection": "row"
  },
  "shellWide": {
    "maxWidth": 1440,
    "alignSelf": "center",
    "width": "100%"
  },
  "sidebar": {
    "width": 246,
    "backgroundColor": "#fff",
    "borderRightWidth": 1,
    "borderRightColor": "#ecefeb",
    "paddingHorizontal": 22,
    "paddingTop": 34,
    "paddingBottom": 18
  },
  "brand": {
    "flexDirection": "row",
    "alignItems": "center",
    "gap": 10,
    "marginBottom": 54
  },
  "brandIcon": {
    "width": 32,
    "height": 32,
    "borderRadius": 11,
    "backgroundColor": "#58745f",
    "alignItems": "center",
    "justifyContent": "center"
  },
  "brandName": {
    "fontSize": 18,
    "fontWeight": "700",
    "letterSpacing": -0.8,
    "color": "#26322b"
  },
  "sideLabel": {
    "color": "#a0a7a1",
    "fontSize": 10,
    "fontWeight": "700",
    "letterSpacing": 1.5,
    "marginBottom": 12,
    "marginLeft": 8
  },
  "sideNav": {
    "height": 45,
    "borderRadius": 10,
    "paddingHorizontal": 11,
    "flexDirection": "row",
    "alignItems": "center",
    "gap": 12,
    "marginBottom": 4
  },
  "sideNavActive": {
    "backgroundColor": "#eff4f0"
  },
  "sideNavText": {
    "color": "#6f7771",
    "fontSize": 13,
    "fontWeight": "500"
  },
  "sideNavTextActive": {
    "color": "#42614b",
    "fontWeight": "600"
  },
  "sideCount": {
    "marginLeft": "auto",
    "fontSize": 12,
    "color": "#8c948e"
  },
  "sidebarBottom": {
    "marginTop": "auto",
    "paddingTop": 18,
    "borderTopWidth": 1,
    "borderColor": "#edf0ed",
    "flexDirection": "row",
    "alignItems": "center",
    "gap": 10
  },
  "avatar": {
    "width": 34,
    "height": 34,
    "borderRadius": 12,
    "backgroundColor": "#e9eee8",
    "alignItems": "center",
    "justifyContent": "center"
  },
  "avatarText": {
    "color": "#55705b",
    "fontWeight": "700"
  },
  "profileName": {
    "color": "#343e37",
    "fontSize": 12,
    "fontWeight": "600"
  },
  "profileCaption": {
    "color": "#969e98",
    "fontSize": 10,
    "marginTop": 3
  },
  "main": {
    "flex": 1,
    "minWidth": 0
  },
  "topbar": {
    "height": 72,
    "borderBottomWidth": 1,
    "borderColor": "#eaede9",
    "paddingHorizontal": 36,
    "flexDirection": "row",
    "alignItems": "center",
    "justifyContent": "space-between",
    "backgroundColor": "#fff"
  },
  "topbarPhone": { "height": 62, "paddingHorizontal": 16 },
  "topbarTiny": { "paddingHorizontal": 12 },
  "brandIconPhone": { "width": 30, "height": 30 },
  "brandNamePhone": { "fontSize": 16 },
  "topRightPhone": { "gap": 8 },
  "addTopPhone": { "paddingHorizontal": 10, "paddingVertical": 9 },
  "mobileBrand": {
    "flexDirection": "row",
    "alignItems": "center",
    "gap": 8
  },
  "topRight": {
    "marginLeft": "auto",
    "flexDirection": "row",
    "alignItems": "center",
    "gap": 15
  },
  "datePill": {
    "flexDirection": "row",
    "alignItems": "center",
    "gap": 7
  },
  "dateText": {
    "color": "#737b74",
    "fontSize": 12
  },
  "addTop": {
    "flexDirection": "row",
    "alignItems": "center",
    "gap": 5,
    "backgroundColor": "#56745e",
    "paddingVertical": 9,
    "paddingHorizontal": 13,
    "borderRadius": 9
  },
  "addTopText": {
    "color": "#fff",
    "fontSize": 12,
    "fontWeight": "600"
  },
  "content": {
    "width": "100%",
    "maxWidth": 990,
    "alignSelf": "center",
    "paddingHorizontal": 44,
    "paddingTop": 48,
    "paddingBottom": 70
  },
  "contentMobile": {
    "paddingHorizontal": 22,
    "paddingTop": 32,
    "paddingBottom": 42
  },
  "headingPhone": { "fontSize": 37, "lineHeight": 40, "letterSpacing": -1.4, "marginTop": 13 },
  "installBanner": { "flexDirection": "row", "alignItems": "center", "gap": 10, "marginTop": 18, "padding": 12,
    "backgroundColor": "#fff", "borderRadius": 12, "borderWidth": 1, "borderColor": "#e7ece7" },
  "installIcon": { "width": 34, "height": 34, "borderRadius": 10, "backgroundColor": "#edf3ee", "alignItems": "center", "justifyContent": "center" },
  "installCopy": { "flex": 1, "minWidth": 0 },
  "installTitle": { "fontSize": 12, "fontWeight": "600", "color": "#38463c" },
  "installCaption": { "fontSize": 10, "color": "#89938b", "marginTop": 3 },
  "installAction": { "fontSize": 11, "fontWeight": "700", "color": "#55745e" },
  "eyebrow": {
    "flexDirection": "row",
    "alignItems": "center",
    "gap": 8
  },
  "liveDot": {
    "width": 7,
    "height": 7,
    "borderRadius": 5,
    "backgroundColor": "#8aa48d"
  },
  "eyebrowText": {
    "color": "#758178",
    "fontSize": 10,
    "letterSpacing": 1.5,
    "fontWeight": "700"
  },
  "heading": {
    "fontSize": 43,
    "lineHeight": 47,
    "letterSpacing": -1.8,
    "fontWeight": "600",
    "color": "#28352d",
    "marginTop": 15
  },
  "headingAccent": {
    "color": "#77917c"
  },
  "subtitle": {
    "marginTop": 13,
    "color": "#7d857e",
    "fontSize": 13,
    "lineHeight": 21,
    "maxWidth": 435
  },
  "statsRow": {
    "flexDirection": "row",
    "gap": 13,
    "marginTop": 30
  },
  "statsScroll": { "marginTop": 26, "overflow": "visible" },
  "statsRowPhone": { "marginTop": 0, "paddingRight": 8, "gap": 10 },
  "statCard": {
    "flex": 1,
    "minWidth": 0,
    "backgroundColor": "#fff",
    "borderRadius": 13,
    "padding": 16,
    "borderWidth": 1,
    "borderColor": "#ecefeb"
  },
  "statCardPhone": { "width": 154, "flexGrow": 0, "flexShrink": 0, "padding": 13 },
  "statTop": {
    "flexDirection": "row",
    "justifyContent": "space-between",
    "alignItems": "center"
  },
  "statLabel": {
    "color": "#919992",
    "fontSize": 9,
    "fontWeight": "700",
    "letterSpacing": 1
  },
  "statIcon": {
    "width": 29,
    "height": 29,
    "borderRadius": 9,
    "alignItems": "center",
    "justifyContent": "center"
  },
  "statValue": {
    "color": "#2f3b33",
    "fontWeight": "600",
    "fontSize": 25,
    "marginTop": 12
  },
  "statCaption": {
    "color": "#929a94",
    "fontSize": 11,
    "marginTop": 2
  },
  "quickRow": {
    "flexDirection": "row",
    "gap": 13,
    "marginTop": 15
  },
  "quickRowPhone": { "flexDirection": "column", "gap": 9, "marginTop": 12 },
  "quickCard": {
    "flex": 1,
    "minWidth": 0,
    "minHeight": 74,
    "backgroundColor": "#fff",
    "borderWidth": 1,
    "borderColor": "#ecefeb",
    "borderRadius": 13,
    "paddingHorizontal": 14,
    "flexDirection": "row",
    "alignItems": "center",
    "gap": 11
  },
  "quickIcon": {
    "width": 38,
    "height": 38,
    "borderRadius": 12,
    "alignItems": "center",
    "justifyContent": "center"
  },
  "quickText": {
    "flex": 1,
    "minWidth": 0
  },
  "quickTitle": {
    "color": "#38433b",
    "fontSize": 12,
    "fontWeight": "600"
  },
  "quickCaption": {
    "color": "#949b95",
    "fontSize": 10,
    "marginTop": 4
  },
  "pressed": {
    "opacity": 0.72
  },
  "listHead": {
    "marginTop": 37,
    "flexDirection": "row",
    "alignItems": "center",
    "justifyContent": "space-between"
  },
  "listHeadPhone": { "flexDirection": "column", "alignItems": "stretch", "gap": 12, "marginTop": 28 },
  "sectionTitle": {
    "color": "#303c34",
    "fontSize": 18,
    "fontWeight": "600",
    "letterSpacing": -0.4
  },
  "sectionCaption": {
    "color": "#929a94",
    "fontSize": 11,
    "marginTop": 4
  },
  "search": {
    "height": 35,
    "width": 160,
    "borderRadius": 8,
    "backgroundColor": "#fff",
    "borderWidth": 1,
    "borderColor": "#e9ede9",
    "flexDirection": "row",
    "alignItems": "center",
    "paddingHorizontal": 10,
    "gap": 7
  },
  "searchPhone": { "width": "100%", "height": 40 },
  "searchInput": {
    "flex": 1,
    "minWidth": 0,
    "fontSize": 11,
    "color": "#39433c",
    "paddingVertical": 0
  },
  "filterRow": {
    "gap": 8,
    "marginTop": 18,
    "marginBottom": 11
  },
  "filterChip": {
    "height": 31,
    "flexDirection": "row",
    "alignItems": "center",
    "gap": 7,
    "borderRadius": 8,
    "paddingHorizontal": 11,
    "backgroundColor": "transparent"
  },
  "filterActive": {
    "backgroundColor": "#eaf0eb"
  },
  "filterText": {
    "fontSize": 11,
    "color": "#7c857e",
    "fontWeight": "500"
  },
  "filterTextActive": {
    "color": "#4d6b56",
    "fontWeight": "600"
  },
  "filterCount": {
    "color": "#89938b",
    "fontSize": 10
  },
  "listCard": {
    "backgroundColor": "#fff",
    "borderWidth": 1,
    "borderColor": "#e9ede9",
    "borderRadius": 13,
    "paddingHorizontal": 16
  },
  "entryRow": {
    "minHeight": 69,
    "flexDirection": "row",
    "alignItems": "center",
    "borderBottomWidth": 1,
    "borderColor": "#f0f2ef",
    "gap": 12
  },
  "entryRowPhone": { "gap": 8, "minHeight": 64 },
  "entryLast": {
    "borderBottomWidth": 0
  },
  "checkbox": {
    "width": 18,
    "height": 18,
    "borderRadius": 6,
    "borderWidth": 1.5,
    "borderColor": "#cbd2cc",
    "alignItems": "center",
    "justifyContent": "center"
  },
  "checked": {
    "backgroundColor": "#77927d",
    "borderColor": "#77927d"
  },
  "entryBody": {
    "flex": 1,
    "minWidth": 0
  },
  "entryTitleRow": {
    "flexDirection": "row",
    "alignItems": "center",
    "gap": 8
  },
  "entryTitle": {
    "color": "#3b463e",
    "fontSize": 12,
    "fontWeight": "500",
    "flexShrink": 1
  },
  "entryDone": {
    "textDecorationLine": "line-through",
    "color": "#9ba29c"
  },
  "tag": {
    "borderRadius": 5,
    "paddingVertical": 3,
    "paddingHorizontal": 6
  },
  "workTag": {
    "backgroundColor": "#edf2ee"
  },
  "buyTag": {
    "backgroundColor": "#f5f0e8"
  },
  "tagText": {
    "fontSize": 8,
    "fontWeight": "700",
    "letterSpacing": 0.4
  },
  "workTagText": {
    "color": "#68816e"
  },
  "buyTagText": {
    "color": "#9a7c52"
  },
  "entryNote": {
    "fontSize": 10,
    "color": "#969e97",
    "marginTop": 5
  },
  "entryWhen": {
    "width": 72,
    "color": "#929a93",
    "fontSize": 10,
    "textAlign": "right"
  },
  "entryWhenPhone": { "width": 45, "fontSize": 9 },
  "deleteButton": {
    "padding": 4,
    "marginLeft": 3
  },
  "empty": {
    "minHeight": 175,
    "alignItems": "center",
    "justifyContent": "center"
  },
  "emptyIcon": {
    "width": 40,
    "height": 40,
    "borderRadius": 14,
    "backgroundColor": "#edf3ee",
    "alignItems": "center",
    "justifyContent": "center",
    "marginBottom": 10
  },
  "emptyTitle": {
    "color": "#48544b",
    "fontSize": 13,
    "fontWeight": "600"
  },
  "emptyText": {
    "color": "#969e97",
    "fontSize": 11,
    "marginTop": 6
  },
  "footer": {
    "textAlign": "center",
    "color": "#a3aaa4",
    "fontSize": 10,
    "marginTop": 24
  },
  "bottomNav": {
    "height": 64,
    "paddingBottom": 0,
    "borderTopWidth": 1,
    "borderColor": "#e9ede9",
    "backgroundColor": "#fff",
    "flexDirection": "row",
    "justifyContent": "space-around",
    "alignItems": "center"
  },
  "bottomNavPhone": { "height": 68, "paddingBottom": 5 },
  "bottomItem": {
    "flex": 1,
    "alignItems": "center",
    "gap": 3
  },
  "bottomLabel": {
    "fontSize": 9,
    "color": "#969e97"
  },
  "bottomLabelActive": {
    "color": "#526f5c",
    "fontWeight": "600"
  },
  "overlay": {
    "position": "absolute",
    "left": 0,
    "right": 0,
    "top": 0,
    "bottom": 0,
    "justifyContent": "center",
    "alignItems": "center",
    "padding": 20
  },
  "scrim": {
    "position": "absolute",
    "left": 0,
    "right": 0,
    "top": 0,
    "bottom": 0,
    "backgroundColor": "rgba(27,37,30,0.30)"
  },
  "dialog": {
    "width": "100%",
    "maxWidth": 470,
    "backgroundColor": "#fff",
    "borderRadius": 18,
    "padding": 24,
    "shadowColor": "#15241a",
    "shadowOpacity": 0.16,
    "shadowRadius": 30,
    "elevation": 10
  },
  "dialogTop": {
    "flexDirection": "row",
    "alignItems": "center",
    "justifyContent": "space-between",
    "marginBottom": 20
  },
  "dialogEyebrow": {
    "color": "#89958b",
    "fontSize": 9,
    "letterSpacing": 1.4,
    "fontWeight": "700"
  },
  "dialogTitle": {
    "color": "#2e3b32",
    "fontSize": 21,
    "fontWeight": "600",
    "letterSpacing": -0.5,
    "marginTop": 5
  },
  "close": {
    "width": 34,
    "height": 34,
    "borderRadius": 10,
    "backgroundColor": "#f4f6f3",
    "alignItems": "center",
    "justifyContent": "center"
  },
  "kindSwitch": {
    "flexDirection": "row",
    "backgroundColor": "#f5f7f4",
    "borderRadius": 10,
    "padding": 4,
    "marginBottom": 20
  },
  "kindChoice": {
    "flex": 1,
    "height": 36,
    "borderRadius": 7,
    "flexDirection": "row",
    "gap": 7,
    "alignItems": "center",
    "justifyContent": "center"
  },
  "kindChosen": {
    "backgroundColor": "#fff",
    "shadowColor": "#202820",
    "shadowOpacity": 0.07,
    "shadowRadius": 4,
    "elevation": 1
  },
  "kindLabel": {
    "color": "#879087",
    "fontSize": 11,
    "fontWeight": "500"
  },
  "kindLabelChosen": {
    "color": "#496750",
    "fontWeight": "600"
  },
  "inputLabel": {
    "color": "#818b83",
    "fontSize": 9,
    "fontWeight": "700",
    "letterSpacing": 1,
    "marginBottom": 7,
    "marginTop": 12
  },
  "field": {
    "height": 43,
    "borderRadius": 9,
    "borderWidth": 1,
    "borderColor": "#e7ebe7",
    "paddingHorizontal": 12,
    "color": "#374239",
    "fontSize": 12,
    "outlineStyle": "none" as any
  },
  "dueRow": {
    "flexDirection": "row",
    "gap": 8
  },
  "dueChip": {
    "borderWidth": 1,
    "borderColor": "#e6eae6",
    "borderRadius": 7,
    "paddingHorizontal": 12,
    "paddingVertical": 8
  },
  "dueSelected": {
    "backgroundColor": "#edf3ee",
    "borderColor": "#cbd9cd"
  },
  "dueText": {
    "color": "#828b83",
    "fontSize": 10
  },
  "dueTextSelected": {
    "color": "#52705a",
    "fontWeight": "600"
  },
  "submit": {
    "height": 44,
    "borderRadius": 9,
    "backgroundColor": "#56745e",
    "flexDirection": "row",
    "alignItems": "center",
    "justifyContent": "center",
    "gap": 9,
    "marginTop": 22
  },
  "submitText": {
    "color": "#fff",
    "fontWeight": "600",
    "fontSize": 12
  },
  "toast": {
    "position": "absolute",
    "bottom": 24,
    "alignSelf": "center",
    "flexDirection": "row",
    "gap": 8,
    "alignItems": "center",
    "backgroundColor": "#39473d",
    "borderRadius": 10,
    "paddingVertical": 11,
    "paddingHorizontal": 15
  },
  "toastText": {
    "color": "#fff",
    "fontSize": 11
  },
  "syncPill": {
    "flexDirection": "row",
    "alignItems": "center",
    "gap": 6
  },
  "syncDot": {
    "width": 7,
    "height": 7,
    "borderRadius": 5
  },
  "syncText": {
    "color": "#808a82",
    "fontSize": 10
  },
  "signOut": {
    "width": 32,
    "height": 32,
    "borderRadius": 9,
    "backgroundColor": "#f1f4f1",
    "alignItems": "center",
    "justifyContent": "center"
  }
});

const authStyles = StyleSheet.create({
  loading: { flex: 1, minHeight: '100vh' as any, backgroundColor: '#f7f8f6', alignItems: 'center', justifyContent: 'center', gap: 12 },
  loadingText: { color: '#78827a', fontSize: 13 },
  page: { flex: 1, backgroundColor: '#f4f6f3' },
  pageContent: { minHeight: '100vh' as any, padding: 22, justifyContent: 'center', alignItems: 'center' },
  card: { width: '100%', maxWidth: 430, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e9ede9', borderRadius: 19, padding: 30, shadowColor: '#1d2b21', shadowOpacity: 0.06, shadowRadius: 24, elevation: 3 },
  mark: { width: 42, height: 42, backgroundColor: '#58745f', borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 13 },
  brand: { color: '#27342c', fontSize: 13, fontWeight: '700', letterSpacing: -0.2 },
  title: { color: '#2b382f', fontSize: 25, fontWeight: '700', letterSpacing: -0.7, marginTop: 24 },
  subtitle: { color: '#7d877f', fontSize: 12, lineHeight: 19, marginTop: 8, marginBottom: 18 },
  label: { color: '#818b83', fontSize: 9, fontWeight: '700', letterSpacing: 1, marginTop: 13, marginBottom: 7 },
  input: { height: 45, borderRadius: 9, borderWidth: 1, borderColor: '#e4e9e4', paddingHorizontal: 12, color: '#374239', fontSize: 12, ...(Platform.OS === 'web' ? { outlineStyle: 'none' as any } : {}) },
  message: { color: '#627669', fontSize: 11, lineHeight: 17, marginTop: 14 },
  primary: { minHeight: 45, borderRadius: 9, backgroundColor: '#56745e', alignItems: 'center', justifyContent: 'center', marginTop: 20 },
  primaryText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  link: { color: '#5a7862', fontSize: 11, fontWeight: '600', textAlign: 'center', marginTop: 15 },
  switch: { color: '#7f8981', fontSize: 11, textAlign: 'center', marginTop: 20 },
  linkInline: { color: '#55745e', fontWeight: '700' },
  foot: { color: '#9aa29b', fontSize: 10, marginTop: 17 },
  installLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginTop: 20, paddingVertical: 12 },
  installLinkText: { color: '#55745e', fontSize: 11, fontWeight: '600' }
});
