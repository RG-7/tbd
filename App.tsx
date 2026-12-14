import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Platform, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { createClient, Session, SupabaseClient } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import { applyOps, Entry, isPermanentError, Kind, newId, Op, parseEntries, parseOps, retryDelay } from './lib/entries';
import { color, radius, shadow } from './lib/theme';
import { FadeIn, Field, Notice, Press, Segmented, Sheet, Skeleton, Toast } from './components/ui';
import { Brand, DatabaseStatus, EmptyState, FloatingAdd, Hero, Sidebar, SectionHeader, SyncPill } from './components/Chrome';
import { EntryRow } from './components/EntryRow';
import { AuthMode, AuthScreen } from './components/AuthScreen';

type Filter = 'All items' | 'Work' | 'To buy' | 'Completed';

const STORAGE_KEY = 'tobedone.entries.v1';
const cacheKey = (userId: string) => `${STORAGE_KEY}.${userId}`;
const outboxKey = (userId: string) => `tobedone.outbox.v1.${userId}`;
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const appStorage = {
  getItem: async (key: string) => Platform.OS === 'web' && typeof window !== 'undefined' ? window.localStorage.getItem(key) : AsyncStorage.getItem(key),
  setItem: async (key: string, value: string) => { if (Platform.OS === 'web' && typeof window !== 'undefined') window.localStorage.setItem(key, value); else await AsyncStorage.setItem(key, value); },
  removeItem: async (key: string) => { if (Platform.OS === 'web' && typeof window !== 'undefined') window.localStorage.removeItem(key); else await AsyncStorage.removeItem(key); },
};
const supabase: SupabaseClient | null = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey, { auth: { storage: appStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: Platform.OS === 'web' } }) : null;
const filterOptions: { value: Filter; label: string }[] = [
  { value: 'All items', label: 'All' },
  { value: 'Work', label: 'To do' },
  { value: 'To buy', label: 'To buy' },
  { value: 'Completed', label: 'Done' },
];
const dueOptions = [
  { value: 'Today', label: 'Today' },
  { value: 'Tomorrow', label: 'Tomorrow' },
  { value: 'Whenever', label: 'Whenever' },
];
const errorDetail = (error: unknown) => (typeof (error as { message?: unknown } | null)?.message === 'string' ? (error as { message: string }).message : 'unknown error');

