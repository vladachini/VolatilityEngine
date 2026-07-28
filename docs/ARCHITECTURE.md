# Architecture decisions

Why the monorepo is shaped the way it is. Each section records the decision, the reasoning,
and what would change it.

---

## 1. One implementation of the strategy math

**Decision.** `apps/api/volatility_engine/` is the only place any PRD formula is implemented.
Both clients call the API for every derived value — signal, metrics, sizing, payoff curve,
backtest, Monte Carlo.

**Why.** The alternative is porting `engine.py` to TypeScript so the clients can compute
locally. It is only ~450 lines of pure functions and would port cleanly. But there would then
be two implementations of position sizing for a trading tool, drifting independently, and a
rounding difference between them would show up as the web app and the phone recommending
different contract counts for the same setup. That is not a bug class worth having.

**Cost.** Every input change costs a debounced round trip. In practice this is ~20ms locally
and the UI stays responsive. `packages/core/src/constants.ts` mirrors a few constants for
*labels only* ("need ≥ 70%") and is explicitly marked as non-computational.

**What would change it.** Offline support. If the app needed to evaluate setups on a plane,
the per-ticker gate would move to TypeScript while the backtest and Monte Carlo stayed server-
side.

---

## 2. A backend is mandatory

Three independent reasons, any one of which is sufficient:

1. **IBKR.** The API requires a persistent socket to TWS or IB Gateway — a desktop Java
   process. It cannot run on a phone or in a serverless function, and retail accounts have no
   headless OAuth path. See [IBKR_SETUP.md](IBKR_SETUP.md).
2. **Yahoo.** `yfinance` is Python and scrapes an endpoint that rate-limits per IP. On-device
   fetching means reimplementing it in Swift/TS *and* every user hammering Yahoo from their own
   address. One server fetch serving N users is what makes the scanner viable at all.
3. **The engine is NumPy.** The 500×1000 Monte Carlo and the Black-Scholes backtest are
   vectorized array math.

Plus: secrets stay off the device, and strategy constants can be tuned without an App Store
release.

---

## 3. Postgres (Neon), not Convex or Supabase

**Decision.** Neon Postgres, accessed only by FastAPI via SQLAlchemy 2.0 + Alembic.

**Why not Convex.** Convex is a good product and its cron and reactive sync genuinely fit this
problem. But it runs V8/Node, so the Python engine cannot live in it — Convex would be a
*second* backend in a *second* language alongside the one IBKR already forces us to run. That
splits auth across two systems and makes the Python service write its data over HTTP. Its
scheduled-function advantage also evaporates once an always-on FastAPI host exists, since a
cron does the same job. Had the mobile app been native SwiftUI, Convex's Swift SDK would have
tipped this the other way.

**Why not Supabase.** Pro is billed per *organization* and upgrades every project in it. For a
solo developer with several projects that is a real cost cliff, and the workaround —
one organization per project — runs into the free-project allowance.

**Why Neon over Postgres on the same VPS.** Colocating Postgres on the box that already runs
IB Gateway is ~$0 marginal and has zero lock-in, and it is a perfectly good choice. Neon wins
on one point that outweighs it: **the IV snapshot series cannot be recreated.** Everything else
in the database is replaceable — watchlists are retyped in a minute, quotes refetch. But
implied-volatility history cannot be backfilled from any free source. If that box dies without
a backup, the 252-day window restarts from zero and §6.1 stays a proxy for another year.
Managed backups are worth the dependency. It is plain Postgres, so `pg_dump` moves it to the
VPS later if you change your mind.

---

## 4. The database is optional

Every endpoint under `/strategy` and `/validation` is a pure function of its request body.
With no `DATABASE_URL`, the API starts, `/health` reports the database as unconfigured, and
those endpoints work normally. Only the watchlist, trade journal, IV history, and shared quote
cache are disabled.

This keeps first-run setup to `pip install` + `uvicorn`, and means a database outage degrades
the product rather than taking it down.

---

## 5. The IV snapshot job

