'use client';

import {
  IV_PERCENTILE_FLOOR,
  type Metrics,
  type Thresholds,
  currency,
  millions,
  percent,
  percentPoints,
  ratio,
  signed,
} from '@volatility/core';
import { useState } from 'react';
import { Button, CardsGrid, MetricCard, Table, Td } from '@/components/ui';

/**
 * PRD §2 + §6 metrics.
 *
 * Cards for scanning, plus a table view — the table is the accessible fallback
 * the charts and colored cards lean on, and it's how you copy exact numbers.
 */
export function MetricsGrid({
  metrics,
  thresholds,
}: {
  metrics: Metrics;
  thresholds: Thresholds;
}) {
  const [showTable, setShowTable] = useState(false);
  const slope = metrics.term_structure_slope;

  return (
    <>
      <CardsGrid>
        <MetricCard
          label="Term slope"
          value={signed(slope)}
          sub="IV_near − IV_45 · backwardation > 0"
          tone={slope > 0 ? 'good' : 'bad'}
        />
        <MetricCard
          label="IV / RV"
          value={ratio(metrics.iv_rv_ratio)}
          sub={`need > ${thresholds.iv_rv_threshold.toFixed(2)}`}
          tone={metrics.iv_rv_ratio > thresholds.iv_rv_threshold ? 'good' : 'bad'}
        />
        <MetricCard
          label="IV percentile"
          value={percentPoints(metrics.iv_percentile)}
          sub={`252-day window · need ≥ ${IV_PERCENTILE_FLOOR}%`}
          tone={metrics.iv_percentile >= IV_PERCENTILE_FLOOR ? 'good' : 'bad'}
        />
        <MetricCard
          label="Expected move"
          value={currency(metrics.expected_move_dollars, 2)}
          sub={`${percent(metrics.expected_move_pct)} of spot · 0.85 × straddle`}
          tone="accent"
        />
        <MetricCard
          label="Hist. earnings move"
          value={percent(metrics.historical_move_mean)}
          sub="mean |move|, last 4–8 quarters"
        />
        <MetricCard
          label="Magnitude premium"
          value={metrics.magnitude_premium_detected ? 'Yes' : 'No'}
          sub="EM > 1.25 × historical move"
          tone={metrics.magnitude_premium_detected ? 'warn' : 'neutral'}
        />
        <MetricCard
          label="30-day ADV"
          value={millions(metrics.avg_30day_volume)}
          sub={`need > ${millions(thresholds.vol_threshold)} shares`}
          tone={metrics.avg_30day_volume > thresholds.vol_threshold ? 'good' : 'bad'}
        />
      </CardsGrid>

      <div className="mt-3">
        <Button variant="ghost" onClick={() => setShowTable((v) => !v)}>
          {showTable ? '▾ Hide table view' : '▸ Table view'}
        </Button>
      </div>

      {showTable && (
        <div className="panel mt-2 p-1">
          <Table headers={['Metric', 'Value']} caption="Core and advanced metrics">
            {(
              [
                ['Term Structure Slope (IV_near − IV_45)', signed(slope, 4)],
                ['IV / RV Ratio', ratio(metrics.iv_rv_ratio)],
                ['IV Percentile (252d)', percentPoints(metrics.iv_percentile, 1)],
                ['Expected Move ($, 1σ)', currency(metrics.expected_move_dollars, 2)],
                ['Expected Move (% of spot)', percent(metrics.expected_move_pct, 2)],
                ['Historical Move Mean (%)', percent(metrics.historical_move_mean, 2)],
                [
                  'Earnings Magnitude Premium (EM > hist × 1.25)',
                  metrics.magnitude_premium_detected ? 'Yes' : 'No',
                ],
                ['30-day Avg Daily Volume', metrics.avg_30day_volume.toLocaleString()],
              ] as const
            ).map(([label, value]) => (
              <tr key={label}>
                <Td>{label}</Td>
                <Td mono>{value}</Td>
              </tr>
            ))}
          </Table>
        </div>
      )}
    </>
  );
}
