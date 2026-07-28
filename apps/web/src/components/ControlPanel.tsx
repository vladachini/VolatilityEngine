'use client';

import { ApiError, type ProviderName, millions, relativeDate } from '@volatility/core';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useEngineStore } from '@/lib/store';
import {
  Button,
  NumberField,
  Note,
  Panel,
  Spinner,
  TextField,
  Toggle,
} from '@/components/ui';

/**
 * The sidebar from the Streamlit app: data source, symbol, portfolio value,
 * thresholds, and the manual options-chain inputs.
 */
export function ControlPanel() {
  const {
    inputs,
    thresholds,
    portfolioValue,
    provider,
    quoteMeta,
    setInput,
    setInputs,
    setThreshold,
    setPortfolioValue,
    setProvider,
  } = useEngineStore();

  const [symbol, setSymbol] = useState(inputs.ticker);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [showInputs, setShowInputs] = useState(false);

  async function loadSymbol(target: string, source: ProviderName) {
    if (!target.trim()) return;
    setFetching(true);
    setError(null);
    setFlash(null);
    try {
      const quote = await api.quote(target.trim().toUpperCase(), source);
      setInputs(quote.inputs, quote.meta);
      setSymbol(quote.inputs.ticker);
      const earnings = quote.meta.next_earnings;
      setFlash(
        `Loaded ${quote.inputs.ticker} from ${quote.meta.source}` +
          (earnings ? ` · next earnings ${earnings} (${relativeDate(earnings)})` : '') +
          (quote.meta.cached ? ' · cached' : ''),
      );
    } catch (e) {
      setError(
        e instanceof ApiError ? e.message : 'Fetch failed. Is the API running?',
      );
    } finally {
      setFetching(false);
    }
  }

  async function loadDemo() {
    setFetching(true);
    setError(null);
    try {
      const demo = await api.demoInputs();
      setInputs(demo, { source: 'demo fixture', cached: false });
      setSymbol(demo.ticker);
      setFlash('Loaded the demo ticker — a clean Recommend setup.');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load the demo fixture.');
    } finally {
      setFetching(false);
    }
  }

  return (
    <div className="space-y-3">
      <Panel>
        <Toggle
          label="Data source"
          value={provider}
          onChange={(v) => setProvider(v as ProviderName)}
          options={[
            { value: 'yahoo', label: 'Yahoo' },
            { value: 'ibkr', label: 'IBKR' },
            { value: 'demo', label: 'Demo' },
          ]}
        />

        <div className="mt-3 space-y-2">
          <TextField label="Ticker symbol" value={symbol} onChange={setSymbol} uppercase />
          <div className="flex gap-2">
            <Button
              variant="primary"
              className="flex-1"
              disabled={fetching}
              onClick={() => loadSymbol(symbol, provider)}
            >
              {fetching ? 'Fetching…' : 'Fetch'}
            </Button>
            <Button disabled={fetching} onClick={loadDemo}>
              Demo
            </Button>
          </div>
        </div>

        {fetching && (
          <div className="mt-2">
            <Spinner label={`Fetching ${symbol}…`} />
          </div>
        )}
        {flash && <p className="mt-2 text-[0.7rem] leading-snug text-good">{flash}</p>}
        {error && (
          <div className="mt-2">
            <Note tone="bad">{error}</Note>
          </div>
        )}

        {provider === 'yahoo' && (
          <p className="mt-3 text-[0.68rem] leading-snug text-muted">
            Yahoo is free and keyless but ~15 min delayed, and exposes no IV history —
            the percentile uses a realized-vol proxy. Not suitable for the §6.5
            velocity exit.
          </p>
        )}
        {provider === 'ibkr' && (
          <p className="mt-3 text-[0.68rem] leading-snug text-muted">
            Requires IB Gateway or TWS reachable from the API host. Real-time greeks
            need an OPRA subscription; otherwise data is delayed.
          </p>
        )}
      </Panel>

      <Panel>
        <div className="space-y-3">
          <NumberField
            label="Total portfolio value"
            value={portfolioValue}
            onChange={setPortfolioValue}
            step={1000}
            min={0}
            prefix="$"
          />
          <NumberField
            label="Spot price"
            value={inputs.spot}
            onChange={(v) => setInput('spot', v)}
            step={0.5}
            min={0}
            prefix="$"
          />
        </div>
      </Panel>

      <Panel>
        <details>
          <summary className="focusable cursor-pointer text-sm font-medium text-ink-dim">
            Signal thresholds
          </summary>
          <div className="mt-3 space-y-3">
            <NumberField
              label="Min 30-day ADV (shares)"
              value={thresholds.vol_threshold}
              onChange={(v) => setThreshold('vol_threshold', v)}
              step={100_000}
              min={0}
              hint={`Currently ${millions(thresholds.vol_threshold)} shares`}
            />
            <NumberField
              label="Min IV / RV ratio"
              value={thresholds.iv_rv_threshold}
              onChange={(v) => setThreshold('iv_rv_threshold', v)}
              step={0.05}
              min={0}
            />
            <NumberField
              label="Drift threshold for strike tilt"
              value={thresholds.drift_threshold}
              onChange={(v) => setThreshold('drift_threshold', v)}
              step={0.005}
              min={0}
              hint="PRD §6.4 — |mean drift| above this shifts the strike ±0.5 × EM"
            />
          </div>
        </details>
      </Panel>

      <Panel>
        <button
          type="button"
          className="focusable w-full text-left text-sm font-medium text-ink-dim"
          onClick={() => setShowInputs((v) => !v)}
          aria-expanded={showInputs}
        >
          {showInputs ? '▾' : '▸'} Options-chain &amp; volatility inputs
        </button>

        {showInputs && (
          <div className="mt-3 grid grid-cols-2 gap-3">
            <NumberField
              label="IV — front week"
              value={inputs.iv_near}
              onChange={(v) => setInput('iv_near', v)}
              step={0.01}
              min={0}
            />
            <NumberField
              label="IV — 45+ days"
              value={inputs.iv_45}
              onChange={(v) => setInput('iv_45', v)}
              step={0.01}
              min={0}
            />
            <NumberField
              label="IV — 30 day"
              value={inputs.iv_30}
              onChange={(v) => setInput('iv_30', v)}
              step={0.01}
              min={0}
            />
            <NumberField
              label="RV — 30 day"
              value={inputs.rv_30}
              onChange={(v) => setInput('rv_30', v)}
              step={0.01}
              min={0}
            />
            <NumberField
              label="ATM call"
              value={inputs.atm_call}
              onChange={(v) => setInput('atm_call', v)}
              step={0.05}
              min={0}
              prefix="$"
            />
            <NumberField
              label="ATM put"
              value={inputs.atm_put}
              onChange={(v) => setInput('atm_put', v)}
              step={0.05}
              min={0}
              prefix="$"
            />
            <NumberField
              label="30-day ADV"
              value={inputs.volume}
              onChange={(v) => setInput('volume', Math.round(v))}
              step={100_000}
              min={0}
            />
            <NumberField
              label="Quarterly drift"
              value={inputs.drift}
              onChange={(v) => setInput('drift', v)}
              step={0.005}
              hint="signed, e.g. 0.02"
            />
          </div>
        )}
      </Panel>

      {quoteMeta && (
        <Panel>
          <p className="kicker">Data source</p>
          <dl className="mt-2 space-y-1 text-[0.7rem] text-muted">
            <MetaRow label="Source" value={quoteMeta.source} />
            {quoteMeta.atm_strike != null && (
              <MetaRow label="ATM strike" value={`$${quoteMeta.atm_strike}`} />
            )}
            {quoteMeta.near_expiry && (
              <MetaRow
                label="Front expiry"
                value={`${quoteMeta.near_expiry} (${quoteMeta.days_to_near}d)`}
              />
            )}
            {quoteMeta.exp_45 && (
              <MetaRow
                label="Back expiry"
                value={`${quoteMeta.exp_45} (${quoteMeta.days_to_45leg}d)`}
              />
            )}
            {quoteMeta.next_earnings && (
              <MetaRow
                label="Next earnings"
                value={`${quoteMeta.next_earnings} · ${relativeDate(quoteMeta.next_earnings)}`}
              />
            )}
            {quoteMeta.iv_history_proxy && (
              <MetaRow label="IV history" value={quoteMeta.iv_history_proxy} />
            )}
          </dl>
        </Panel>
      )}
    </div>
  );
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt>{label}</dt>
      <dd className="mono text-right text-ink-dim">{value}</dd>
    </div>
  );
}
