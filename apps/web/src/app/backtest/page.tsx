'use client';

import {
  ApiError,
  type BacktestResponse,
  MAX_PORTFOLIO_FRACTION,
  REAL_EVENT_COLUMNS,
  currency,
  percent,
  percentPoints,
} from '@volatility/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { EquityChart, PnlHistogram } from '@/components/charts';
import { api } from '@/lib/api';
import { useEngineStore } from '@/lib/store';
import {
  Button,
  Note,
  Panel,
  Section,
  Slider,
  Spinner,
  Table,
  Td,
} from '@/components/ui';

export default function BacktestPage() {
  const portfolioValue = useEngineStore((s) => s.portfolioValue);
  const [nEvents, setNEvents] = useState(2000);
  const [perYear, setPerYear] = useState(50);
  const [result, setResult] = useState<BacktestResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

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
    const timer = setTimeout(run, 300);
    return () => clearTimeout(timer);
  }, [run]);

  async function uploadCsv(file: File) {
    setLoading(true);
    try {
      const res = await api.backtestCsv(file, {
        trades_per_year: perYear,
        starting_capital: portfolioValue,
      });
      setResult(res);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not read that CSV.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Section
      title="Backtest"
      sub="Prices an ATM calendar through each earnings event with Black-Scholes to derive the edge — rather than asserting it"
    >
      <Panel>
        <div className="grid gap-4 sm:grid-cols-2">
          <Slider
            label="Earnings events"
            value={nEvents}
            onChange={(v) => setNEvents(Math.round(v))}
            min={200}
            max={5000}
            step={100}
            format={(v) => v.toLocaleString()}
          />
          <Slider
            label="Trades / year (CAGR & Sharpe)"
            value={perYear}
            onChange={(v) => setPerYear(Math.round(v))}
            min={10}
            max={100}
            step={5}
          />
        </div>

        <div className="mt-4 border-t border-panel-border pt-3">
          <p className="kicker">Use real earnings events instead</p>
          <p className="mt-1 text-[0.7rem] leading-snug text-muted">
            CSV columns: <span className="mono">{REAL_EVENT_COLUMNS.join(', ')}</span> — IVs as
            decimals (0.85 = 85%), <span className="mono">realized_move</span> as a signed
            fraction (0.04 = +4%).
          </p>
          <input
            ref={fileInput}
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) uploadCsv(file);
              e.target.value = '';
            }}
          />
          <Button className="mt-2" onClick={() => fileInput.current?.click()}>
            Upload events CSV
          </Button>
        </div>
      </Panel>

      {error && (
        <div className="mt-4">
          <Note tone="bad">{error}</Note>
        </div>
      )}

      {loading && !result && (
        <div className="mt-4">
          <Spinner label="Running backtest…" />
        </div>
      )}

      {result && (
        <>
          <p className="mt-4 text-xs text-muted">
            Source: <span className="text-ink-dim">{result.source}</span>
            {loading && ' · updating…'}
          </p>

          <div className="mt-3 grid gap-4 lg:grid-cols-5">
            <Panel className="min-w-0 p-1 lg:col-span-2">
              <Table
                headers={['Metric', 'Backtest', 'PRD ref']}
                caption="Derived backtest statistics against the PRD's asserted constants"
              >
                <StatRow
                  label="Win rate"
                  value={percent(result.win_rate)}
                  ref_={percent(result.prd_reference.win_rate ?? 0)}
                />
                <StatRow
                  label="Avg win"
                  value={`+${percent(result.avg_win)}`}
                  ref_={`+${percent(result.prd_reference.avg_win ?? 0)}`}
                />
                <StatRow
                  label="Avg loss"
                  value={`−${percent(result.avg_loss)}`}
                  ref_={`−${percent(result.prd_reference.avg_loss ?? 0)}`}
                />
                <StatRow label="Profit factor" value={result.profit_factor.toFixed(2)} ref_="—" />
                <StatRow
                  label="Expectancy / trade"
                  value={`${result.expectancy >= 0 ? '+' : ''}${percent(result.expectancy, 2)}`}
                  ref_="—"
                />
                <StatRow label="CAGR" value={percent(result.cagr)} ref_="—" />
                <StatRow label="Max drawdown" value={percent(result.max_drawdown)} ref_="—" />
                <StatRow label="Sharpe (annual)" value={result.sharpe_annual.toFixed(2)} ref_="—" />
              </Table>

              <p className="px-3 py-3 text-[0.7rem] leading-snug text-muted">
                {result.n_trades.toLocaleString()} valid trades · Empirical Kelly: full{' '}
                <strong className="text-ink-dim">
                  {percent(result.empirical_kelly.full_kelly)}
                </strong>
                , applied 10% →{' '}
                <strong className="text-ink-dim">
                  {percent(result.empirical_kelly.fractional_kelly, 2)}
                </strong>{' '}
                (vs the {percentPoints(MAX_PORTFOLIO_FRACTION * 100)} cap).
              </p>
            </Panel>

            <div className="min-w-0 space-y-4 lg:col-span-3">
              <Panel>
                <EquityChart
                  curve={result.equity_curve}
                  startingCapital={portfolioValue}
                  title={`Equity (log) — ${percentPoints(MAX_PORTFOLIO_FRACTION * 100)} debit sizing · CAGR ${percent(result.cagr)}`}
                />
              </Panel>
              <Panel>
                <PnlHistogram wins={result.win_histogram} losses={result.loss_histogram} />
                <p className="mt-2 text-[0.68rem] leading-snug text-muted">
                  Wins sit right of zero, losses left — the split is positional, not just
                  colored. The loss tail is what large earnings surprises look like.
                </p>
              </Panel>
            </div>
          </div>

          <div className="mt-4">
            <Note>
              Starting capital tracks your dashboard portfolio value ({currency(portfolioValue)}).
              These derived stats — not the PRD constants — are what the Monte Carlo runs on by
              default.
            </Note>
          </div>
        </>
      )}
    </Section>
  );
}

function StatRow({ label, value, ref_ }: { label: string; value: string; ref_: string }) {
  return (
    <tr>
      <Td>{label}</Td>
      <Td mono>{value}</Td>
      <Td mono className="text-muted">
        {ref_}
      </Td>
    </tr>
  );
}
