# Volatility Engine

Detects, structures, and sizes earnings-based **Long Calendar Spread** options trades by
capitalizing on implied-volatility crush. Implements **PRD v3.1**.

Originally a Streamlit app; now a monorepo with a **Next.js web app**, an **Expo iOS app**,
and a **FastAPI** service that both clients share.

```
volatility-engine/
├── apps/
│   ├── api/        FastAPI + the strategy engine (Python)
│   ├── web/        Next.js 15 web app
│   └── mobile/     Expo / React Native iOS app
├── packages/
│   ├── core/       Shared TS types, API client, formatters
│   └── theme/      Shared design tokens
└── docs/           PRD, architecture decisions, IBKR setup
```

---

## Why this shape

The strategy math lives in exactly one place — `apps/api/volatility_engine/` — and is served
over HTTP. Neither client reimplements a single formula. When the web app and the phone show
a 3.24% Kelly fraction, it is the same Python function producing both.

That decision drives the rest:

- **A backend is mandatory, not a preference.** IBKR's API requires a persistent socket to a
  desktop Java process; Yahoo's provider is Python and rate-limited per IP; the backtest and
  Monte Carlo are NumPy. None of that can run on a phone. See
  [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- **The database is optional.** Every strategy endpoint is a pure function of its inputs and
  works with no `DATABASE_URL` set. Postgres only adds accounts, watchlists, the trade
  journal, shared quote caching, and real IV history.

---

## Quick start

**Prerequisites:** Python 3.11+, Node 20+, pnpm 10+.

```bash
git clone https://github.com/vladachini/VolatilityEngine.git
cd VolatilityEngine
pnpm install
```

### 1. API (required — everything else talks to it)

```bash
cd apps/api
python3 -m venv .venv
.venv/bin/pip install -e ".[yahoo,dev]"     # add ,ibkr once you have IBKR access
cp .env.example .env                         # optional; defaults work for local dev
.venv/bin/uvicorn app.main:app --reload --port 8000
```

Interactive API docs: <http://localhost:8000/docs>

### 2. Web app

```bash
pnpm dev:web        # http://localhost:3000
```

### 3. iOS app

```bash
pnpm dev:mobile     # then press `i` for the simulator, or scan the QR code
```

On a physical device the API URL is derived from the Expo dev server's LAN address
automatically, so the phone finds your laptop over Wi-Fi with no configuration. Override it
with `EXPO_PUBLIC_API_URL` if needed.

---

## The strategy (PRD v3.1)

Ahead of earnings, front-week implied volatility is systematically bid up. A **long calendar
spread** (sell the front-week ATM option, buy the same strike ~30 days out) harvests the
collapse — the "IV crush" — of that front-week premium after the announcement.

**Signal routing (§3)** — deterministic gates, surfaced as pills in both clients:

| Signal | Condition |
|---|---|
| **Recommend** | Backwardation **and** ADV > 1M **and** IV/RV > 1.2 **and** IV percentile ≥ 70% |
| **Consider** | Backwardation, but ≥ 1 other gate fails |
| **Avoid** | No backwardation (`Slope = IV_near − IV_45 ≤ 0`) — the edge does not exist |

> Sign convention: backwardation = **elevated front-week IV**, i.e. `Slope > 0`.
> The PRD prose called this "negative slope" — a labeling error; the math here is verified.

**Quant filters & risk (§5–§7):**

- **IV percentile (6.1)** — current IV vs a 252-day window; ≥ 70% required.
- **Expected Move (6.2)** — `EM ≈ 0.85 × (ATM call + ATM put)`, in $ and % of spot.
- **Magnitude premium (6.3)** — `EM% > 1.25 × mean historical earnings move%` upgrades a
  Recommend to **High conviction**. Compared in like-for-like units (% of spot).
- **Strike tilt (6.4)** — when |mean quarterly drift| > 1%, the strike shifts ±0.5×EM in the
  drift direction to cheapen the debit.
- **Exit protocols (6.5)** — take-profit at **+25% / +35%** on debit, a **velocity exit** IV
  level (if ≥80% of the expected crush prints in the first 5 minutes, get out), and max loss
  = debit paid.
- **Sizing (§5)** — `f* = p − q/b` → 10% fractional Kelly ≈ **3.24%**, under a hard **6%
  max-debit cap**. Both are converted to whole contract counts.
- **Validation (§7)** — Monte Carlo: 500 trades × 1,000 paths fan chart (5/50/95th
  percentiles), **Risk of Ruin** (P of a ≥50% drawdown), and P(finish below start).

**Backtest (§5/§7)** — `backtest.py` prices an ATM calendar with Black-Scholes before and
after each earnings event, so win rate / avg win / avg loss are **derived, not asserted**. It
reports profit factor, expectancy, CAGR, max drawdown, Sharpe, and an **empirical Kelly**, all
independent of the PRD's hard-coded constants. The Backtest screen also accepts a CSV of your
own earnings events.

---

## Feature parity

Everything the Streamlit app did, on both clients:

| Feature | Web | iOS |
|---|---|---|
| Signal hero + gate pills | ✅ | ✅ |
| Metric cards + table view | ✅ | ✅ (cards) |
| IV term structure & history charts | ✅ | ✅ |
| Trade legs, strike tilt, payoff diagram | ✅ | ✅ |
| Kelly / 6%-cap sizing in contracts | ✅ | ✅ |
| §6.5 exit protocol | ✅ | ✅ |
| Watchlist scanner | ✅ | ✅ |
| Backtest + equity curve + P&L histogram | ✅ | ✅ |
| Real-events CSV upload | ✅ | web only |
| Monte Carlo fan + Risk of Ruin | ✅ | ✅ |
| Manual options-chain overrides | ✅ | ✅ (Inputs tab) |

---

## Data sources

### Yahoo Finance (free, no account)

Works out of the box. Spot, ATM IVs, realized vol, ADV, the front-week straddle, and **real
past earnings reactions and the next earnings date** all populate automatically.

Honest limitations:
- Quotes are ~15-min delayed — fine for setup detection, **not** for the §6.5 velocity exit.
- Yahoo exposes no IV *history*, so the IV-percentile series uses a trailing 30-day
  realized-vol distribution as a documented proxy.
- Yahoo rate-limits aggressive IPs; the API caches fetches for 10 minutes and shares that
  cache across all clients.

### Interactive Brokers (real-time, OPRA-quality)

True IV history and real-time greeks — the only way the velocity exit becomes actionable.
Requires IB Gateway or TWS reachable from the API host.

**See [docs/IBKR_SETUP.md](docs/IBKR_SETUP.md)** for the full setup, including the
second-username requirement and headless operation.

---

## Testing

```bash
pnpm test              # everything
pnpm test:api          # 44 Python tests
pnpm test:core         # 49 TypeScript tests
pnpm typecheck         # all workspaces
pnpm build             # web production build
```

93 tests total. The Python suite covers the strategy math (unchanged from the Streamlit
build), the API contract, and settings parsing; the TypeScript suite covers the shared client,
formatters, and ranking helpers.

---

## Deployment

| Piece | Where | Notes |
|---|---|---|
| API | One small always-on VPS | Required anyway for IB Gateway. `apps/api/Dockerfile` included. |
| Database | Neon Postgres | Free tier; billed per project. |
| Web | Vercel | Set `NEXT_PUBLIC_API_URL`. |
| iOS | EAS Build → App Store | Set `EXPO_PUBLIC_API_URL`. |

---

## Notes

- The 6% cap and the ~3.24% applied Kelly differ **by design** (PRD §5): Kelly is the
  suggestion, 6% is the never-exceed ceiling. Both clients show both.
- Educational tool — **not investment advice**. Verify every quote with your broker.
