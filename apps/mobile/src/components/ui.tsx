import type { Tone } from '@volatility/core';
import { colors, fontSize, radius, spacing, toneColors } from '@volatility/theme';
import { type ReactNode, useRef, useState } from 'react';
import {
  ActivityIndicator,
  InputAccessoryView,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Tabular figures so columns of numbers line up, same as the web `mono` class. */
const monoFamily = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

/**
 * Shared id for the numeric keyboard's "Done" bar.
 *
 * iOS's decimal-pad has no return key, so a focused number field is a keyboard
 * trap: nothing on screen dismisses it. Every NumberField points at this
 * accessory view, which is rendered once per screen.
 */
export const NUMERIC_ACCESSORY_ID = 'volatility-numeric-done';

export function Screen({
  children,
  onRefresh,
  refreshing = false,
}: {
  children: ReactNode;
  /** Enables pull-to-refresh. Omit on screens with nothing to refetch. */
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  const insets = useSafeAreaInsets();

  return (
    <KeyboardAvoidingView
      style={s.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={s.screen}
        contentContainerStyle={[
          s.screenContent,
          // The tab bar floats above the scroll view, and on devices with a home
          // indicator it is taller than a fixed guess. Without the inset the last
          // card is unreachable.
          { paddingBottom: spacing.xxl + insets.bottom + 56 },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        indicatorStyle="white"
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.indigo}
              colors={[colors.indigo]}
              progressBackgroundColor={colors.bgElevated}
            />
          ) : undefined
        }
      >
        {children}
      </ScrollView>

      {Platform.OS === 'ios' && (
        <InputAccessoryView nativeID={NUMERIC_ACCESSORY_ID}>
          <View style={s.accessoryBar}>
            <Pressable
              onPress={() => Keyboard.dismiss()}
              accessibilityRole="button"
              accessibilityLabel="Dismiss keyboard"
              style={s.accessoryButton}
            >
              <Text style={s.accessoryLabel}>Done</Text>
            </Pressable>
          </View>
        </InputAccessoryView>
      )}
    </KeyboardAvoidingView>
  );
}

export function Section({
  title,
  sub,
  children,
}: {
  title: string;
  sub?: string;
  children?: ReactNode;
}) {
  return (
    <View style={s.section}>
      <Text style={s.sectionTitle}>{title}</Text>
      {sub ? <Text style={s.sectionSub}>{sub}</Text> : null}
      {children}
    </View>
  );
}

/**
 * One-line explanation under the navigation header.
 *
 * Screens used to repeat their own name in a Section heading directly beneath the
 * native header that already said it — roughly 90px of a 667px screen spent
 * saying "Scanner" twice.
 */
export function Intro({ children }: { children: ReactNode }) {
  return <Text style={s.intro}>{children}</Text>;
}

export function Panel({ children, style }: { children: ReactNode; style?: object }) {
  return <View style={[s.panel, style]}>{children}</View>;
}

export function Kicker({ children }: { children: ReactNode }) {
  return <Text style={s.kicker}>{children}</Text>;
}

export function Body({ children, dim }: { children: ReactNode; dim?: boolean }) {
  return <Text style={[s.body, dim && { color: colors.muted }]}>{children}</Text>;
}

export function Mono({
  children,
  size = fontSize.base,
  tone,
  bold,
}: {
  children: ReactNode;
  size?: number;
  tone?: Tone;
  bold?: boolean;
}) {
  return (
    <Text
      style={{
        fontFamily: monoFamily,
        fontSize: size,
        fontVariant: ['tabular-nums'],
        color: tone ? toneColors[tone] : colors.text,
        fontWeight: bold ? '700' : '500',
      }}
    >
      {children}
    </Text>
  );
}

export function MetricCard({
  label,
  value,
  sub,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: Tone;
}) {
  return (
    <View style={s.metricCard}>
      <Text style={s.kicker}>{label}</Text>
      <Text
        style={[
          s.metricValue,
          { color: tone === 'neutral' ? colors.text : toneColors[tone] },
        ]}
      >
        {value}
      </Text>
      {sub ? <Text style={s.metricSub}>{sub}</Text> : null}
    </View>
  );
}

/** Two-up grid; cards wrap naturally on wider screens. */
export function CardsGrid({ children }: { children: ReactNode }) {
  return <View style={s.grid}>{children}</View>;
}

export function Pill({
  label,
  detail,
  tone,
  passed,
}: {
  label: string;
  detail: string;
  tone: Tone;
  passed: boolean;
}) {
  const color = toneColors[tone];
  return (
    <View
      style={[s.pill, { borderColor: `${color}55`, backgroundColor: `${color}14` }]}
      accessibilityLabel={`${label}: ${passed ? 'passed' : 'failed'}. ${detail}`}
    >
      {/* Glyph, not color alone — the state has to survive colorblindness. */}
      <Text style={[s.pillGlyph, { color }]}>{passed ? '✓' : '✕'}</Text>
      <Text style={[s.pillLabel, { color }]}>{label}</Text>
    </View>
  );
}

export function Note({ children, tone = 'neutral' }: { children: ReactNode; tone?: Tone }) {
  const color = toneColors[tone];
  return (
    <View style={[s.note, { borderColor: `${color}40`, backgroundColor: `${color}0f` }]}>
      <Text style={s.noteText}>{children}</Text>
    </View>
  );
}

export function Button({
  label,
  onPress,
  variant = 'default',
  disabled,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: 'default' | 'primary' | 'ghost';
  disabled?: boolean;
  style?: object;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        s.button,
        variant === 'primary' && s.buttonPrimary,
        variant === 'ghost' && s.buttonGhost,
        (pressed || disabled) && { opacity: disabled ? 0.45 : 0.75 },
        style,
      ]}
    >
      <Text
        style={[
          s.buttonLabel,
          variant === 'primary' && { color: colors.bg, fontWeight: '700' },
          variant === 'ghost' && { color: colors.muted },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function SegmentedControl({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ value: string; label: string }>;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <View>
      <Kicker>{label}</Kicker>
      <View style={s.segment} accessibilityRole="radiogroup">
        {options.map((option) => {
          const active = option.value === value;
          return (
            <Pressable
              key={option.value}
              onPress={() => onChange(option.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              style={[s.segmentItem, active && s.segmentItemActive]}
            >
              <Text style={[s.segmentLabel, active && { color: colors.bg, fontWeight: '700' }]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function NumberField({
  label,
  value,
  onChange,
  hint,
  prefix,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  hint?: string;
  prefix?: string;
}) {
  // A plain string is the single source of truth while this field is mounted, and
  // it commits on blur rather than on every keystroke. Three reasons:
  //
  //  * Parsing per keystroke cannot represent an in-progress value — "0." parses
  //    to 0, which re-renders the field as "0" and eats the decimal point.
  //  * An unparseable or half-deleted entry would otherwise commit as 0. On the
  //    portfolio field that silently zeroes the 6% cap and the whole sizing panel
  //    mid-edit; reverting to the last good value is the safe failure.
  //  * Every commit runs a debounced evaluate/trade-plan/sizing round trip, so
  //    per-keystroke commits meant three API calls per digit typed.
  const [text, setText] = useState(() => String(value));

  // Re-seed when the value changes from outside — a new quote, the demo fixture —
  // but never while focused, so it cannot yank text out from under the user.
  const focused = useRef(false);
  const external = useRef(value);
  if (!focused.current && value !== external.current) {
    external.current = value;
    if (text !== String(value)) setText(String(value));
  }

  const commit = () => {
    focused.current = false;
    const next = Number.parseFloat(text);
    // An empty or unparseable entry reverts to the last good value rather than
    // silently becoming 0 — which, for a portfolio value, would zero the sizing.
    if (!Number.isFinite(next)) {
      setText(String(value));
      return;
    }
    external.current = next;
    if (next !== value) onChange(next);
  };

  return (
    <View style={{ marginBottom: spacing.md }}>
      <Kicker>{label}</Kicker>
      <View style={s.inputRow}>
        {prefix ? <Text style={s.inputPrefix}>{prefix}</Text> : null}
        <TextInput
          style={s.input}
          value={text}
          keyboardType="decimal-pad"
          inputMode="decimal"
          inputAccessoryViewID={NUMERIC_ACCESSORY_ID}
          onFocus={() => {
            focused.current = true;
          }}
          onChangeText={setText}
          onBlur={commit}
          onSubmitEditing={commit}
          placeholderTextColor={colors.muted}
          accessibilityLabel={label}
        />
      </View>
      {hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  );
}

export function TextField({
  label,
  value,
  onChange,
  onSubmit,
  autoCapitalize = 'characters',
  multiline,
  placeholder,
  returnKeyType = 'done',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Wired to the keyboard's return key — the expected way to commit on mobile. */
  onSubmit?: () => void;
  autoCapitalize?: 'none' | 'characters';
  multiline?: boolean;
  placeholder?: string;
  returnKeyType?: 'done' | 'search' | 'go';
}) {
  return (
    <View style={{ marginBottom: spacing.md }}>
      <Kicker>{label}</Kicker>
      <View style={[s.inputRow, multiline && s.inputRowMultiline]}>
        <TextInput
          style={[s.input, multiline && s.inputMultiline]}
          value={value}
          onChangeText={onChange}
          onSubmitEditing={onSubmit}
          returnKeyType={onSubmit ? returnKeyType : 'done'}
          blurOnSubmit={!multiline}
          multiline={multiline}
          autoCapitalize={autoCapitalize}
          autoCorrect={false}
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          accessibilityLabel={label}
          placeholderTextColor={colors.muted}
        />
      </View>
    </View>
  );
}

/**
 * Stepper instead of a slider: RN has no built-in slider, and on a phone a
 * discrete stepper is easier to hit precisely than a 4px track anyway.
 */
export function Stepper({
  label,
  value,
  onChange,
  min,
  max,
  step,
  format,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step: number;
  format?: (value: number) => string;
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  return (
    <View style={{ marginBottom: spacing.md }}>
      <View style={s.stepperHeader}>
        <Kicker>{label}</Kicker>
        <Mono size={fontSize.base}>{format ? format(value) : String(value)}</Mono>
      </View>
      <View style={s.stepperRow}>
        <Pressable
          onPress={() => onChange(clamp(value - step))}
          disabled={value <= min}
          accessibilityRole="button"
          accessibilityLabel={`Decrease ${label}`}
          style={[s.stepperButton, value <= min && { opacity: 0.35 }]}
        >
          <Text style={s.stepperGlyph}>−</Text>
        </Pressable>
        <View style={s.stepperTrack}>
          <View
            style={[
              s.stepperFill,
              { width: `${((value - min) / Math.max(max - min, 1)) * 100}%` },
            ]}
          />
        </View>
        <Pressable
          onPress={() => onChange(clamp(value + step))}
          disabled={value >= max}
          accessibilityRole="button"
          accessibilityLabel={`Increase ${label}`}
          style={[s.stepperButton, value >= max && { opacity: 0.35 }]}
        >
          <Text style={s.stepperGlyph}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function Switch({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      style={s.switchRow}
    >
      <View style={[s.checkbox, value && s.checkboxOn]}>
        {value ? <Text style={s.checkboxGlyph}>✓</Text> : null}
      </View>
      <Text style={[s.body, { flex: 1 }]}>{label}</Text>
    </Pressable>
  );
}

/** Label/value row — the mobile stand-in for a two-column table. */
export function Row({
  label,
  value,
  tone,
  last,
}: {
  label: string;
  value: string;
  tone?: Tone;
  /** Suppresses the divider so a group does not end on a dangling line. */
  last?: boolean;
}) {
  return (
    <View style={[s.row, last && s.rowLast]}>
      <Text style={s.rowLabel}>{label}</Text>
      <Mono size={fontSize.sm} tone={tone} bold>
        {value}
      </Mono>
    </View>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <View style={s.loading}>
      <ActivityIndicator color={colors.indigo} />
      <Text style={[s.hint, { marginTop: spacing.sm }]}>{label}</Text>
    </View>
  );
}

/**
 * Full-screen failure state with a way out.
 *
 * A bare error message is a dead end on a phone: the most common causes are a
 * dropped signal or a backend restart, both of which fix themselves, and the user
 * has no way to try again short of force-quitting the app.
 */
export function ErrorState({
  title = 'Cannot reach the engine',
  message,
  onRetry,
  retrying,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  retrying?: boolean;
}) {
  return (
    <View style={s.errorState}>
      <Text style={s.errorGlyph}>⚠</Text>
      <Text style={s.errorTitle}>{title}</Text>
      <Text style={s.errorMessage}>{message}</Text>
      {onRetry ? (
        <Button
          label={retrying ? 'Retrying…' : 'Try again'}
          variant="primary"
          onPress={onRetry}
          disabled={retrying}
          style={{ marginTop: spacing.lg, minWidth: 160 }}
        />
      ) : null}
      <Text style={s.errorHint}>
        Check your connection, or that the engine is running and reachable from this
        device. You can change the endpoint on the Inputs tab.
      </Text>
    </View>
  );
}

/** Empty state for lists that have nothing to show yet. */
export function EmptyState({
  glyph = '○',
  title,
  message,
}: {
  glyph?: string;
  title: string;
  message: string;
}) {
  return (
    <View style={s.emptyState}>
      <Text style={s.emptyGlyph}>{glyph}</Text>
      <Text style={s.emptyTitle}>{title}</Text>
      <Text style={s.emptyMessage}>{message}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  screenContent: { padding: spacing.lg, paddingBottom: spacing.xxl * 2 },

  section: { marginTop: spacing.xl },
  sectionTitle: { color: colors.text, fontSize: fontSize.md, fontWeight: '700' },
  sectionSub: { color: colors.muted, fontSize: fontSize.sm, marginTop: 2 },
  intro: { color: colors.muted, fontSize: fontSize.sm, lineHeight: 18 },

  panel: {
    backgroundColor: colors.bgElevated,
    borderColor: colors.panelBorder,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginTop: spacing.md,
  },

  kicker: {
    color: colors.muted,
    fontSize: fontSize.xs,
    fontWeight: '600',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  body: { color: colors.textDim, fontSize: fontSize.base, lineHeight: 20 },
  hint: { color: colors.muted, fontSize: fontSize.sm, lineHeight: 17 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  metricCard: {
    flexGrow: 1,
    flexBasis: '47%',
    backgroundColor: colors.bgElevated,
    borderColor: colors.panelBorder,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  metricValue: {
    fontFamily: monoFamily,
    fontSize: fontSize.lg,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    marginTop: 4,
  },
  metricSub: { color: colors.muted, fontSize: fontSize.xs, marginTop: 4, lineHeight: 15 },

  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  pillGlyph: { fontSize: fontSize.xs, fontWeight: '800' },
  pillLabel: { fontSize: fontSize.xs, fontWeight: '600' },

  note: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, marginTop: spacing.md },
  noteText: { color: colors.textDim, fontSize: fontSize.base, lineHeight: 20 },

  button: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    alignItems: 'center',
    // 44pt minimum touch target.
    minHeight: 44,
    justifyContent: 'center',
  },
  buttonPrimary: { backgroundColor: colors.indigo, borderColor: colors.indigo },
  buttonGhost: { borderColor: 'transparent', backgroundColor: 'transparent' },
  buttonLabel: { color: colors.text, fontSize: fontSize.base, fontWeight: '600' },

  segment: {
    flexDirection: 'row',
    backgroundColor: colors.panel,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    padding: 3,
    marginTop: 6,
  },
  segmentItem: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: radius.sm,
    alignItems: 'center',
    // 44pt is Apple's minimum touch target; 40 was measurably under it.
    minHeight: 44,
    justifyContent: 'center',
  },
  segmentItemActive: { backgroundColor: colors.indigo },
  segmentLabel: { color: colors.muted, fontSize: fontSize.sm, fontWeight: '600' },

  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.panel,
    borderColor: colors.panelBorder,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    marginTop: 6,
    minHeight: 44,
  },
  inputRowMultiline: { minHeight: 92, alignItems: 'flex-start' },
  inputPrefix: { color: colors.muted, fontSize: fontSize.base, marginRight: 4 },
  input: {
    flex: 1,
    color: colors.text,
    fontFamily: monoFamily,
    fontSize: fontSize.md,
    paddingVertical: spacing.md,
  },
  inputMultiline: { minHeight: 88, textAlignVertical: 'top', lineHeight: 22 },

  stepperHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: 8 },
  stepperButton: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    backgroundColor: colors.panel,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperGlyph: { color: colors.text, fontSize: fontSize.lg, fontWeight: '600' },
  stepperTrack: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.panelBorder,
    overflow: 'hidden',
  },
  stepperFill: { height: 4, backgroundColor: colors.indigo },

  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    minHeight: 44,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.panelBorderHi,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: colors.indigo, borderColor: colors.indigo },
  checkboxGlyph: { color: colors.bg, fontSize: fontSize.sm, fontWeight: '800' },

  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.panelBorder,
  },
  rowLast: { borderBottomWidth: 0 },
  rowLabel: { color: colors.muted, fontSize: fontSize.sm, flex: 1, lineHeight: 17 },

  loading: { alignItems: 'center', paddingVertical: spacing.xxl },

  accessoryBar: {
    backgroundColor: colors.bgElevated,
    borderTopWidth: 1,
    borderTopColor: colors.panelBorder,
    alignItems: 'flex-end',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  accessoryButton: {
    minHeight: 40,
    minWidth: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accessoryLabel: { color: colors.indigo, fontSize: fontSize.md, fontWeight: '600' },

  errorState: { alignItems: 'center', paddingTop: spacing.xxl, paddingHorizontal: spacing.md },
  errorGlyph: { color: colors.red, fontSize: 40, marginBottom: spacing.md },
  errorTitle: { color: colors.text, fontSize: fontSize.md, fontWeight: '700' },
  errorMessage: {
    color: colors.textDim,
    fontSize: fontSize.base,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  errorHint: {
    color: colors.muted,
    fontSize: fontSize.sm,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: spacing.xl,
  },

  emptyState: { alignItems: 'center', paddingVertical: spacing.xxl, paddingHorizontal: spacing.lg },
  emptyGlyph: { color: colors.muted, fontSize: 30, marginBottom: spacing.sm },
  emptyTitle: { color: colors.textDim, fontSize: fontSize.base, fontWeight: '600' },
  emptyMessage: {
    color: colors.muted,
    fontSize: fontSize.sm,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
});
