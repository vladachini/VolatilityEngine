'use client';

import { T_NEAR_DAYS } from '@volatility/core';
import { IVHistoryChart, TermStructureChart } from '@/components/charts';
import { ControlPanel } from '@/components/ControlPanel';
import { MetricsGrid } from '@/components/MetricsGrid';
import { SignalHero } from '@/components/SignalHero';
import { SizingPanel, TradePlan } from '@/components/TradePlan';
import { Note, Panel, Section } from '@/components/ui';
import { useBootstrap } from '@/hooks/useBootstrap';
import { useEngine } from '@/hooks/useEngine';
import { useEngineStore } from '@/lib/store';

export default function DashboardPage() {
  const { inputs, thresholds, quoteMeta, debitOverride, setDebitOverride } = useEngineStore();
  // Refill the IV history that persistence drops, before anything reads it.
  useBootstrap();
  const { evaluation, plan, sizing, loading, error } = useEngine();

  return (
    <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
      {/* Controls come first in the DOM so keyboard and screen-reader users reach
          the inputs before the results they drive. */}
      <aside aria-label="Inputs and data source">
        <ControlPanel />
      </aside>

      <div className="min-w-0">
        {error && (
          <div className="mb-4">
            <Note tone="bad">{error}</Note>
          </div>
        )}

        <SignalHero result={evaluation} ticker={inputs.ticker} loading={loading} />

        {evaluation && (
          <>
            <Section title="Core & advanced metrics" sub="PRD §2 + §6">
              <MetricsGrid metrics={evaluation.metrics} thresholds={thresholds} />
            </Section>

            <Section title="Volatility structure" sub="the setup, and what the percentile measures">
              <div className="grid gap-4 md:grid-cols-2">
                <Panel className="min-w-0">
                  <TermStructureChart
                    ivNear={inputs.iv_near}
                    iv30={inputs.iv_30}
                    iv45={inputs.iv_45}
                    nearDays={quoteMeta?.days_to_near ?? T_NEAR_DAYS}
                    slope={evaluation.metrics.term_structure_slope}
                  />
                  <p className="mt-2 text-[0.68rem] leading-snug text-muted">
                    Backwardation means the front-week IV is bid up ahead of the print.
                    That premium is what a calendar harvests when it collapses.
                  </p>
                </Panel>
                <Panel className="min-w-0">
                  <IVHistoryChart
                    series={inputs.historical_iv_series}
                    currentIv={inputs.iv_30}
                    percentile={evaluation.metrics.iv_percentile}
                  />
                  {quoteMeta?.iv_history_proxy && (
                    <p className="mt-2 text-[0.68rem] leading-snug text-warn">
                      Proxy series: {quoteMeta.iv_history_proxy}
                    </p>
                  )}
                </Panel>
              </div>
            </Section>
          </>
        )}

        {sizing && <SizingPanel sizing={sizing} />}

        {plan && (
          <TradePlan
            plan={plan}
            spot={inputs.spot}
            debitOverride={debitOverride}
            onDebitChange={setDebitOverride}
          />
        )}
      </div>
    </div>
  );
}
