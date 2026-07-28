# Volatility Engine API

FastAPI service wrapping the strategy engine. Serves both the Next.js web app and the Expo
iOS app, so the PRD math has exactly one implementation.

```
apps/api/
├── volatility_engine/     The strategy core — transport-agnostic, importable alone
│   ├── engine.py          PRD §2–§7: metrics, signal routing, Kelly, structuring, Monte Carlo
│   ├── backtest.py        Black-Scholes calendar backtest (derives win rate / avg win / loss)
│   ├── demo.py            The demo fixture shared by the app and the tests
│   └── providers/
│       ├── yahoo.py       Free, keyless, ~15-min delayed
│       └── ibkr.py        Real-time via ib_async + IB Gateway
├── app/                   The HTTP layer
│   ├── main.py            App factory, CORS, lifespan, scheduler
│   ├── config.py          Environment settings
│   ├── schemas.py         Wire contract (mirrored by packages/core/src/types.ts)
│   ├── deps.py            Clerk JWT verification
│   ├── db/                SQLAlchemy models + session
│   ├── routers/           strategy · market · validation · watchlist · health
│   └── services/          Provider dispatch, caching, trade structuring, IV snapshots
├── alembic/               Migrations
└── tests/                 44 tests
```

## Run

```bash
python3 -m venv .venv
.venv/bin/pip install -e ".[yahoo,dev]"      # add ,ibkr for Interactive Brokers
.venv/bin/uvicorn app.main:app --reload --port 8000
```

Docs at <http://localhost:8000/docs>. No configuration is needed for local development — the
database, auth, and IBKR are all optional and off by default.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/health` | Liveness + state of every optional dependency |
| POST | `/api/v1/strategy/evaluate` | PRD §3 signal routing + §6 filters |
| POST | `/api/v1/strategy/trade-plan` | Legs, strike tilt, sizing, exits, payoff curve |
| GET | `/api/v1/strategy/sizing` | Kelly suggestion + 6% ceiling |
| GET | `/api/v1/strategy/demo` | The demo fixture (a clean Recommend) |
| GET | `/api/v1/market/quote/{symbol}` | Engine-ready inputs from a provider |
| POST | `/api/v1/market/scan` | Rank a watchlist |
| GET | `/api/v1/market/iv-history/{symbol}` | Accumulated IV snapshots |
| GET | `/api/v1/market/providers` | What this deployment can serve, and its limits |
| POST | `/api/v1/validation/backtest` | Synthetic or real-event backtest |
| POST | `/api/v1/validation/backtest/csv` | Same, from an uploaded CSV |
| POST | `/api/v1/validation/monte-carlo` | PRD §7 fan + Risk of Ruin |
| GET/POST/DELETE | `/api/v1/watchlist` | User watchlist (needs a database) |
| GET/POST/DELETE | `/api/v1/plans` | Trade journal (needs a database) |

## Configuration

See `.env.example`. Everything has a working default; the notable ones:

| Variable | Default | Notes |
|---|---|---|
| `DATABASE_URL` | — | Unset disables persistence only; strategy endpoints still work. |
| `AUTH_REQUIRED` | `false` | **Set to `true` in production** or all users share one account. |
| `CORS_ORIGINS` | localhost + 127.0.0.1 dev ports | Comma-separated. Both loopback spellings are distinct origins to a browser. |
| `IBKR_ENABLED` | `false` | See [../../docs/IBKR_SETUP.md](../../docs/IBKR_SETUP.md). |
| `IV_SNAPSHOT_ENABLED` | `false` | Turn on early — IV history cannot be backfilled. |

## Database

Optional. When `DATABASE_URL` is set:

```bash
.venv/bin/alembic upgrade head
```

Neon connection strings need `postgresql://` swapped for `postgresql+asyncpg://`, and
`?sslmode=require` removed (asyncpg negotiates TLS itself).

## Tests

```bash
.venv/bin/python -m pytest tests/ -q
```

| File | Covers |
|---|---|
| `test_engine.py` | The strategy math. **Unchanged from the Streamlit build** — passing untouched is the evidence the port preserved behaviour. |
| `test_yf_helpers.py` | Yahoo's pure data-massaging helpers, offline. |
| `test_api.py` | The HTTP contract: routing, structuring, sizing bounds, validation, error codes. |
| `test_config.py` | Settings parsing. A bad value here fails at import time, before any route runs. |

Standalone runs:

```bash
.venv/bin/python -m volatility_engine.backtest             # prints derived stats
.venv/bin/python -m volatility_engine.providers.yahoo AAPL  # needs internet
```
