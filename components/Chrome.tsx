import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { color, radius, shadow } from '../lib/theme';
import { Float, IconName, Press, ProgressBar, PulseDot } from './ui';

export type DatabaseStatus = 'checking' | 'connected' | 'unavailable' | 'local';

export function Brand({ compact }: { compact?: boolean }) {
  return (
    <View style={styles.brand}>
      <View style={[styles.brandMark, compact && styles.brandMarkCompact]}>
        <Ionicons name="checkmark" size={compact ? 18 : 20} color={color.white} />
      </View>
      <Text style={[styles.brandName, compact && styles.brandNameCompact]}>to be done</Text>
    </View>
  );
}

export function SyncPill({ status, pending }: { status: DatabaseStatus; pending: number }) {
  const label = status === 'connected' ? 'Synced' : status === 'unavailable' ? (pending ? `${pending} waiting` : 'Offline') : status === 'local' ? 'On device' : 'Connecting';
  const dot = status === 'connected' ? color.sage : status === 'unavailable' ? '#C0744F' : '#C9A24E';
  return (
    <View accessibilityLiveRegion="polite" accessibilityLabel={`Sync status: ${label}`} style={styles.syncPill}>
      <PulseDot color={dot} active={status === 'checking'} />
      <Text style={styles.syncText}>{label}</Text>
    </View>
  );
}

type NavProps = { icon: IconName; label: string; count?: number; active: boolean; onPress: () => void };
function NavItem({ icon, label, count, active, onPress }: NavProps) {
  return (
    <Press accessibilityRole="button" accessibilityLabel={count ? `${label}, ${count} open` : label} aria-pressed={active} onPress={onPress} style={[styles.navItem, active && styles.navItemActive]} innerStyle={styles.navInner}>
      <Ionicons name={icon} size={19} color={active ? color.sageDeep : color.muted} />
      <Text style={[styles.navText, active && styles.navTextActive]}>{label}</Text>
      {!!count && <Text style={[styles.navCount, active && styles.navCountActive]}>{count}</Text>}
    </Press>
  );
}

export function Sidebar({ active, counts, onSelect, footer }: {
  active: string;
  counts: { work: number; buy: number };
  onSelect: (filter: 'All items' | 'Work' | 'To buy' | 'Completed') => void;
  footer: React.ReactNode;
}) {
  return (
    <View style={styles.sidebar}>
      <Brand />
      <Text style={styles.sideLabel}>WORKSPACE</Text>
      <NavItem icon="sparkles-outline" label="Overview" active={active === 'All items'} onPress={() => onSelect('All items')} />
      <NavItem icon="briefcase-outline" label="To do" count={counts.work} active={active === 'Work'} onPress={() => onSelect('Work')} />
      <NavItem icon="bag-handle-outline" label="To buy" count={counts.buy} active={active === 'To buy'} onPress={() => onSelect('To buy')} />
      <NavItem icon="checkmark-done-outline" label="Done" active={active === 'Completed'} onPress={() => onSelect('Completed')} />
      <View style={styles.sidebarFooter}>{footer}</View>
    </View>
  );
}

export function Hero({ greeting, open, done, total }: { greeting: string; open: number; done: number; total: number }) {
  const caption = total === 0 ? 'Nothing here yet' : open === 0 ? 'All clear. Nicely done.' : `${done} of ${total} done`;
  return (
    <View style={styles.hero}>
      <View style={styles.heroTop}>
        <Text style={styles.heroGreeting}>{greeting}</Text>
        <View style={styles.heroBadge}><Text style={styles.heroBadgeText}>{total} total</Text></View>
      </View>
      <Text style={styles.heroNumber}>{open}</Text>
      <Text style={styles.heroCaption}>{open === 1 ? 'thing still on your list' : 'things still on your list'}</Text>
      <View style={styles.heroProgress}>
        <ProgressBar value={done} total={total} fill={color.white} track="rgba(255,255,255,0.2)" />
        <Text style={styles.heroProgressText}>{caption}</Text>
      </View>
    </View>
  );
}

export function SectionHeader({ label, count }: { label: string; count: number }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionLabel}>{label.toUpperCase()}</Text>
      <View style={styles.sectionCount}><Text style={styles.sectionCountText}>{count}</Text></View>
    </View>
  );
}

