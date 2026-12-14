import React, { ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, Easing, LayoutChangeEvent, Platform, Pressable, PressableProps, StyleProp, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { color, radius, shadow } from '../lib/theme';
import { useNativeDriver, useReducedMotion } from '../lib/motion';

export type IconName = keyof typeof Ionicons.glyphMap;

/** Fades and rises into place. Used for screen sections and list rows. */
export function FadeIn({ children, delay = 0, distance = 16, style }: { children: ReactNode; delay?: number; distance?: number; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(progress, {
      toValue: 1,
      duration: reduced ? 0 : 520,
      delay: reduced ? 0 : delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver,
    }).start();
  }, [delay, reduced, progress]);
  return (
    <Animated.View style={[style, { opacity: progress, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : distance, 0], extrapolate: 'clamp' }) }] }]}>
      {children}
    </Animated.View>
  );
}

type PressProps = Omit<PressableProps, 'style' | 'children'> & {
  children: ReactNode;
  /** Styles the outer, animated surface: background, size, shadow, radius. */
  style?: StyleProp<ViewStyle>;
  /** Styles the inner pressable area: padding, layout of the content. */
  innerStyle?: StyleProp<ViewStyle>;
  scale?: number;
};

/** Springs slightly smaller while pressed, so every tappable thing responds to touch. */
export function Press({ children, style, innerStyle, scale = 0.96, disabled, onPressIn, onPressOut, ...rest }: PressProps) {
  const reduced = useReducedMotion();
  const value = useRef(new Animated.Value(1)).current;
  const springTo = (toValue: number) => {
    if (reduced) return;
    Animated.spring(value, { toValue, useNativeDriver, speed: 40, bounciness: 2 }).start();
  };
  return (
    <Animated.View style={[style, { transform: [{ scale: value }] }]}>
      <Pressable
        {...rest}
        disabled={disabled}
        onPressIn={event => { springTo(scale); onPressIn?.(event); }}
        onPressOut={event => { springTo(1); onPressOut?.(event); }}
        style={[{ flexGrow: 1, alignSelf: 'stretch' }, innerStyle]}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

/** Gentle looping pulse, used for loading placeholders and the syncing dot. */
function useLoop(from: number, to: number, duration: number, enabled = true) {
  const value = useRef(new Animated.Value(from)).current;
  useEffect(() => {
    if (!enabled) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(value, { toValue: to, duration, easing: Easing.inOut(Easing.sin), useNativeDriver }),
      Animated.timing(value, { toValue: from, duration, easing: Easing.inOut(Easing.sin), useNativeDriver }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [enabled, from, to, duration, value]);
  return value;
}

export function Skeleton({ width, height, borderRadius = 10 }: { width?: ViewStyle['width']; height: number; borderRadius?: number }) {
  const reduced = useReducedMotion();
  const pulse = useLoop(0, 1, 850, !reduced);
  return <Animated.View style={{ width, height, borderRadius, backgroundColor: color.sageMist, opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1], extrapolate: 'clamp' }) }} />;
}

/** Floats up and down slowly. Used for the empty-state illustration. */
export function Float({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  const offset = useLoop(0, -8, 1800, !reduced);
  return <Animated.View style={{ transform: [{ translateY: offset }] }}>{children}</Animated.View>;
}

/** Small dot that breathes while a sync is in progress. */
export function PulseDot({ color: dotColor, active }: { color: string; active: boolean }) {
  const reduced = useReducedMotion();
  const pulse = useLoop(0.35, 1, 700, active && !reduced);
  return <Animated.View style={[styles.dot, { backgroundColor: dotColor, opacity: active && !reduced ? pulse : 1 }]} />;
}

/** Thin progress bar that animates to its new value. */
export function ProgressBar({ value, total, fill, track }: { value: number; total: number; fill: string; track: string }) {
  const ratio = total > 0 ? value / total : 0;
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(progress, { toValue: ratio, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [ratio, progress]);
  return (
    <View style={[styles.track, { backgroundColor: track }]}>
      <Animated.View style={[styles.fill, { backgroundColor: fill, width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'], extrapolate: 'clamp' }) }]} />
    </View>
  );
}

const SEGMENT_PAD = 4;

/** Equal-width segmented control with a sliding indicator. */
export function Segmented<T extends string>({ options, value, onChange, label, dense }: { options: { value: T; label: string }[]; value: T; onChange: (value: T) => void; label: string; dense?: boolean }) {
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex(option => option.value === value));
  const segment = width > 0 ? (width - SEGMENT_PAD * 2) / options.length : 0;
  const slide = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (segment <= 0) return;
    Animated.spring(slide, { toValue: index * segment, friction: 9, tension: 120, useNativeDriver }).start();
  }, [index, segment, slide]);
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)} style={[styles.segmentTrack, dense && styles.segmentTrackDense]}>
      {segment > 0 && <Animated.View style={[styles.segmentIndicator, { width: segment, transform: [{ translateX: slide }] }]} />}
      {options.map(option => {
        const on = option.value === value;
        return (
          <Pressable key={option.value} accessibilityRole="radio" aria-checked={on} onPress={() => onChange(option.value)} style={styles.segment}>
            <Text style={[styles.segmentText, on && styles.segmentTextOn]} numberOfLines={1}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Bottom sheet on phones, centred dialog on wide screens. Animates in and out. */
export function Sheet({ visible, onClose, wide, children }: { visible: boolean; onClose: () => void; wide: boolean; children: ReactNode }) {
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (visible) {
      setMounted(true);
      const enter = reduced
        ? Animated.timing(progress, { toValue: 1, duration: 0, useNativeDriver })
        : Animated.spring(progress, { toValue: 1, friction: 10, tension: 90, useNativeDriver });
      enter.start();
    } else if (mounted) {
      Animated.timing(progress, { toValue: 0, duration: reduced ? 0 : 200, useNativeDriver }).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
  }, [visible]);
  if (!mounted) return null;
  const sheetMove = wide
    ? { transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1], extrapolate: 'clamp' }) }] }
    : { transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [520, 0], extrapolate: 'clamp' }) }] };
  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <Animated.View style={[styles.scrim, { opacity: progress }]}>
        <Pressable accessibilityLabel="Close dialog" style={StyleSheet.absoluteFill} onPress={onClose} />
      </Animated.View>
      <Animated.View accessibilityViewIsModal style={[wide ? styles.dialog : styles.sheet, { opacity: wide ? progress : 1 }, sheetMove]}>
        {!wide && <View style={styles.grabber} />}
        {children}
      </Animated.View>
    </View>
  );
}