PRD §6.1 requires ranking current IV against a 252-day history. Yahoo does not expose one, so
`providers/yahoo.py` substitutes a trailing 30-day realized-vol distribution and says so in
its docstring.

`services/snapshots.py` fixes this going forward: nightly, it records one ATM IV reading per
watchlisted symbol. After ~60 readings the API switches that symbol's percentile off the proxy
and onto real data (`resolve_iv_series`), and after a year the window is genuinely 252 days.

**This only accrues while it runs.** Every night the job is off is a day permanently missing
from the window. It is off by default (`IV_SNAPSHOT_ENABLED=false`) because it needs a
database, but it should be turned on early — earlier than it feels necessary.

IBKR sidesteps the whole problem by providing `OPTION_IMPLIED_VOLATILITY` history directly.

---

## 6. Charts: Recharts on web, hand-rolled SVG on mobile

**Web** uses Recharts — mature, React-native in the DOM sense, good enough defaults.

**Mobile** draws directly with `react-native-svg`. The four shapes needed (line, area, band,
histogram) are a few dozen lines of path math each, and the RN charting ecosystem is a choice
between unmaintained packages, very large ones, and WebView wrappers. Hand-rolling keeps the
bundle small and lets both platforms share one visual language.

Both follow the same rules: 2px strokes, recessive grid, a legend whenever there are ≥2
series, and **sign encoded positionally** so color is never the only cue.

### The palette is validated, not chosen by eye

The original Streamlit theme paired green `#34d399` with red `#f87171` in the payoff chart and
the P&L histogram. Those two separate by only **ΔE 6.5 under deuteranopia** — the most common
form of colorblindness, and precisely the distinction a trader must not get wrong.

The loss color is now rose `#f43f5e`, which reaches **ΔE 12.0** against a target of 8, verified
against the dark surface with a palette validator rather than judged visually. The
indigo/cyan pair used in the Monte Carlo fan passes at 15.0.

---

## 7. State: persisted stores, derived values never cached

Both clients use zustand — `localStorage` on web, `AsyncStorage` on mobile — holding *inputs*
only: market inputs, thresholds, portfolio value, provider. Signal, metrics, and trade plans
are never stored, because they are the API's answer and caching them invites showing a stale
verdict.

The 252-point IV series is deliberately excluded from persistence: it is large and refetched
with every quote. That created a subtle bug worth remembering — on a cold start the series was
empty, the IV percentile computed as 0%, and a Recommend silently downgraded to a Consider.
`useBootstrap` now refills it on mount. **A missing input that computes to a valid-looking
number is worse than one that throws.**

---

## 8. Auth: Clerk, verified as a resource server

The API never handles credentials. It verifies Clerk-issued JWTs against Clerk's JWKS, which
is what lets one token work from both the Next.js app and the Expo app.

With `AUTH_REQUIRED=false` (the local default) requests fall back to a single dev user so every
endpoint stays exercisable without a Clerk project. **This must be `true` in production** or
all users share one anonymous account.

---

## 9. One `@types/react` for the whole workspace

`package.json` pins `@types/react` to 19 via a pnpm override, even though the mobile app runs
React 18.3.1 (Expo SDK 52's version).

Without the pin, both 18 and 19 land in the pnpm store. Next's own `.d.ts` files import
`"react"` with no version constraint, so pnpm hands them the 18 copy while the web app's own
code uses 19 — and **two React namespaces in one program make every `ReactNode` mutually
unassignable**, so the web build fails on our own components with an error that names no
package. The runtime React versions stay independent; only the types are unified, and both
apps typecheck cleanly against 19.

Related trap, recorded because it looks like the obvious fix and is not: setting
`node-linker=hoisted` to solve Metro's module resolution flattens the workspace and *causes*
this same collision. Metro's missing packages are declared explicitly in
`apps/mobile/package.json` instead.

---

## 10. Repository layout

`git mv` was used for the Python move, so `git log --follow apps/api/volatility_engine/engine.py`
still reaches the original history. The engine's behaviour is unchanged from the Streamlit
build — the original 15 tests pass untouched, which is the evidence that the port preserved
the math.
