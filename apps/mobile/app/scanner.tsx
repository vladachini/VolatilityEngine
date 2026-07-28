import {
  ApiError,
  DEFAULT_WATCHLIST,
  type ScanRow,
  parseSymbols,
  percentPoints,
} from '@volatility/core';
import { colors, fontSize, radius, signalColors, spacing } from '@volatility/theme';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  Button,
  EmptyState,
  ErrorState,
  Intro,
  Kicker,
  Loading,
  Mono,
  Panel,
  Screen,
  TextField,
} from '@/components/ui';
import { api } from '@/lib/api';
import { useEngineStore } from '@/lib/store';

export default function ScannerScreen() {
  const { thresholds, provider, setInputs } = useEngineStore();
  const router = useRouter();
  const [raw, setRaw] = useState(DEFAULT_WATCHLIST.join(', '));
  const [rows, setRows] = useState<ScanRow[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [scanning, setScanning] = useState(false);
  const [fatal, setFatal] = useState<string | null>(null);
  const [loadingSymbol, setLoadingSymbol] = useState<string | null>(null);

  const symbols = parseSymbols(raw);

  async function runScan() {
    if (symbols.length === 0) return;
    setScanning(true);
    setFatal(null);
    try {
      const result = await api.scan({
        symbols,
        thresholds,
        provider: provider === 'demo' ? 'yahoo' : provider,
      });
      setRows(result.rows);
      setErrors(result.errors);
    } catch (e) {
      setFatal(e instanceof ApiError ? e.message : 'Scan failed.');
    } finally {
      setScanning(false);
    }
  }

  /**
   * Loading a scan result jumps to the Signal tab.
   *
   * Tapping a row used to update state and leave the user staring at the same
   * list, with no sign anything happened — they had to know to switch tabs.
   */
  async function loadIntoEngine(symbol: string) {
    setLoadingSymbol(symbol);
    try {
      const quote = await api.quote(symbol, provider === 'demo' ? 'yahoo' : provider);
      setInputs(quote.inputs, quote.meta);
      setFatal(null);
      router.push('/');
    } catch (e) {
      setFatal(e instanceof ApiError ? e.message : `Could not load ${symbol}.`);
    } finally {
      setLoadingSymbol(null);
    }
  }

  if (fatal && rows.length === 0) {
    return (
      <Screen>
        <ErrorState title="Scan failed" message={fatal} onRetry={runScan} retrying={scanning} />
      </Screen>
    );
  }

  return (
    <Screen
      onRefresh={rows.length > 0 ? runScan : undefined}
      refreshing={scanning && rows.length > 0}
    >
      <Intro>Ranked by signal → conviction → IV percentile, using your thresholds.</Intro>

      <Panel>
        <TextField
          label={`Watchlist · ${symbols.length} ticker${symbols.length === 1 ? '' : 's'}`}
          value={raw}
          onChange={setRaw}
          onSubmit={runScan}
          returnKeyType="search"
          multiline
          placeholder="AAPL, MSFT, NVDA"
          autoCapitalize="characters"
        />
        <Button
          label={scanning ? 'Scanning…' : `Scan ${symbols.length} ticker${symbols.length === 1 ? '' : 's'}`}
          variant="primary"
          onPress={runScan}
          disabled={scanning || symbols.length === 0}
        />
      </Panel>

      {scanning && rows.length === 0 ? <Loading label="Fetching option chains…" /> : null}

      {rows.map((row) => {
        const color = signalColors[row.signal];
        return (
          <Pressable
            key={row.ticker}
            onPress={() => loadIntoEngine(row.ticker)}
            accessibilityRole="button"
            accessibilityLabel={`${row.ticker}, ${row.signal}. Tap to load into the dashboard.`}
            style={({ pressed }) => [s.card, pressed && { opacity: 0.7 }]}
          >
            <View style={s.cardHeader}>
              <Mono size={fontSize.md} bold>
                {row.ticker}
              </Mono>
              <View style={s.signalWrap}>
                <View style={[s.dot, { backgroundColor: color }]} />
                {/* Word, not just the dot — the verdict must survive colorblindness. */}
                <Text style={[s.signalText, { color }]}>{row.signal}</Text>
                {row.conviction ? (
                  <Text style={s.conviction}>· {row.conviction}</Text>
                ) : null}
              </View>
            </View>

            <View style={s.statRow}>
              <Stat label="Slope" value={`${row.slope > 0 ? '+' : ''}${row.slope.toFixed(3)}`} />
              <Stat label="IV/RV" value={row.iv_rv.toFixed(2)} />
              <Stat label="IV %ile" value={percentPoints(row.iv_percentile)} />
              <Stat label="EM %" value={`${row.expected_move_pct.toFixed(1)}%`} />
              <Stat label="ADV" value={`${row.adv_millions.toFixed(1)}M`} />
            </View>

            <Text style={s.earnings}>
              {row.next_earnings ? `Next earnings ${row.next_earnings}` : 'Earnings date unknown'}
              {loadingSymbol === row.ticker ? ' · loading…' : ' · tap to load'}
            </Text>
          </Pressable>
        );
      })}

      {errors.length > 0 ? (
        <Panel>
          <Kicker>Symbols that failed</Kicker>
          {errors.map((err) => (
            <Text key={err} style={s.error}>
              {err}
            </Text>
          ))}
        </Panel>
      ) : null}

      {rows.length === 0 && !scanning ? (
        <EmptyState
          glyph="⌕"
          title="No scan yet"
          message="Scan your watchlist to rank it. Tap any result to load it into the Signal tab and structure the trade."
        />
      ) : null}
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.stat}>
      <Text style={s.statLabel}>{label}</Text>
      <Mono size={fontSize.sm}>{value}</Mono>
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: colors.bgElevated,
    borderColor: colors.panelBorder,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginTop: spacing.md,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  signalWrap: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  signalText: { fontSize: fontSize.sm, fontWeight: '700' },
  conviction: { color: colors.muted, fontSize: fontSize.xs },
  statRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.lg,
    marginTop: spacing.md,
  },
  stat: { minWidth: 54 },
  statLabel: { color: colors.muted, fontSize: fontSize.xs, marginBottom: 2 },
  earnings: { color: colors.muted, fontSize: fontSize.xs, marginTop: spacing.md },
  error: { color: colors.muted, fontSize: fontSize.xs, lineHeight: 16, marginTop: 4 },
});