export default function App() {
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const phone = width < 560;
  const [items, setItems] = useState<Entry[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('All items');
  const [query, setQuery] = useState('');
  const [modal, setModal] = useState(false);
  const [kind, setKind] = useState<Kind>('work');
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [due, setDue] = useState('Today');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(!supabase);
  const [authMode, setAuthMode] = useState<AuthMode>('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirm, setAuthConfirm] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState('');
  const [databaseStatus, setDatabaseStatus] = useState<DatabaseStatus>(supabase ? 'checking' : 'local');
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [installed, setInstalled] = useState(false);

  // Sync state lives in refs so queued sync runs always read the latest snapshot and outbox.
  // serverRef: last list fetched from Supabase (or the whole local list when no backend is configured).
  // outboxRef: changes made on this device that the server has not confirmed yet, replayed in order.
  const serverRef = useRef<Entry[]>([]);
  const outboxRef = useRef<Op[]>([]);
  const userIdRef = useRef<string | null>(null);
  const statusRef = useRef<DatabaseStatus>(supabase ? 'checking' : 'local');
  const attemptRef = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const syncQueue = useRef<Promise<void>>(Promise.resolve());
  const userId = session?.user.id ?? null;

  const showNotice = (next: Notice) => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    setNotice(next);
    noticeTimer.current = setTimeout(() => setNotice(null), next.action ? 6000 : 3800);
  };
  const setStatus = (next: DatabaseStatus) => { statusRef.current = next; setDatabaseStatus(next); };
  const publish = () => {
    setItems(applyOps(serverRef.current, outboxRef.current));
    setPendingCount(outboxRef.current.length);
  };
  const saveOutbox = async (uid: string) => {
    try { await appStorage.setItem(outboxKey(uid), JSON.stringify(outboxRef.current)); }
    catch { showNotice({ message: 'Could not save changes on this device. Check your browser storage settings.', tone: 'error' }); }
  };
  const saveSnapshot = async (uid: string) => {
    await appStorage.setItem(cacheKey(uid), JSON.stringify(serverRef.current)).catch(() => {});
  };
  const cancelRetry = () => { if (retryTimer.current) { clearTimeout(retryTimer.current); retryTimer.current = undefined; } };
  const scheduleRetry = () => {
    if (retryTimer.current) return;
    const delay = retryDelay(attemptRef.current);
    attemptRef.current += 1;
    retryTimer.current = setTimeout(() => { retryTimer.current = undefined; void requestSync(); }, delay);
  };

  const sendOp = async (client: SupabaseClient, uid: string, op: Op) => {
    if (op.type === 'insert') {
      const { error } = await client.from('entries').upsert({ ...op.entry, owner_id: uid });
      if (error) throw error;
    } else if (op.type === 'update') {
      const { error } = await client.from('entries').update({ completed: op.completed }).eq('id', op.entryId).eq('owner_id', uid);
      if (error) throw error;
    } else {
      const { error } = await client.from('entries').delete().eq('id', op.entryId).eq('owner_id', uid);
      if (error) throw error;
    }
  };

  // Flushes the outbox in order, then refreshes the server snapshot. Runs one at a time (see requestSync).
  const runSync = async (uid: string) => {
    const client = supabase;
    if (!client || userIdRef.current !== uid) return;
    try {
      while (outboxRef.current.length > 0) {
        if (userIdRef.current !== uid) return;
        const op = outboxRef.current[0];
        let confirmed = true;
        try {
          await sendOp(client, uid, op);
        } catch (error) {
          if (!isPermanentError(error)) throw error;
          // The server will never accept this change, so drop it rather than block everything behind it.
          confirmed = false;
          showNotice({ message: `A change was rejected by the server and was not saved (${errorDetail(error)}).`, tone: 'error' });
        }
        if (userIdRef.current !== uid) return;
        outboxRef.current = outboxRef.current.slice(1);
        // Fold the confirmed change into the snapshot now, so it stays visible even if the next fetch fails.
        if (confirmed) serverRef.current = applyOps(serverRef.current, [op]);
        await saveOutbox(uid);
        await saveSnapshot(uid);
        publish();
      }
      const { data, error } = await client.from('entries').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      if (userIdRef.current !== uid) return;
      serverRef.current = (data ?? []) as Entry[];
      await saveSnapshot(uid);
      publish();
      attemptRef.current = 0;
      cancelRetry();
      setStatus('connected');
    } catch (error) {
      if (userIdRef.current !== uid) return;
      const wasUnavailable = statusRef.current === 'unavailable';
      setStatus('unavailable');
      if (!wasUnavailable) showNotice({ message: `Cloud sync is unavailable (${errorDetail(error)}). Changes stay on this device and will sync automatically.`, tone: 'error' });
      scheduleRetry();
    }
  };

  // Sync runs are chained so a fetch can never interleave with an outbox flush.
  const requestSync = () => {
    const uid = userIdRef.current;
    if (!supabase || !uid) return Promise.resolve();
    cancelRetry();
    syncQueue.current = syncQueue.current.then(() => runSync(uid)).catch(() => {});
    return syncQueue.current;
  };

  // Local-only mode (no Supabase configured): the device list is the source of truth.
  useEffect(() => {
    if (supabase) return;
    void appStorage.getItem(STORAGE_KEY)
      .then(saved => { serverRef.current = parseEntries(saved); publish(); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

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
    if (!supabase) return;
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

  // Keyed on the user id (not the session object), so token refreshes don't reload the list.
  useEffect(() => {
    if (!supabase || !authReady) return;
    if (!userId) {
      userIdRef.current = null;
      cancelRetry();
      attemptRef.current = 0;
      serverRef.current = [];
      outboxRef.current = [];
      publish();
      setStatus('checking');
      setLoading(false);
      return;
    }
    let cancelled = false;
    userIdRef.current = userId;
    setLoading(true);
    void (async () => {
      // Show this user's cached list (including unsynced changes) straight away, then sync in the background.
      const [rows, ops] = await Promise.all([
        appStorage.getItem(cacheKey(userId)).catch(() => null),
        appStorage.getItem(outboxKey(userId)).catch(() => null),
      ]);
      if (cancelled) return;
      serverRef.current = parseEntries(rows);
      outboxRef.current = parseOps(ops);
      publish();
      setLoading(false);
      await requestSync();
    })();
    return () => { cancelled = true; };
  }, [userId, authReady]);

  // Retry when the app comes back to the foreground or the browser regains connection.
  useEffect(() => {
    if (!supabase) return;
    const appState = AppState.addEventListener('change', state => { if (state === 'active') void requestSync(); });
    const onOnline = () => { void requestSync(); };
    const isWeb = Platform.OS === 'web' && typeof window !== 'undefined';
    if (isWeb) window.addEventListener('online', onOnline);
    return () => {
      appState.remove();
      if (isWeb) window.removeEventListener('online', onOnline);
    };
  }, []);

  useEffect(() => () => { cancelRetry(); if (noticeTimer.current) clearTimeout(noticeTimer.current); }, []);

  // Escape closes the add dialog on web. Capture phase: the focused input stops bubbling for Escape.
  useEffect(() => {
    if (!modal || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setModal(false); };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [modal]);

  const commitOp = (op: Op) => {
    if (!supabase) {
      serverRef.current = applyOps(serverRef.current, [op]);
      publish();
      void appStorage.setItem(STORAGE_KEY, JSON.stringify(serverRef.current)).catch(() => showNotice({ message: 'Could not save on this device. Check your browser storage settings.', tone: 'error' }));
      return;
    }
    const uid = userIdRef.current;
    if (!uid) { showNotice({ message: 'Sign in to save changes.', tone: 'error' }); return; }
    outboxRef.current = [...outboxRef.current, op];
    publish();
    void saveOutbox(uid);
    void requestSync();
  };

  const authRedirect = () => Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'tobedone://auth/callback';
  const changeAuthMode = (mode: AuthMode) => { setAuthMode(mode); setAuthMessage(''); };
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
  const signOut = () => {
    const finish = () => { void supabase?.auth.signOut(); };
    const message = 'Changes that have not synced yet stay on this device and are sent the next time you sign in.';
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(`Sign out of To Be Done? ${message}`)) finish();
      return;
    }
    Alert.alert('Sign out?', message, [{ text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: finish }]);
  };
  const openComposer = (nextKind: Kind = 'work') => { setKind(nextKind); setTitle(''); setDetail(''); setDue('Today'); setModal(true); };
  const addEntry = () => {
    if (!title.trim()) { showNotice({ message: 'Give it a short name first.', tone: 'info' }); return; }
    const entry: Entry = { id: newId(), title: title.trim(), kind, completed: false, created_at: new Date().toISOString(), ...(kind === 'work' ? { due } : { amount: detail.trim() || 'Personal' }), ...(kind === 'work' && detail.trim() ? { note: detail.trim() } : {}) };
    commitOp({ opId: newId(), type: 'insert', entry });
    setModal(false);
  };
  const toggle = (entry: Entry) => commitOp({ opId: newId(), type: 'update', entryId: entry.id, completed: !entry.completed });
  const remove = (entry: Entry) => {
    commitOp({ opId: newId(), type: 'delete', entryId: entry.id });
    showNotice({ message: `Removed “${entry.title}”`, tone: 'info', action: { label: 'Undo', run: () => commitOp({ opId: newId(), type: 'insert', entry }) } });
  };
  const runNoticeAction = () => {
    const run = notice?.action?.run;
    setNotice(null);
    run?.();
  };

  const workCount = items.filter(x => x.kind === 'work' && !x.completed).length;
  const buyCount = items.filter(x => x.kind === 'purchase' && !x.completed).length;
  const doneCount = items.filter(x => x.completed).length;
  const openCount = workCount + buyCount;
  const openItems = visible.filter(x => !x.completed);
  const doneItems = visible.filter(x => x.completed);
  const showSections = filter !== 'Completed';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const initial = session?.user.email?.[0]?.toUpperCase() || 'Y';

  const section = (label: string | null, rows: Entry[], start: number) => (
    <View key={label ?? 'plain'}>
      {label && <SectionHeader label={label} count={rows.length} />}
      <View style={styles.card}>
        {rows.map((item, i) => (
          <EntryRow key={item.id} entry={item} index={start + i} last={i === rows.length - 1} compact={phone} onToggle={() => toggle(item)} onRemove={() => remove(item)} />
        ))}
      </View>
    </View>
  );

  const listBody = loading ? (
    <View style={styles.card}>
      {[0, 1, 2].map(i => (
        <View key={i} style={styles.skeletonRow}>
          <Skeleton width={24} height={24} borderRadius={8} />
          <View style={{ flex: 1, gap: 8 }}>
            <Skeleton width="62%" height={14} />
            <Skeleton width="30%" height={10} />
          </View>
        </View>
      ))}
    </View>
  ) : visible.length === 0 ? (
    <EmptyState searching={!!query} onAdd={() => openComposer()} />
  ) : showSections ? (
    <>
      {openItems.length > 0 && section('Open', openItems, 0)}
      {doneItems.length > 0 && section('Done', doneItems, openItems.length)}
    </>
  ) : (
    section(null, doneItems, 0)
  );

  const profileFooter = (
    <View style={styles.profile}>
      <View style={styles.avatar}><Text style={styles.avatarText}>{initial}</Text></View>
      <View style={styles.profileText}>
        <Text style={styles.profileName} numberOfLines={1}>{session?.user.email || 'Your space'}</Text>
        <Text style={styles.profileSub}>Personal workspace</Text>
      </View>
      {!!session && (
        <Press accessibilityRole="button" accessibilityLabel="Sign out" onPress={signOut} style={styles.iconButton} innerStyle={styles.iconButtonInner}>
          <Ionicons name="log-out-outline" size={18} color={color.muted} />
        </Press>
      )}
    </View>
  );

  if (!authReady) {
    return (
      <View style={styles.splash}>
        <FadeIn><Brand /></FadeIn>
        <ActivityIndicator color={color.sage} style={{ marginTop: 20 }} />
      </View>
    );
  }

  if (supabase && (!session || authMode === 'updatePassword')) {
    return (
      <>
        <ExpoStatusBar style="dark" />
        <AuthScreen
          mode={authMode}
          onModeChange={changeAuthMode}
          email={authEmail}
          onEmailChange={setAuthEmail}
          password={authPassword}
          onPasswordChange={setAuthPassword}
          confirm={authConfirm}
          onConfirmChange={setAuthConfirm}
          busy={authBusy}
          message={authMessage}
          onSubmit={submitAuth}
          showInstall={phone && !installed}
          onInstall={() => { void installApp(); }}
          wide={wide}
        />
      </>
    );
  }

  return (
    <View style={styles.app}>
      <ExpoStatusBar style="dark" />
      <View style={styles.shell}>
        {wide && <Sidebar active={filter} counts={{ work: workCount, buy: buyCount }} onSelect={setFilter} footer={profileFooter} />}

        <View style={styles.main}>
          <View style={[styles.topbar, phone && styles.topbarPhone]}>
            {wide ? (
              <View style={{ flex: 1 }}>
                <Text style={styles.topTitle}>{filter === 'All items' ? 'Overview' : filterOptions.find(o => o.value === filter)?.label}</Text>
                <Text style={styles.topDate}>{today}</Text>
              </View>
            ) : (
              <Brand compact />
            )}
            <View style={styles.topRight}>
              <SyncPill status={databaseStatus} pending={pendingCount} />
              {wide && (
                <Press accessibilityRole="button" accessibilityLabel="New item" onPress={() => openComposer()} style={styles.newButton} innerStyle={styles.newButtonInner}>
                  <Ionicons name="add" size={18} color={color.white} />
                  <Text style={styles.newButtonText}>New item</Text>
                </Press>
              )}
              {!wide && !!session && (
                <Press accessibilityRole="button" accessibilityLabel="Sign out" onPress={signOut} style={styles.iconButton} innerStyle={styles.iconButtonInner}>
                  <Ionicons name="log-out-outline" size={18} color={color.muted} />
                </Press>
              )}
            </View>
          </View>

          <ScrollView contentContainerStyle={[styles.content, phone && styles.contentPhone]} showsVerticalScrollIndicator={false}>
            <FadeIn>
              <Hero greeting={greeting} open={openCount} done={doneCount} total={items.length} />
            </FadeIn>

            {!wide && (
              <FadeIn delay={80} style={styles.gap}>
                <Segmented label="Filter your list" options={filterOptions} value={filter} onChange={setFilter} />
              </FadeIn>
            )}

            <FadeIn delay={120} style={styles.gap}>
              <View style={styles.search}>
                <Ionicons name="search" size={18} color={color.muted} />
                <TextInput accessibilityLabel="Search your list" value={query} onChangeText={setQuery} placeholder="Find an item" placeholderTextColor={color.placeholder} style={styles.searchInput} />
              </View>
            </FadeIn>

            {phone && Platform.OS === 'web' && !installed && (
              <FadeIn delay={160} style={styles.gap}>
                <Press accessibilityRole="button" onPress={() => { void installApp(); }} style={styles.installCard} innerStyle={styles.installInner}>
                  <View style={styles.installIcon}><Ionicons name="phone-portrait-outline" size={18} color={color.sageDeep} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.installTitle}>Use it like an app</Text>
                    <Text style={styles.installCaption}>Add To Be Done to your home screen</Text>
                  </View>
                  <Ionicons name="arrow-forward" size={18} color={color.sage} />
                </Press>
              </FadeIn>
            )}

            <FadeIn delay={180}>
              {listBody}
            </FadeIn>

            <Text style={styles.footer}>A clear mind starts with a clear list.</Text>
          </ScrollView>
        </View>
      </View>

      {!wide && <FloatingAdd onPress={() => openComposer()} />}
      <Toast notice={notice} raised={!wide} onAction={runNoticeAction} />

      <Sheet visible={modal} wide={wide} onClose={() => setModal(false)}>
        <View style={styles.composerHead}>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>NEW ITEM</Text>
            <Text accessibilityRole="header" style={styles.composerTitle}>{kind === 'work' ? 'Add something to do' : 'Add something to buy'}</Text>
          </View>
          <Press accessibilityRole="button" accessibilityLabel="Close" onPress={() => setModal(false)} style={styles.iconButton} innerStyle={styles.iconButtonInner}>
            <Ionicons name="close" size={20} color={color.inkSoft} />
          </Press>
        </View>

        <View style={{ marginTop: 18 }}>
          <Segmented label="Type of item" options={[{ value: 'work' as Kind, label: 'To do' }, { value: 'purchase' as Kind, label: 'To buy' }]} value={kind} onChange={setKind} />
        </View>

        <Field
          label={kind === 'work' ? 'What needs doing?' : 'What do you need?'}
          autoFocus
          value={title}
          onChangeText={setTitle}
          placeholder={kind === 'work' ? 'e.g. Send the project proposal' : 'e.g. Fresh flowers'}
          onSubmitEditing={addEntry}
          returnKeyType="done"
        />
        <Field
          label={kind === 'work' ? 'A little more context' : 'Category'}
          value={detail}
          onChangeText={setDetail}
          placeholder={kind === 'work' ? 'Add a note (optional)' : 'e.g. Home, groceries, office'}
          onSubmitEditing={addEntry}
          returnKeyType="done"
        />
        {kind === 'work' && (
          <View style={{ marginTop: 16 }}>
            <Text style={styles.fieldLabel}>When?</Text>
            <Segmented label="When" options={dueOptions} value={due} onChange={setDue} dense />
          </View>
        )}

        <Press accessibilityRole="button" onPress={addEntry} style={styles.submit} innerStyle={styles.submitInner}>
          <Text style={styles.submitText}>Add to my list</Text>
          <Ionicons name="arrow-forward" size={18} color={color.white} />
        </Press>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: color.bg },
  splash: { flex: 1, backgroundColor: color.bg, alignItems: 'center', justifyContent: 'center' },
  shell: { flex: 1, flexDirection: 'row' },
  main: { flex: 1, minWidth: 0 },
  topbar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 40, paddingVertical: 18, gap: 12 },
  topbarPhone: { paddingHorizontal: 18, paddingVertical: 14 },
  topTitle: { fontSize: 26, fontWeight: '800', letterSpacing: -0.8, color: color.ink },
  topDate: { fontSize: 14, color: color.muted, marginTop: 2 },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 10, marginLeft: 'auto' },
  newButton: { borderRadius: radius.pill, backgroundColor: color.sage, ...shadow.card },
  newButtonInner: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 11, paddingHorizontal: 16 },
  newButtonText: { color: color.white, fontSize: 14, fontWeight: '700' },
  iconButton: { width: 40, height: 40, borderRadius: 14, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line },
  iconButtonInner: { alignItems: 'center', justifyContent: 'center' },
  content: { width: '100%', maxWidth: 780, alignSelf: 'center', paddingHorizontal: 40, paddingTop: 8, paddingBottom: 120, gap: 0 },
  contentPhone: { paddingHorizontal: 18, paddingBottom: 130 },
  gap: { marginTop: 16 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, borderRadius: radius.pill, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, paddingHorizontal: 18 },
  searchInput: { flex: 1, minWidth: 0, fontSize: 15, color: color.ink, paddingVertical: 0, ...(Platform.OS === 'web' ? { outlineStyle: 'none' as any } : {}) },
  card: { backgroundColor: color.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: color.line, paddingHorizontal: 18, ...shadow.card },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 20, borderBottomWidth: 1, borderBottomColor: color.line },
  installCard: { borderRadius: radius.lg, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, ...shadow.card },
  installInner: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  installIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: color.sageMist, alignItems: 'center', justifyContent: 'center' },
  installTitle: { fontSize: 15, fontWeight: '700', color: color.ink },
  installCaption: { fontSize: 13, color: color.muted, marginTop: 2 },
  footer: { textAlign: 'center', color: color.muted, fontSize: 13, marginTop: 36 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  profileText: { flex: 1, minWidth: 0 },
  profileName: { fontSize: 13, fontWeight: '600', color: color.ink },
  profileSub: { fontSize: 12, color: color.muted, marginTop: 2 },
  avatar: { width: 36, height: 36, borderRadius: 13, backgroundColor: color.sageMist, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: color.sageDeep, fontWeight: '800' },
  eyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2, color: color.muted },
  composerHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  composerTitle: { fontSize: 22, fontWeight: '800', letterSpacing: -0.6, color: color.ink, marginTop: 4 },
  fieldLabel: { fontSize: 13, fontWeight: '600', color: color.inkSoft, marginBottom: 8 },
  submit: { marginTop: 24, borderRadius: radius.md, backgroundColor: color.sage, ...shadow.card },
  submitInner: { height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  submitText: { color: color.white, fontSize: 16, fontWeight: '700' },
});
