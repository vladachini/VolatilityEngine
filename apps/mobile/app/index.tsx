import {
  CONTRACT_MULTIPLIER,
  IV_PERCENTILE_FLOOR,
  KELLY_MULTIPLIER,
  MAX_PORTFOLIO_FRACTION,
  T_NEAR_DAYS,
  currency,
  gateTone,
  millions,
  percent,
  percentPoints,
  ratio,
  signed,
  timeAgo,
} from '@volatility/core';
import { colors, fontSize, radius, signalColors, spacing } from '@volatility/theme';
import { useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  IVHistoryChart,
  PayoffChart,
  TermStructureChart,
} from '@/components/charts';
import {
  Body,
  Button,
  CardsGrid,
  ErrorState,
  Kicker,
  Loading,
  MetricCard,
  Note,
  Panel,
  Pill,
  Row,
  Screen,
  Section,
} from '@/components/ui';
import { useBootstrap, useEngine } from '@/hooks/useEngine';
import { useEngineStore } from '@/lib/store';

export default function DashboardScreen() {
  const { inputs, thresholds, quoteMeta, portfolioValue, debitOverride, setDebitOverride } =
    useEngineStore();
  const navigation = useNavigation();
  useBootstrap();
  const { evaluation, plan, sizing, loading, error, refresh, refreshing, updatedAt } = useEngine();

  // Re-render once a minute so the "updated Nm ago" label stays honest instead of
  // freezing at whatever it said when the data last changed.
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
  }, []);

  // Show the symbol in the header — on a phone that is the only always-visible
  // place to confirm what you are looking at. `headerTitle`, not `title`: the
  // latter also renames the tab-bar item, so the "Signal" tab would take on the
  // ticker's name.
  useEffect(() => {
    navigation.setOptions({
      headerTitle: inputs.ticker ? `${inputs.ticker} · Signal` : 'Signal',
    });
  }, [inputs.ticker, navigation]);

  if (error) {
    return (
      <Screen>
        <ErrorState message={error} onRetry={refresh} retrying={refreshing} />
      </Screen>
    );
  }

  if (!evaluation || !sizing) {
    return (
      <Screen>
        <Loading label="Evaluating…" />
      </Screen>
    );
  }

  const m = evaluation.metrics;
  const color = signalColors[evaluation.signal];
  const freshness = timeAgo(updatedAt);
  const isDelayed = quoteMeta?.source?.includes('delayed') ?? false;

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      {/* Signal banner — PRD §8 */}
      <View
        style={[s.hero, { borderColor: `${color}55`, backgroundColor: `${color}0f` }]}
        accessibilityLiveRegion="polite"
      >
        <View style={s.heroRow}>
          <Text style={[s.signal, { color }]}>{evaluation.signal.toUpperCase()}</Text>
          <Text style={s.ticker}>{inputs.ticker}</Text>
          {evaluation.conviction ? (
            <View style={[s.badge, { borderColor: `${color}66` }]}>
              <Text style={[s.badgeText, { color }]}>
                {evaluation.conviction === 'High' ? 'High conviction' : 'Standard'}
              </Text>
            </View>
          ) : null}
        </View>
        <Text style={s.reason}>{evaluation.reason}</Text>
        <View style={s.pills}>
          {evaluation.checks.map((check) => (
            <Pill
              key={check.label}
              label={check.label}
              detail={check.detail}
              passed={check.passed}
              tone={gateTone(check.passed, check.required)}
            />
          ))}
        </View>

        {/* Data provenance and age. On a screen driven by ~15-minute-delayed,
            server-cached quotes, "when was this true?" is not a detail. */}
        <View style={s.freshRow}>
          <Text style={s.freshText}>
            {loading || refreshing
              ? 'Updating…'
              : [quoteMeta?.source, freshness && `updated ${freshness}`]
                  .filter(Boolean)
                  .join(' · ')}
          </Text>
          {isDelayed && !loading ? (
            <View style={s.delayBadge}>
              <Text style={s.delayText}>DELAYED</Text>
            </View>
          ) : null}
        </View>
        <Text style={s.pullHint}>Pull down to refresh</Text>
      </View>

      {/* Metrics — PRD §2 + §6 */}
      <Section title="Core & advanced metrics" sub="PRD §2 + §6">
        <CardsGrid>
          <MetricCard
            label="Term slope"
            value={signed(m.term_structure_slope)}
            sub="backwardation > 0"
            tone={m.term_structure_slope > 0 ? 'good' : 'bad'}
          />
          <MetricCard
            label="IV / RV"
            value={ratio(m.iv_rv_ratio)}
            sub={`need > ${thresholds.iv_rv_threshold.toFixed(2)}`}
            tone={m.iv_rv_ratio > thresholds.iv_rv_threshold ? 'good' : 'bad'}
          />
          <MetricCard
            label="IV percentile"
            value={percentPoints(m.iv_percentile)}
            sub={`need ≥ ${IV_PERCENTILE_FLOOR}%`}
            tone={m.iv_percentile >= IV_PERCENTILE_FLOOR ? 'good' : 'bad'}
          />
          <MetricCard
            label="Expected move"
            value={currency(m.expected_move_dollars, 2)}
            sub={`${percent(m.expected_move_pct)} of spot`}
            tone="accent"
          />
          <MetricCard
            label="Hist. earnings move"
            value={percent(m.historical_move_mean)}
            sub="mean |move|, 4–8 quarters"
          />
          <MetricCard
            label="Magnitude premium"
            value={m.magnitude_premium_detected ? 'Yes' : 'No'}
            sub="EM > 1.25 × hist"
            tone={m.magnitude_premium_detected ? 'warn' : 'neutral'}
          />
          <MetricCard
            label="30-day ADV"
            value={millions(m.avg_30day_volume)}
            sub={`need > ${millions(thresholds.vol_threshold)}`}
            tone={m.avg_30day_volume > thresholds.vol_threshold ? 'good' : 'bad'}
          />
        </CardsGrid>
      </Section>

      {/* Volatility structure */}
      <Section title="Volatility structure">
        <Panel>
          <TermStructureChart
            ivNear={inputs.iv_near}
            iv30={inputs.iv_30}
            iv45={inputs.iv_45}
            nearDays={quoteMeta?.days_to_near ?? T_NEAR_DAYS}
            slope={m.term_structure_slope}
          />
        </Panel>
        <Panel>
          <IVHistoryChart
            series={inputs.historical_iv_series}
            currentIv={inputs.iv_30}
            percentile={m.iv_percentile}
          />
          {quoteMeta?.iv_history_proxy ? (
            <Text style={s.proxy}>Proxy series: {quoteMeta.iv_history_proxy}</Text>
          ) : null}
        </Panel>
      </Section>

      {/* Sizing — PRD §5 */}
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
            sub={`b = ${sizing.win_loss_ratio_b.toFixed(2)}`}
          />
          <MetricCard
            label="Per-trade stats"
            value={`${percentPoints(sizing.win_rate * 100)} / +${percentPoints(sizing.avg_win * 100)}`}
            sub={`avg loss −${percentPoints(sizing.avg_loss * 100)}`}
          />
        </CardsGrid>
        <Note tone="warn">
          Never exceed {currency(sizing.max_debit_allocation, 2)} of total debit on this trade.
          The applied-Kelly suggestion is the smoother-equity default — the two differ by design.
        </Note>
      </Section>

      {/* Trade — PRD §4, §6.4, §6.5 */}
      <Section
        title="Proposed trade"
        sub="Long Calendar Spread · PRD §4 + §6.4 tilt + §6.5 exits"
      >
        {!plan || !plan.spread || !plan.exits ? (
          <Note tone="warn">{plan?.note ?? 'No trade for this signal.'}</Note>
        ) : (
          <>
            <Panel>
              <Row
                label="Leg 1 (Short) · front-week"
                value={`SELL ${currency(plan.spread.legs[0]!.strike, 2)}`}
                tone="bad"
              />
              <Row
                label="Leg 2 (Long) · ~30d later"
                value={`BUY ${currency(plan.spread.legs[1]!.strike, 2)}`}
                tone="good"
                last
              />
              <Text style={s.rationale}>{plan.spread.rationale}</Text>
            </Panel>

            <Panel>
              <Kicker>Debit per spread</Kicker>
              <View style={s.debitRow}>
                <Text style={s.debitValue}>{currency(plan.debit_per_spread, 2)}</Text>
                <Button
                  label={debitOverride === null ? 'Model estimate' : 'Reset'}
                  variant="ghost"
                  onPress={() => setDebitOverride(null)}
                />
              </View>
              <Body dim>
                Black-Scholes estimate {currency(plan.estimated_debit, 2)} — override it on the
                Inputs tab with your broker&apos;s quote.
              </Body>
            </Panel>

            <CardsGrid>
              <MetricCard
                label="Contracts (Kelly)"
                value={String(plan.position.contracts_suggested)}
                sub={`≈ ${currency(plan.position.estimated_cost_suggested)} at risk`}
                tone="good"
              />
              <MetricCard
                label="Contracts (6% max)"
                value={String(plan.position.contracts_max)}
                sub={`≈ ${currency(plan.position.estimated_cost_max)} ceiling`}
                tone="warn"
              />
            </CardsGrid>

            {plan.note ? <Note tone="warn">{plan.note}</Note> : null}

            <Panel>
              <PayoffChart
                payoff={plan.payoff}
                spot={inputs.spot}
                strike={plan.spread.strike}
              />
            </Panel>

            <Panel>
              <Kicker>Dynamic exit protocol · PRD §6.5</Kicker>
              <View style={{ marginTop: spacing.sm }}>
                <Row
                  label={`Take-profit (+${percentPoints(plan.exits.take_profit_low_pct * 100)})`}
                  value={`${currency(plan.exits.take_profit_low_value * CONTRACT_MULTIPLIER)}`}
                  tone="good"
                />
                <Row
                  label={`Stretch (+${percentPoints(plan.exits.take_profit_high_pct * 100)})`}
                  value={`${currency(plan.exits.take_profit_high_value * CONTRACT_MULTIPLIER)}`}
                  tone="good"
                />
                <Row
                  label={`Velocity exit — front IV ≤ this in first 5 min (${percentPoints(plan.exits.velocity_fraction * 100)} of crush)`}
                  value={percent(plan.exits.velocity_iv_level, 0)}
                  tone="warn"
                />
                <Row
                  label="Expected IV crush"
                  value={`−${percent(plan.exits.expected_iv_crush, 0)} pts`}
                />
                <Row
                  label="Max loss (debit paid)"
                  value={`${currency(plan.exits.max_loss * CONTRACT_MULTIPLIER)}`}
                  tone="bad"
                  last
                />
              </View>
              <Text style={s.proxy}>
                The velocity exit needs a real-time feed — a 15-minute delayed quote cannot
                resolve the first five minutes after the open.
              </Text>
            </Panel>
          </>
        )}
      </Section>

      <Text style={s.disclaimer}>
        Portfolio {currency(portfolioValue)} · Educational tool — not investment advice.
      </Text>
    </Screen>
  );
}

