'use client';

import {
  ApiError,
  DEFAULT_WATCHLIST,
  type ScanRow,
  parseSymbols,
  percentPoints,
  relativeDate,
} from '@volatility/core';
import { signalColors } from '@volatility/theme';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useEngineStore } from '@/lib/store';
import { Button, Note, Panel, Section, Spinner, Table, Td } from '@/components/ui';

export default function ScannerPage() {
  const { thresholds, provider, setInputs } = useEngineStore();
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

  async function loadIntoEngine(symbol: string) {
    setLoadingSymbol(symbol);
    try {
      const quote = await api.quote(symbol, provider === 'demo' ? 'yahoo' : provider);
      setInputs(quote.inputs, quote.meta);
      setFatal(null);
    } catch (e) {
      setFatal(e instanceof ApiError ? e.message : `Could not load ${symbol}.`);
    } finally {
      setLoadingSymbol(null);
    }
  }

  return (
    <Section
      title="Scanner"
      sub="Rank a watchlist by signal → conviction → IV percentile. Uses your dashboard thresholds."
    >
      <Panel>
        <label className="block">
          <span className="kicker">Tickers (comma or space separated)</span>
          <textarea
            className="focusable mt-1 h-20 w-full resize-y rounded-lg border border-panel-border bg-elevated/60 px-3 py-2 text-sm mono uppercase text-ink focus:border-accent"
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
          />
        </label>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button variant="primary" onClick={runScan} disabled={scanning || symbols.length === 0}>
            {scanning ? 'Scanning…' : `Scan ${symbols.length} ticker${symbols.length === 1 ? '' : 's'}`}
          </Button>
          {scanning && <Spinner label="Fetching chains…" />}
          <span className="text-[0.7rem] text-muted">
            Fetches run concurrently and share the server-side quote cache.
          </span>
        </div>
      </Panel>

      {fatal && (
        <div className="mt-4">
          <Note tone="bad">{fatal}</Note>
        </div>
      )}

      {rows.length > 0 && (
        <Panel className="mt-4 p-1">
          <Table
            headers={[
              'Ticker',
              'Signal',
              'Conviction',
              'Slope',
              'IV/RV',
              'IV %ile',
              'EM %',
              'ADV (M)',
              'Next earnings',
              '',
            ]}
            caption="Scan results ranked by signal, conviction, then IV percentile"
          >
            {rows.map((row) => (
              <tr key={row.ticker}>
                <Td mono className="font-semibold">
                  {row.ticker}
                </Td>
                <Td>
                  {/* Text label carries the verdict; the dot is redundant color. */}
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ background: signalColors[row.signal] }}
                    />
                    <span style={{ color: signalColors[row.signal] }}>{row.signal}</span>
                  </span>
                </Td>
                <Td>{row.conviction ?? '—'}</Td>
                <Td mono tone={row.slope > 0 ? 'good' : 'bad'}>
                  {row.slope > 0 ? '+' : ''}
                  {row.slope.toFixed(3)}
                </Td>
                <Td mono>{row.iv_rv.toFixed(2)}</Td>
                <Td mono>{percentPoints(row.iv_percentile)}</Td>
                <Td mono>{row.expected_move_pct.toFixed(1)}%</Td>
                <Td mono>{row.adv_millions.toFixed(1)}</Td>
                <Td>
                  {row.next_earnings ? (
                    <span title={relativeDate(row.next_earnings) ?? undefined}>
                      {row.next_earnings}
                    </span>
                  ) : (
                    '—'
                  )}
                </Td>
                <Td>
                  <Button
                    variant="ghost"
                    disabled={loadingSymbol === row.ticker}
                    onClick={() => loadIntoEngine(row.ticker)}
                  >
                    {loadingSymbol === row.ticker ? 'Loading…' : 'Load →'}
                  </Button>
                </Td>
              </tr>
            ))}
          </Table>
        </Panel>
      )}

      {errors.length > 0 && (
        <div className="mt-4">
          <Panel>
            <p className="kicker">Symbols that failed</p>
            <ul className="mt-2 space-y-1">
              {errors.map((err) => (
                <li key={err} className="text-[0.7rem] leading-snug text-muted">
                  {err}
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      )}

      {rows.length === 0 && !scanning && !fatal && (
        <div className="mt-4">
          <Note>
            Enter a watchlist and run a scan. Results load straight into the dashboard so you
            can structure the trade without re-entering anything.
          </Note>
        </div>
      )}
    </Section>
  );
}
