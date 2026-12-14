import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { Entry } from '../lib/entries';
import { color, radius } from '../lib/theme';
import { useNativeDriver, useReducedMotion } from '../lib/motion';
import { FadeIn, Press } from './ui';

type Props = {
  entry: Entry;
  index: number;
  last: boolean;
  compact: boolean;
  onToggle: () => void;
  /** Called after the row has slid away, so the list updates without a jump. */
  onRemove: () => void;
};

export function EntryRow({ entry, index, last, compact, onToggle, onRemove }: Props) {
  const reduced = useReducedMotion();
  const check = useRef(new Animated.Value(entry.completed ? 1 : 0)).current;
  const exit = useRef(new Animated.Value(1)).current;
  const mounted = useRef(false);

  // Springy check when completed state changes (skipped on first render).
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    if (reduced) { check.setValue(entry.completed ? 1 : 0); return; }
    Animated.spring(check, { toValue: entry.completed ? 1 : 0, friction: 5, tension: 260, useNativeDriver: false }).start();
  }, [entry.completed, check, reduced]);

  const remove = () => {
    Animated.timing(exit, { toValue: 0, duration: reduced ? 0 : 200, useNativeDriver }).start(({ finished }) => {
      if (finished) onRemove();
    });
  };

  const fill = check.interpolate({ inputRange: [0, 1], outputRange: [color.white, color.sage], extrapolate: 'clamp' });
  const edge = check.interpolate({ inputRange: [0, 1], outputRange: [color.line, color.sage], extrapolate: 'clamp' });
  const tick = check.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1], extrapolate: 'clamp' });
  const isWork = entry.kind === 'work';

  return (
    <FadeIn delay={Math.min(index * 45, 320)} distance={10}>
      <Animated.View style={{ opacity: exit, transform: [{ translateX: exit.interpolate({ inputRange: [0, 1], outputRange: [40, 0], extrapolate: 'clamp' }) }] }}>
        <View style={[styles.row, compact && styles.rowCompact, !last && styles.rowDivider]}>
          <Pressable accessibilityRole="checkbox" aria-checked={entry.completed} accessibilityLabel={entry.title} hitSlop={12} onPress={onToggle}>
            <Animated.View style={[styles.checkbox, { backgroundColor: fill, borderColor: edge }]}>
              <Animated.View style={{ opacity: check, transform: [{ scale: tick }] }}>
                <Ionicons name="checkmark" size={14} color={color.white} />
              </Animated.View>
            </Animated.View>
          </Pressable>

          <Pressable onPress={onToggle} style={styles.body}>
            <Text style={[styles.title, entry.completed && styles.titleDone]} numberOfLines={1}>{entry.title}</Text>
            <View style={styles.meta}>
              <View style={[styles.tag, isWork ? styles.tagWork : styles.tagBuy]}>
                <Text style={[styles.tagText, isWork ? styles.tagWorkText : styles.tagBuyText]}>{isWork ? 'To do' : 'To buy'}</Text>
              </View>
              {!!(entry.note || entry.amount) && <Text style={styles.note} numberOfLines={1}>{entry.note || entry.amount}</Text>}
            </View>
          </Pressable>

          {!!(isWork ? entry.due : entry.amount) && !compact && <Text style={styles.when}>{isWork ? entry.due : entry.amount}</Text>}

          <Press accessibilityRole="button" accessibilityLabel={`Delete ${entry.title}`} onPress={remove} scale={0.88} style={styles.trash} innerStyle={styles.trashInner}>
            <Ionicons name="trash-outline" size={18} color={color.muted} />
          </Press>
        </View>
      </Animated.View>
    </FadeIn>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 72, paddingVertical: 10 },
  rowCompact: { gap: 10, minHeight: 66 },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: color.line },
  checkbox: { width: 24, height: 24, borderRadius: 8, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, minWidth: 0 },
  title: { fontSize: 16, fontWeight: '600', color: color.ink },
  titleDone: { textDecorationLine: 'line-through', color: color.muted, fontWeight: '500' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6, minWidth: 0 },
  tag: { borderRadius: 6, paddingVertical: 3, paddingHorizontal: 7 },
  tagWork: { backgroundColor: color.sageMist },
  tagBuy: { backgroundColor: color.sand },
  tagText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.3 },
  tagWorkText: { color: color.sageDeep },
  tagBuyText: { color: color.sandInk },
  note: { fontSize: 13, color: color.muted, flexShrink: 1 },
  when: { fontSize: 13, color: color.muted, fontWeight: '500' },
  trash: { width: 38, height: 38, borderRadius: radius.sm, backgroundColor: 'transparent' },
  trashInner: { alignItems: 'center', justifyContent: 'center' },
});
