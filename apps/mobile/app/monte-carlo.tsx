import {
  ApiError,
  MAX_PORTFOLIO_FRACTION,
  type MonteCarloResponse,
  PRD_STATS,
  currency,
  percent,
  percentPoints,
} from '@volatility/core';
import { colors, fontSize, spacing } from '@volatility/theme';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { FanChart } from '@/components/charts';
import {
  CardsGrid,
  ErrorState,
  Intro,
  Loading,
  MetricCard,
  Note,
  Panel,
  Screen,
  SegmentedControl,
  Stepper,
  Switch,
} from '@/components/ui';
import { api } from '@/lib/api';
import { useEngineStore } from '@/lib/store';

export default function MonteCarloScreen() {
  const portfolioValue = useEngineStore((s) => s.portfolioValue);

  const [nTrades, setNTrades] = useState(500);
  const [nPaths, setNPaths] = useState(1000);
  const [sizingMode, setSizingMode] = useState<'cap' | 'kelly'>('cap');
  const [useBacktestStats, setUseBacktestStats] = useState(true);

  const [stats, setStats] = useState<{ win_rate: number; avg_win: number; avg_loss: number }>({
    ...PRD_STATS,
  });
  const [kellyFraction, setKellyFraction] = useState(0.0324);
  const [statsSource, setStatsSource] = useState('PRD constants');
  const [mc, setMc] = useState<MonteCarloResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [bt, sizing] = await Promise.all([
          api.backtest({ n_events: 2000, starting_capital: portfolioValue }),
          api.sizing(portfolioValue),
        ]);
        if (cancelled) return;
        setKellyFraction(sizing.fractional_kelly);
        if (useBacktestStats) {
          setStats({ win_rate: bt.win_rate, avg_win: bt.avg_win, avg_loss: bt.avg_loss });
          setStatsSource(`backtest-derived · ${bt.n_trades.toLocaleString()} trades`);
        } else {
          setStats({ ...PRD_STATS });
          setStatsSource('PRD constants (72.5k events)');
        }
      } catch {
        if (!cancelled) {
          setStats({ ...PRD_STATS });
          setStatsSource('PRD constants (backtest unavailable)');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [useBacktestStats, portfolioValue]);

  const sizingFraction = sizingMode === 'cap' ? MAX_PORTFOLIO_FRACTION : kellyFraction;

  const run = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.monteCarlo({
        starting_capital: portfolioValue,
        win_rate: stats.win_rate,
        avg_win: stats.avg_win,
        avg_loss: stats.avg_loss,
        sizing_fraction: sizingFraction,
        n_trades: nTrades,
        n_paths: nPaths,
      });
      setMc(res);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Monte Carlo failed.');
    } finally {
      setLoading(false);
    }
  }, [portfolioValue, stats, sizingFraction, nTrades, nPaths]);

  useEffect(() => {
    const timer = setTimeout(run, 350);
    return () => clearTimeout(timer);
  }, [run]);

  if (error && !mc) {
    return (
      <Screen>
        <ErrorState title="Simulation failed" message={error} onRetry={run} retrying={loading} />
      </Screen>
    );
  }

  return (
    <Screen onRefresh={mc ? run : undefined} refreshing={loading && !!mc}>
      <Intro>
        PRD §7 — Risk of Ruin is the probability of a ≥50% peak-to-trough drawdown.
      </Intro>

      <Panel>
          <Stepper
            label="Trades per path"
            value={nTrades}
            onChange={setNTrades}
            min={50}
            max={1000}
            step={50}
          />
          <Stepper
            label="Parallel paths"
            value={nPaths}
            onChange={setNPaths}
            min={100}
            max={5000}
            step={250}
            format={(v) => v.toLocaleString()}
          />
          <SegmentedControl
            label="Sizing per trade"
            value={sizingMode}
            onChange={(v) => setSizingMode(v as 'cap' | 'kelly')}
            options={[
              { value: 'cap', label: `${percentPoints(MAX_PORTFOLIO_FRACTION * 100)} cap` },
              { value: 'kelly', label: `Kelly ${percent(kellyFraction, 2)}` },
            ]}
          />
          <Switch
            label="Use backtest-derived win/loss stats"
            value={useBacktestStats}
            onChange={setUseBacktestStats}
          />
          <Text style={s.stats}>
            {statsSource} · p {percentPoints(stats.win_rate * 100)} · +
            {percentPoints(stats.avg_win * 100)} / −{percentPoints(stats.avg_loss * 100)}
          </Text>
      </Panel>

      {loading && !mc ? <Loading label="Simulating…" /> : null}

      {mc ? (
        <>
          <Panel>
            <FanChart
              mc={mc}
              startingCapital={portfolioValue}
              title={`Equity fan (log) — ${percent(sizingFraction, 2)} sizing`}
            />
          </Panel>

          <CardsGrid>
            <MetricCard
              label="Median final equity"
              value={currency(mc.median_final_equity)}
              sub={`start ${currency(portfolioValue)} · ${mc.n_trades} trades`}
              tone="accent"
            />
            <MetricCard
              label="Risk of ruin"
              value={percent(mc.risk_of_ruin, 2)}
              sub="P(≥50% drawdown) · target < 5%"
              tone={mc.risk_of_ruin < 0.05 ? 'good' : 'bad'}
            />
            <MetricCard
              label="P(finish below start)"
              value={percent(mc.prob_below_start, 2)}
              sub={`across ${mc.n_paths.toLocaleString()} paths`}
              tone={mc.prob_below_start < 0.05 ? 'good' : 'warn'}
            />
          </CardsGrid>

          <Note>
            Every path uses the same per-trade edge, so this measures sequencing risk — how badly
            an unlucky ordering of the same trades can go — not model risk.
          </Note>
        </>
      ) : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  stats: { color: colors.muted, fontSize: fontSize.xs, lineHeight: 16, marginTop: spacing.sm },
});
