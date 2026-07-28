import {
  ApiError,
  type ProviderName,
  millions,
  relativeDate,
} from '@volatility/core';
import { colors, fontSize, spacing } from '@volatility/theme';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Body,
  Button,
  Intro,
  Kicker,
  Note,
  NumberField,
  Panel,
  Row,
  Screen,
  Section,
  SegmentedControl,
  TextField,
} from '@/components/ui';
import { API_BASE_URL, api } from '@/lib/api';
import { useEngineStore } from '@/lib/store';

/**
 * The Streamlit sidebar, as its own tab: data source, symbol, portfolio value,
 * signal thresholds, and manual chain overrides.
 */
export default function SettingsScreen() {
  const {
    inputs,
    thresholds,
    portfolioValue,
    provider,
    quoteMeta,
    debitOverride,
    setInput,
    setInputs,
    setThreshold,
    setPortfolioValue,
    setProvider,
    setDebitOverride,
  } = useEngineStore();

  const [symbol, setSymbol] = useState(inputs.ticker);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function fetchQuote() {
    if (!symbol.trim()) return;
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const quote = await api.quote(symbol.trim().toUpperCase(), provider);
      setInputs(quote.inputs, quote.meta);
      setSymbol(quote.inputs.ticker);
      const earnings = quote.meta.next_earnings;
      setStatus(
        `Loaded ${quote.inputs.ticker} from ${quote.meta.source}` +
          (earnings ? ` · next earnings ${earnings} (${relativeDate(earnings)})` : ''),
      );
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Fetch failed.');
    } finally {
      setBusy(false);
    }
  }

  async function loadDemo() {
    setBusy(true);
    setError(null);
    try {
      const demo = await api.demoInputs();
      setInputs(demo, { source: 'demo fixture', cached: false });
      setSymbol(demo.ticker);
      setStatus('Loaded the demo ticker — a clean Recommend setup.');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load the demo fixture.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Intro>
        Everything the engine evaluates. Fetch a symbol, or override the chain by hand.
      </Intro>

      <Section title="Data source">
        <Panel>
          <SegmentedControl
            label="Provider"
            value={provider}
            onChange={(v) => setProvider(v as ProviderName)}
            options={[
              { value: 'yahoo', label: 'Yahoo' },
              { value: 'ibkr', label: 'IBKR' },
              { value: 'demo', label: 'Demo' },
            ]}
          />

          <View style={{ marginTop: spacing.lg }}>
            <TextField
              label="Ticker symbol"
              value={symbol}
              onChange={setSymbol}
              onSubmit={fetchQuote}
              returnKeyType="search"
              placeholder="AAPL"
            />
            <View style={s.buttonRow}>
              <Button
                label={busy ? 'Fetching…' : 'Fetch'}
                variant="primary"
                onPress={fetchQuote}
                disabled={busy}
                style={{ flex: 1 }}
              />
              <Button label="Demo" onPress={loadDemo} disabled={busy} />
            </View>
          </View>

          {status ? <Text style={s.ok}>{status}</Text> : null}
          {error ? <Note tone="bad">{error}</Note> : null}

          {provider === 'yahoo' ? (
            <Text style={s.caveat}>
              Free and keyless, but ~15 min delayed and with no IV history — the percentile
              falls back to a realized-vol proxy. Not usable for the §6.5 velocity exit.
            </Text>
          ) : null}
          {provider === 'ibkr' ? (
            <Text style={s.caveat}>
              Requires IB Gateway or TWS reachable from the API host. Real-time greeks need an
              OPRA subscription; otherwise the feed is delayed.
            </Text>
          ) : null}
        </Panel>

        {quoteMeta ? (
          <Panel>
            <Kicker>Last fetch</Kicker>
            <View style={{ marginTop: spacing.sm }}>
              <Row label="Source" value={quoteMeta.source} />
              {quoteMeta.atm_strike != null ? (
                <Row label="ATM strike" value={`$${quoteMeta.atm_strike}`} />
              ) : null}
              {quoteMeta.near_expiry ? (
                <Row
                  label="Front expiry"
                  value={`${quoteMeta.near_expiry} (${quoteMeta.days_to_near}d)`}
                />
              ) : null}
              {quoteMeta.exp_45 ? (
                <Row
                  label="Back expiry"
                  value={`${quoteMeta.exp_45} (${quoteMeta.days_to_45leg}d)`}
                />
              ) : null}
              {quoteMeta.next_earnings ? (
                <Row label="Next earnings" value={quoteMeta.next_earnings} last />
              ) : null}
            </View>
          </Panel>
        ) : null}
      </Section>

      <Section title="Portfolio">
        <Panel>
          <NumberField
            label="Total portfolio value"
            value={portfolioValue}
            onChange={setPortfolioValue}
            prefix="$"
            hint="Drives the 6% debit cap and the Kelly suggestion."
          />
          <NumberField
            label="Spot price"
            value={inputs.spot}
            onChange={(v) => setInput('spot', v)}
            prefix="$"
          />
          <NumberField
            label="Calendar debit per spread (override)"
            value={debitOverride ?? 0}
            onChange={(v) => setDebitOverride(v > 0 ? v : null)}
            prefix="$"
            hint="Set to 0 to use the Black-Scholes estimate."
          />
        </Panel>
      </Section>

      <Section title="Signal thresholds" sub="PRD §3 gates">
        <Panel>
          <NumberField
            label="Min 30-day ADV (shares)"
            value={thresholds.vol_threshold}
            onChange={(v) => setThreshold('vol_threshold', Math.round(v))}
            hint={`Currently ${millions(thresholds.vol_threshold)} shares`}
          />
          <NumberField
            label="Min IV / RV ratio"
            value={thresholds.iv_rv_threshold}
            onChange={(v) => setThreshold('iv_rv_threshold', v)}
          />
          <NumberField
            label="Drift threshold for strike tilt"
            value={thresholds.drift_threshold}
            onChange={(v) => setThreshold('drift_threshold', v)}
            hint="PRD §6.4 — |mean drift| above this shifts the strike ±0.5 × EM"
          />
        </Panel>
      </Section>

      <Section title="Options-chain inputs" sub="manual overrides">
        <Panel>
          <NumberField
            label="IV — front week"
            value={inputs.iv_near}
            onChange={(v) => setInput('iv_near', v)}
          />
          <NumberField
            label="IV — 45+ days"
            value={inputs.iv_45}
            onChange={(v) => setInput('iv_45', v)}
          />
          <NumberField
            label="IV — 30 day"
            value={inputs.iv_30}
            onChange={(v) => setInput('iv_30', v)}
          />
          <NumberField
            label="RV — 30 day"
            value={inputs.rv_30}
            onChange={(v) => setInput('rv_30', v)}
          />
          <NumberField
            label="ATM call"
            value={inputs.atm_call}
            onChange={(v) => setInput('atm_call', v)}
            prefix="$"
          />
          <NumberField
            label="ATM put"
            value={inputs.atm_put}
            onChange={(v) => setInput('atm_put', v)}
            prefix="$"
          />
          <NumberField
            label="30-day ADV"
            value={inputs.volume}
            onChange={(v) => setInput('volume', Math.round(v))}
          />
          <NumberField
            label="Quarterly drift (signed)"
            value={inputs.drift}
            onChange={(v) => setInput('drift', v)}
            hint="e.g. 0.02 for +2%"
          />
        </Panel>
      </Section>

      <Section title="Connection">
        <Panel>
          <Body dim>API endpoint</Body>
          <Text style={s.endpoint}>{API_BASE_URL}</Text>
          <Text style={s.caveat}>
            Set EXPO_PUBLIC_API_URL to point at a different host. On a physical device the URL
            is derived from the Expo dev server&apos;s LAN address automatically.
          </Text>
        </Panel>
      </Section>
    </Screen>
  );
}

const s = StyleSheet.create({
  buttonRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  ok: { color: colors.green, fontSize: fontSize.sm, lineHeight: 17, marginTop: spacing.md },
  caveat: { color: colors.muted, fontSize: fontSize.xs, lineHeight: 16, marginTop: spacing.md },
  endpoint: {
    color: colors.cyan,
    fontSize: fontSize.sm,
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
});
