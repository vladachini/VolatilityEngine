import {
  ApiError,
  type BacktestResponse,
  MAX_PORTFOLIO_FRACTION,
  percent,
  percentPoints,
} from '@volatility/core';
import { colors, fontSize, spacing } from '@volatility/theme';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { EquityChart, PnlHistogram } from '@/components/charts';
import {
  ErrorState,
  Intro,
  Kicker,
  Loading,
  Note,
  Panel,
  Row,
  Screen,
  Stepper,
} from '@/components/ui';
import { api } from '@/lib/api';
import { useEngineStore } from '@/lib/store';

export default function BacktestScreen() {
  const portfolioValue = useEngineStore((s) => s.portfolioValue);
  const [nEvents, setNEvents] = useState(2000);
  const [perYear, setPerYear] = useState(50);
  const [result, setResult] = useState<BacktestResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.backtest({
        n_events: nEvents,
        trades_per_year: perYear,
        starting_capital: portfolioValue,
      });
      setResult(res);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Backtest failed.');
    } finally {
      setLoading(false);
    }
  }, [nEvents, perYear, portfolioValue]);

  useEffect(() => {
    const timer = setTimeout(run, 350);
    return () => clearTimeout(timer);
  }, [run]);

  if (error && !result) {
    return (
      <Screen>
        <ErrorState title="Backtest failed" message={error} onRetry={run} retrying={loading} />
      </Screen>
    );
  }

  return (
    <Screen onRefresh={result ? run : undefined} refreshing={loading && !!result}>
      <Intro>
        Prices an ATM calendar through each event with Black-Scholes to derive the edge, rather
        than asserting it.
      </Intro>

      <Panel>
          <Stepper
            label="Earnings events"
            value={nEvents}
            onChange={setNEvents}
            min={200}
            max={5000}
            step={200}
            format={(v) => v.toLocaleString()}
          />
          <Stepper
            label="Trades / year"
            value={perYear}
            onChange={setPerYear}
            min={10}
            max={100}
            step={5}
          />
      </Panel>

      {loading && !result ? <Loading label="Running backtest…" /> : null}

      {result ? (
        <>
          <Text style={s.source}>
            Source: {result.source}
            {loading ? ' · updating…' : ''}
          </Text>

          <Panel>
            <Kicker>Derived vs PRD constants</Kicker>
            <Row label="Win rate" value={`${percent(result.win_rate)} (PRD 62.0%)`} />
            <Row label="Avg win" value={`+${percent(result.avg_win)} (PRD +45.0%)`} />
            <Row label="Avg loss" value={`−${percent(result.avg_loss)} (PRD −35.0%)`} />
            <Row label="Profit factor" value={result.profit_factor.toFixed(2)} />
            <Row
              label="Expectancy / trade"
              value={`${result.expectancy >= 0 ? '+' : ''}${percent(result.expectancy, 2)}`}
            />
            <Row label="CAGR" value={percent(result.cagr)} />
            <Row label="Max drawdown" value={percent(result.max_drawdown)} tone="warn" />
            <Row label="Sharpe (annual)" value={result.sharpe_annual.toFixed(2)} />
            <Text style={s.note}>
              {result.n_trades.toLocaleString()} valid trades · Empirical Kelly: full{' '}
              {percent(result.empirical_kelly.full_kelly)}, applied 10% →{' '}
              {percent(result.empirical_kelly.fractional_kelly, 2)} (vs the{' '}
              {percentPoints(MAX_PORTFOLIO_FRACTION * 100)} cap).
            </Text>
          </Panel>

          <Panel>
            <EquityChart
              curve={result.equity_curve}
              startingCapital={portfolioValue}
              title={`Equity (log) — CAGR ${percent(result.cagr)}`}
            />
          </Panel>

          <Panel>
            <PnlHistogram wins={result.win_histogram} losses={result.loss_histogram} />
          </Panel>

          <Note>
            These derived stats — not the PRD constants — are what the Monte Carlo tab runs on
            by default. CSV upload of real earnings events is available on the web app.
          </Note>
        </>
      ) : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  source: { color: colors.muted, fontSize: fontSize.sm, marginTop: spacing.lg },
  note: { color: colors.muted, fontSize: fontSize.xs, lineHeight: 16, marginTop: spacing.md },
});
