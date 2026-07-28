'use client';

import {
  CONTRACT_MULTIPLIER,
  KELLY_MULTIPLIER,
  MAX_PORTFOLIO_FRACTION,
  type SizingResponse,
  type TradePlanResponse,
  currency,
  percent,
  percentPoints,
} from '@volatility/core';
import { PayoffChart } from '@/components/charts';
import {
  CardsGrid,
  MetricCard,
  NumberField,
  Note,
  Panel,
  Section,
  Table,
  Td,
} from '@/components/ui';

/**
 * PRD §5 sizing. Shown whatever the signal — the 6% ceiling is information the
 * user needs even when this particular setup does not qualify.
 */
export function SizingPanel({ sizing }: { sizing: SizingResponse }) {
  return (
    <Section title="Position sizing & risk" sub="10% Kelly + hard 6% debit cap · PRD §5">
      <CardsGrid>
        <MetricCard
          label={`Max debit (${percentPoints(MAX_PORTFOLIO_FRACTION * 100)} cap)`}
          value={currency(sizing.max_debit_allocation)}
          sub="hard limit — never exceed"
          tone="bad"
        />
        <MetricCard
          label="Suggested debit"
          value={currency(sizing.suggested_debit_allocation)}
          sub={`applied ${percentPoints(KELLY_MULTIPLIER * 100)} Kelly ≈ ${percent(sizing.fractional_kelly, 2)}`}
          tone="good"
        />
        <MetricCard
          label="Full Kelly f*"
          value={percent(sizing.full_kelly, 2)}
          sub={`p − q/b · b = ${sizing.win_loss_ratio_b.toFixed(2)}`}
        />
        <MetricCard
          label="Per-trade stats"
          value={`${percentPoints(sizing.win_rate * 100)} / +${percentPoints(sizing.avg_win * 100)} / −${percentPoints(sizing.avg_loss * 100)}`}
          sub="win rate · avg win · avg loss (72.5k events)"
        />
      </CardsGrid>

      <div className="mt-3">
        <Note tone="warn">
          Never exceed <strong className="mono">{currency(sizing.max_debit_allocation, 2)}</strong>{' '}
          of total debit on this trade ({percentPoints(MAX_PORTFOLIO_FRACTION * 100)} of
          portfolio). The applied-Kelly suggestion (~{percent(sizing.fractional_kelly, 2)}) is
          the smoother-equity default — the two differ by design.
        </Note>
      </div>
    </Section>
  );
}

/**
 * PRD §4 legs, §6.4 strike tilt, §6.5 exits, and the payoff diagram.
 */