const s = StyleSheet.create({
  hero: { borderWidth: 1, borderRadius: radius.lg, padding: spacing.lg },
  heroRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  signal: { fontSize: fontSize.xl, fontWeight: '800', letterSpacing: -0.5 },
  ticker: { color: colors.textDim, fontSize: fontSize.md, fontWeight: '600' },
  badge: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { fontSize: fontSize.xs, fontWeight: '700' },
  reason: { color: colors.textDim, fontSize: fontSize.base, lineHeight: 20, marginTop: spacing.sm },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: spacing.md },
  freshRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  freshText: { color: colors.muted, fontSize: fontSize.xs, flexShrink: 1 },
  delayBadge: {
    borderWidth: 1,
    borderColor: `${colors.amber}66`,
    backgroundColor: `${colors.amber}14`,
    borderRadius: radius.sm,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  delayText: { color: colors.amber, fontSize: 9, fontWeight: '700', letterSpacing: 0.5 },
  pullHint: { color: colors.muted, fontSize: 10, marginTop: 4, opacity: 0.7 },
  proxy: { color: colors.muted, fontSize: fontSize.xs, lineHeight: 15, marginTop: spacing.sm },
  rationale: {
    color: colors.muted,
    fontSize: fontSize.sm,
    lineHeight: 17,
    marginTop: spacing.md,
  },
  debitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: spacing.sm,
  },
  debitValue: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  disclaimer: {
    color: colors.muted,
    fontSize: fontSize.xs,
    textAlign: 'center',
    marginTop: spacing.xxl,
    lineHeight: 16,
  },
});