export function EmptyState({ searching, onAdd }: { searching: boolean; onAdd: () => void }) {
  return (
    <View style={styles.empty}>
      <Float>
        <View style={styles.emptyOrb}>
          <Ionicons name={searching ? 'search' : 'leaf-outline'} size={28} color={color.sage} />
        </View>
      </Float>
      <Text style={styles.emptyTitle}>{searching ? 'Nothing matches that' : 'A clean slate'}</Text>
      <Text style={styles.emptyText}>{searching ? 'Try a different word.' : 'Add a task or something to buy to get started.'}</Text>
      {!searching && (
        <Press accessibilityRole="button" onPress={onAdd} style={styles.emptyCta} innerStyle={styles.emptyCtaInner}>
          <Ionicons name="add" size={18} color={color.white} />
          <Text style={styles.emptyCtaText}>Add your first item</Text>
        </Press>
      )}
    </View>
  );
}

export function FloatingAdd({ onPress }: { onPress: () => void }) {
  return (
    <Press accessibilityRole="button" accessibilityLabel="New item" onPress={onPress} scale={0.9} style={styles.fab} innerStyle={styles.fabInner}>
      <Ionicons name="add" size={28} color={color.white} />
    </Press>
  );
}

const styles = StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandMark: { width: 36, height: 36, borderRadius: 12, backgroundColor: color.sage, alignItems: 'center', justifyContent: 'center' },
  brandMarkCompact: { width: 30, height: 30, borderRadius: 10 },
  brandName: { fontSize: 19, fontWeight: '700', letterSpacing: -0.5, color: color.ink },
  brandNameCompact: { fontSize: 17 },
  syncPill: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 6, paddingHorizontal: 10, borderRadius: radius.pill, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line },
  syncText: { fontSize: 12, fontWeight: '600', color: color.inkSoft },
  sidebar: { width: 264, backgroundColor: color.surface, borderRightWidth: 1, borderRightColor: color.line, paddingHorizontal: 20, paddingTop: 36, paddingBottom: 22 },
  sideLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 1.3, color: color.muted, marginTop: 48, marginBottom: 12, marginLeft: 10 },
  navItem: { height: 48, borderRadius: radius.md, marginBottom: 4, backgroundColor: 'transparent' },
  navItemActive: { backgroundColor: color.sageMist },
  navInner: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12 },
  navText: { fontSize: 15, fontWeight: '500', color: color.inkSoft, flex: 1 },
  navTextActive: { color: color.sageDeep, fontWeight: '700' },
  navCount: { fontSize: 13, fontWeight: '600', color: color.muted, backgroundColor: color.surfaceSoft, paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, overflow: 'hidden' },
  navCountActive: { color: color.sageDeep, backgroundColor: color.white },
  sidebarFooter: { marginTop: 'auto', paddingTop: 18, borderTopWidth: 1, borderTopColor: color.line },
  hero: { backgroundColor: color.sageDeep, borderRadius: radius.lg, padding: 24, overflow: 'hidden', ...shadow.float, shadowOpacity: 0.12 },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroGreeting: { fontSize: 15, fontWeight: '600', color: 'rgba(255,255,255,0.78)' },
  heroBadge: { backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: radius.pill, paddingVertical: 5, paddingHorizontal: 11 },
  heroBadgeText: { color: color.white, fontSize: 12, fontWeight: '700' },
  heroNumber: { color: color.white, fontSize: 64, fontWeight: '800', letterSpacing: -2, marginTop: 14, lineHeight: 68 },
  heroCaption: { color: 'rgba(255,255,255,0.8)', fontSize: 15, marginTop: 2 },
  heroProgress: { marginTop: 22, gap: 10 },
  heroProgressText: { color: 'rgba(255,255,255,0.78)', fontSize: 13, fontWeight: '500' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 26, marginBottom: 10 },
  sectionLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2, color: color.muted },
  sectionCount: { backgroundColor: color.sageMist, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  sectionCountText: { fontSize: 11, fontWeight: '700', color: color.sageDeep },
  empty: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 12 },
  emptyOrb: { width: 76, height: 76, borderRadius: 26, backgroundColor: color.sageMist, alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: color.ink },
  emptyText: { fontSize: 15, color: color.muted, marginTop: 6, textAlign: 'center' },
  emptyCta: { marginTop: 22, height: 48, borderRadius: radius.pill, backgroundColor: color.sage, alignSelf: 'center', paddingHorizontal: 22 },
  emptyCtaInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  emptyCtaText: { color: color.white, fontSize: 15, fontWeight: '700' },
  fab: { position: 'absolute', right: 20, bottom: 26, width: 62, height: 62, borderRadius: 22, backgroundColor: color.sage, zIndex: 40, ...shadow.float },
  fabInner: { alignItems: 'center', justifyContent: 'center' },
});