export function TradePlan({
  plan,
  spot,
  debitOverride,
  onDebitChange,
}: {
  plan: TradePlanResponse;
  spot: number;
  debitOverride: number | null;
  onDebitChange: (value: number | null) => void;
}) {
  if (!plan.spread || !plan.exits) {
    return (
      <Section
        title="Proposed trade — Long Calendar Spread"
        sub="PRD §4 + §6.4 strike tilt + §6.5 exits"
      >
        <Note tone="warn">{plan.note}</Note>
      </Section>
    );
  }

  const { spread, position, exits } = plan;

  return (
    <Section
      title="Proposed trade — Long Calendar Spread"
      sub="PRD §4 + §6.4 strike tilt + §6.5 exits"
    >
      {/* min-w-0 on both columns: a grid item defaults to min-width:auto and
          refuses to shrink below its content, which pushes the legs table past
          the viewport on a phone instead of letting it scroll inside its own box. */}
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="min-w-0 space-y-4 lg:col-span-3">
          <Panel className="p-1">
            <Table headers={['Leg', 'Action', 'Strike', 'Expiry']} caption="Trade legs">
              {spread.legs.map((leg) => (
                <tr key={leg.leg}>
                  <Td>{leg.leg}</Td>
                  <Td tone={leg.action === 'SELL' ? 'bad' : 'good'}>
                    <span className="font-semibold">{leg.action}</span>
                  </Td>
                  <Td mono>{currency(leg.strike, 2)}</Td>
                  <Td>{leg.expiry}</Td>
                </tr>
              ))}
            </Table>
          </Panel>

          <p className="text-xs leading-relaxed text-muted">
            Strike <strong className="mono text-ink-dim">{currency(spread.strike, 2)}</strong> ·{' '}
            {spread.rationale}
          </p>

          <Panel>
            <NumberField
              label="Calendar debit per spread ($/share)"
              value={debitOverride ?? plan.debit_per_spread}
              onChange={(v) => onDebitChange(v)}
              step={0.05}
              min={0}
              prefix="$"
              hint={`Black-Scholes estimate: ${currency(plan.estimated_debit, 2)} — overwrite with your broker's quote.`}
            />
            {debitOverride !== null && (
              <button
                type="button"
                className="focusable mt-2 text-[0.7rem] text-accent underline"
                onClick={() => onDebitChange(null)}
              >
                Reset to the model estimate
              </button>
            )}
          </Panel>

          <CardsGrid>
            <MetricCard
              label="Debit / spread"
              value={currency(position.cost_per_spread)}
              sub={`${currency(plan.debit_per_spread, 2)} × ${CONTRACT_MULTIPLIER} multiplier`}
            />
            <MetricCard
              label="Contracts (Kelly)"
              value={String(position.contracts_suggested)}
              sub={`≈ ${currency(position.estimated_cost_suggested)} at risk`}
              tone="good"
            />
            <MetricCard
              label="Contracts (6% max)"
              value={String(position.contracts_max)}
              sub={`≈ ${currency(position.estimated_cost_max)} — ceiling`}
              tone="warn"
            />
          </CardsGrid>

          {plan.note && <Note tone="warn">{plan.note}</Note>}

          <Panel>
            <p className="kicker">Dynamic exit protocol · PRD §6.5</p>
            <div className="mt-2 space-y-0">
              <ExitRow
                label={`Take-profit alert (+${percentPoints(exits.take_profit_low_pct * 100)} on debit)`}
                value={`${currency(exits.take_profit_low_value * CONTRACT_MULTIPLIER)} / spread`}
                tone="good"
              />
              <ExitRow
                label={`Stretch target (+${percentPoints(exits.take_profit_high_pct * 100)} on debit)`}
                value={`${currency(exits.take_profit_high_value * CONTRACT_MULTIPLIER)} / spread`}
                tone="good"
              />
              <ExitRow
                label={`Velocity exit — front IV prints ≤ this in the first 5 min (${percentPoints(exits.velocity_fraction * 100)} of crush)`}
                value={percent(exits.velocity_iv_level, 0)}
                tone="warn"
              />
              <ExitRow
                label="Expected IV crush (front → back)"
                value={`−${percent(exits.expected_iv_crush, 0)} pts`}
              />
              <ExitRow
                label="Max loss (debit paid)"
                value={`${currency(exits.max_loss * CONTRACT_MULTIPLIER)} / spread`}
                tone="bad"
              />
            </div>
            <p className="mt-3 text-[0.68rem] leading-snug text-muted">
              The velocity exit needs a real-time feed to be actionable — Yahoo&apos;s
              15-minute delay cannot resolve the first five minutes after the open.
            </p>
          </Panel>
        </div>

        <div className="min-w-0 lg:col-span-2">
          <Panel>
            <PayoffChart payoff={plan.payoff} spot={spot} strike={spread.strike} />
            <p className="mt-2 text-[0.68rem] leading-snug text-muted">
              Per 1 spread at front-leg expiry, back leg valued at IV<sub>45</sub>. The tent
              peaks at the strike — a calendar wants the underlying to sit still.
            </p>
          </Panel>
        </div>
      </div>
    </Section>
  );
}

function ExitRow({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: 'good' | 'warn' | 'bad';
}) {
  const color =
    tone === 'good'
      ? 'text-good'
      : tone === 'warn'
        ? 'text-warn'
        : tone === 'bad'
          ? 'text-bad'
          : 'text-ink-dim';
  return (
    <div className="flex items-start justify-between gap-4 border-b border-panel-border py-2 last:border-b-0">
      <span className="text-xs leading-snug text-muted">{label}</span>
      <span className={`mono shrink-0 text-sm font-semibold ${color}`}>{value}</span>
    </div>
  );
}
