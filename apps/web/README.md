# Volatility Engine — web

Next.js 15 (App Router) dashboard. Talks to the FastAPI service; implements no strategy math
of its own.

```bash
pnpm dev:web        # http://localhost:3000
```

Requires the API running on port 8000. Override with `NEXT_PUBLIC_API_URL`.

## Routes

| Route | Contents |
|---|---|
| `/` | Signal hero + gate pills, metric cards, IV charts, sizing, trade legs, payoff, exits |
| `/scanner` | Watchlist scan ranked by signal → conviction → IV percentile |
| `/backtest` | Derived stats vs PRD constants, equity curve, P&L histogram, CSV upload |
| `/monte-carlo` | Equity fan, Risk of Ruin, P(finish below start) |

## Structure

```
src/
├── app/              Routes (App Router)
├── components/
│   ├── ui/           Primitives: Panel, MetricCard, Pill, Table, form controls
│   ├── charts/       Recharts wrappers with a shared visual language
│   ├── ControlPanel  Data source, symbol, portfolio, thresholds, chain overrides
│   ├── SignalHero    PRD §8 banner
│   ├── MetricsGrid   §2 + §6 cards with a table fallback
│   └── TradePlan     §4 legs, §5 sizing, §6.5 exits, payoff
├── hooks/
│   ├── useEngine     Debounced re-evaluation; discards superseded responses
│   └── useBootstrap  Refills the IV series that persistence intentionally drops
└── lib/
    ├── api.ts        The shared client, configured
    └── store.ts      zustand + localStorage (replaces st.session_state)
```

## Notes

- **Inputs, not results, are persisted.** Derived values always come from the API so a stale
  verdict can never be shown.
- **The IV series is excluded from persistence** (252 floats, refetched with each quote), so
  `useBootstrap` refills it on mount. Without that the percentile computes as 0% and silently
  downgrades a Recommend to a Consider.
- **Accessibility.** Gate pills carry a ✓/✕ glyph plus screen-reader text rather than color
  alone; scan rows spell out the signal word beside the dot; every chart has a table or
  numeric equivalent; the layout holds at 390px with no horizontal overflow.

```bash
pnpm --filter @volatility/web typecheck
pnpm --filter @volatility/web build
```