export type Notice = { message: string; tone: 'info' | 'error'; action?: { label: string; run: () => void } };

/** Slides up from the bottom with the latest message, and an optional action such as Undo. */
export function Toast({ notice, raised, onAction }: { notice: Notice | null; raised: boolean; onAction: () => void }) {
  const [shown, setShown] = useState<Notice | null>(notice);
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (notice) {
      setShown(notice);
      Animated.spring(progress, { toValue: 1, friction: 9, tension: 110, useNativeDriver }).start();
    } else {
      Animated.timing(progress, { toValue: 0, duration: 180, useNativeDriver }).start(({ finished }) => {
        if (finished) setShown(null);
      });
    }
  }, [notice, progress]);
  if (!shown) return null;
  const isError = shown.tone === 'error';
  return (
    <Animated.View accessibilityLiveRegion="polite" style={[styles.toast, raised && styles.toastRaised, isError && styles.toastError, { opacity: progress, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [24, 0], extrapolate: 'clamp' }) }] }]}>
      <Ionicons name={isError ? 'cloud-offline-outline' : 'checkmark-circle-outline'} size={18} color={color.white} />
      <Text style={styles.toastText}>{shown.message}</Text>
      {shown.action && (
        <Pressable accessibilityRole="button" hitSlop={8} onPress={onAction} style={styles.toastAction}>
          <Text style={styles.toastActionText}>{shown.action.label}</Text>
        </Pressable>
      )}
    </Animated.View>
  );
}

/** Text field with a label above it and a visible focus ring. */
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={color.placeholder}
        {...props}
        onFocus={event => { setFocused(true); props.onFocus?.(event); }}
        onBlur={event => { setFocused(false); props.onBlur?.(event); }}
        style={[styles.field, focused && styles.fieldFocused, props.style]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  dot: { width: 8, height: 8, borderRadius: 4 },
  track: { height: 6, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
  segmentTrack: {
    flexDirection: 'row',
    backgroundColor: color.surfaceSoft,
    borderRadius: radius.pill,
    padding: SEGMENT_PAD,
    borderWidth: 1,
    borderColor: color.line,
  },
  segmentTrackDense: { padding: 3 },
  segmentIndicator: {
    position: 'absolute',
    top: SEGMENT_PAD,
    bottom: SEGMENT_PAD,
    left: SEGMENT_PAD,
    borderRadius: radius.pill,
    backgroundColor: color.surface,
    ...shadow.card,
  },
  segment: { flex: 1, height: 38, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  segmentText: { fontSize: 14, fontWeight: '600', color: color.muted },
  segmentTextOn: { color: color.sageDeep },
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'flex-end', alignItems: 'center', zIndex: 50 },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(18,30,22,0.38)' },
  sheet: {
    width: '100%',
    maxWidth: 560,
    backgroundColor: color.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 30,
    ...shadow.float,
  },
  dialog: {
    width: '100%',
    maxWidth: 500,
    backgroundColor: color.surface,
    borderRadius: 26,
    padding: 28,
    ...shadow.float,
  },
  grabber: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: color.line, marginBottom: 14 },
  toast: {
    position: 'absolute',
    bottom: 28,
    alignSelf: 'center',
    maxWidth: '92%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: color.sageDeep,
    borderRadius: radius.pill,
    paddingVertical: 12,
    paddingLeft: 16,
    paddingRight: 8,
    zIndex: 60,
    ...shadow.float,
  },
  toastRaised: { bottom: 100 },
  toastError: { backgroundColor: color.danger },
  toastText: { color: color.white, fontSize: 14, fontWeight: '500', flexShrink: 1 },
  toastAction: { marginLeft: 6, paddingVertical: 6, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.16)' },
  toastActionText: { color: color.white, fontSize: 14, fontWeight: '700' },
  fieldWrap: { marginTop: 16 },
  fieldLabel: { fontSize: 13, fontWeight: '600', color: color.inkSoft, marginBottom: 8 },
  field: {
    height: 50,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: color.line,
    backgroundColor: color.surfaceSoft,
    paddingHorizontal: 14,
    fontSize: 16,
    color: color.ink,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' as any } : {}),
  },
  fieldFocused: { borderColor: color.sage, backgroundColor: color.surface },
});
