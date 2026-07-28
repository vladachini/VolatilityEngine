'use client';

import {
  ApiError,
  MAX_PORTFOLIO_FRACTION,
  type MonteCarloResponse,
  PRD_STATS,
  currency,
  percent,
  percentPoints,
} from '@volatility/core';
import { useCallback, useEffect, useState } from 'react';
import { FanChart } from '@/components/charts';
import { api } from '@/lib/api';
import { useEngineStore } from '@/lib/store';
import {
  CardsGrid,
  Checkbox,
  MetricCard,
  Note,
  Panel,
  Section,
  Slider,
  Spinner,
  Toggle,
} from '@/components/ui';

export default function MonteCarloPage() {
  const portfolioValue = useEngineStore((s) => s.portfolioValue);

  const [nTrades, setNTrades] = useState(500);
  const [nPaths, setNPaths] = useState(1000);
  const [sizingMode, setSizingMode] = useState<'cap' | 'kelly'>('cap');
  const [useBacktestStats, setUseBacktestStats] = useState(true);

  const [stats, setStats] = useState(PRD_STATS as { win_rate: number; avg_win: number; avg_loss: number });
  const [kellyFraction, setKellyFraction] = useState(0.0324);
  const [mc, setMc] = useState<MonteCarloResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statsSource, setStatsSource] = useState('PRD constants');

  // Pull the derived edge from the backtest so the simulation runs on measured
  // numbers rather than the PRD's asserted ones.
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
          setStats({
            win_rate: bt.win_rate,
            avg_win: bt.avg_win,
            avg_loss: bt.avg_loss,
          });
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
    const timer = setTimeout(run, 300);
    return () => clearTimeout(timer);
  }, [run]);

  return (
    <Section
      title="Monte Carlo"
      sub="PRD §7 — sequential trades across parallel paths. Risk of Ruin = probability of a ≥50% peak-to-trough drawdown."
    >
      <Panel>
        <div className="grid gap-4 sm:grid-cols-3">
          <Slider
            label="Trades per path"
            value={nTrades}
            onChange={(v) => setNTrades(Math.round(v))}
            min={50}
            max={1000}
            step={50}
          />
          <Slider
            label="Parallel paths"
            value={nPaths}
            onChange={(v) => setNPaths(Math.round(v))}
            min={100}
            max={5000}
            step={100}
            format={(v) => v.toLocaleString()}
          />
          <Toggle
            label="Sizing per trade"
            value={sizingMode}
            onChange={(v) => setSizingMode(v as 'cap' | 'kelly')}
            options={[
              { value: 'cap', label: `${percentPoints(MAX_PORTFOLIO_FRACTION * 100)} cap` },
              { value: 'kelly', label: `Kelly ${percent(kellyFraction, 2)}` },
            ]}
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-panel-border pt-3">
          <Checkbox
            label="Use backtest-derived win/loss stats (else PRD constants)"
            checked={useBacktestStats}
            onChange={setUseBacktestStats}
          />
          <span className="text-[0.7rem] text-muted">
            {statsSource} · p {percentPoints(stats.win_rate * 100)} · +
            {percentPoints(stats.avg_win * 100)} / −{percentPoints(stats.avg_loss * 100)}
          </span>
        </div>
      </Panel>

      {error && (
        <div className="mt-4">
          <Note tone="bad">{error}</Note>
        </div>
      )}

      {loading && !mc && (
        <div className="mt-4">
          <Spinner label="Simulating…" />
        </div>
      )}

      {mc && (
        <>
          <Panel className="mt-4">
            <FanChart
              mc={mc}
              startingCapital={portfolioValue}
              title={`Equity fan (log) — ${percent(sizingFraction, 2)} sizing · ${mc.n_paths.toLocaleString()} paths`}
            />
          </Panel>

          <div className="mt-4">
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
          </div>

          <div className="mt-4">
            <Note>
              Every path uses the same per-trade edge, so this measures sequencing risk — how
              badly an unlucky ordering of the same trades can go — not model risk. The 6% cap
              and the applied-Kelly fraction differ by design: Kelly is the suggestion, 6% is
              the never-exceed ceiling.
            </Note>
          </div>
        </>
      )}
    </Section>
  );
}
