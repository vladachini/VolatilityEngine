# Interactive Brokers setup

IBKR is the only data source that makes the PRD §6.5 **velocity exit** actionable, because it
is the only one that gives real-time option greeks. It also supplies a true 252-day implied
volatility history, which Yahoo cannot — Yahoo forces the IV percentile onto a realized-vol
proxy.

This guide covers the things that are not obvious and that will otherwise cost you an
afternoon.

---

## 1. Which API to use

IBKR exposes two APIs. This project uses the **TWS / IB Gateway socket API**, not the Client
Portal Web API.

| | TWS/Gateway socket API | Client Portal Web API |
|---|---|---|
| Transport | Persistent TCP socket | REST + WebSocket |
| Still needs a running process | Yes (TWS or IB Gateway) | Yes (Client Portal Gateway) |
| Re-authentication | Once daily, automatable | Roughly daily, more fragile |
| Headless OAuth for retail | n/a | **Not available** |

The Client Portal API is often described as "the modern one," but it does not remove the
always-on process — it just swaps which Java process you run. And OAuth, the thing that would
let you skip the gateway entirely, is approved only for institutional clients and third-party
vendors. Retail accounts must authenticate through the gateway with a real login.

**Consequence: you need one machine that is always on.** There is no serverless path to IBKR.
That machine runs IB Gateway, the FastAPI service, and (optionally) Postgres.

---

## 2. Library: `ib_async`, never `ib_insync`

`ib_insync` was archived after its author, Ewald de Wit, passed away in early 2024. The
maintained successor is [`ib_async`](https://github.com/ib-api-reloaded/ib_async) from the
`ib-api-reloaded` organization. Same API surface, still maintained.

```bash
cd apps/api
.venv/bin/pip install -e ".[yahoo,ibkr]"
```

`apps/api/volatility_engine/providers/ibkr.py` uses `ib_async`'s **native asyncio API**. This
matters: the synchronous API blocks, and under FastAPI a blocking option snapshot would stall
the entire event loop for every other request.

---

## 3. Create a second username

**This is the step everyone misses.** IBKR permits only one concurrent session per username.
If your server's gateway is logged in as `yourname` and you then open TWS on your desktop as
`yourname`, IBKR silently disconnects the server. Your data feed dies and nothing tells you
why.

In Client Portal: **Settings → Account Settings → Users & Access Rights → add a user.** Give
the new user trading and market-data permissions, and use it *only* for this service.

---

## 4. Market data subscriptions

Without a subscription you get delayed data (`IBKR_MARKET_DATA_TYPE=3`), which is fine for
detecting setups but useless for the velocity exit — you cannot resolve the first five minutes
after the open with a 15-minute delay.

For real-time option greeks you need, at minimum:

- **US Securities Snapshot and Futures Value Bundle** (or the equivalent current bundle)
- **OPRA (US Options Exchanges)** — top of book

Subscriptions attach to your **live** account and mirror to paper. Costs are small and are
often waived above a monthly commission threshold; check current pricing in Client Portal.

---

## 5. Enable the API and note the port

In TWS or IB Gateway: **Configure → API → Settings → "Enable ActiveX and Socket Clients."**
Add the API host's IP to the trusted addresses list.

| Application | Live | Paper |
|---|---|---|
| TWS | 7496 | 7497 |
| IB Gateway | 4001 | 4002 |

**Use IB Gateway on the server**, not TWS. It is far lighter and is designed for headless use.

---

## 6. Run it headless

IB Gateway force-restarts every day and requires re-authentication. Two tools automate this:

- **[IBC](https://github.com/IbcAlpha/IBC)** — wraps Gateway, injects credentials, restarts it
  around the daily reset. The most established option.
- **[IBeam](https://github.com/Voyz/ibeam)** — Docker-first, aimed at the Client Portal
  Gateway.

For this project, IBC + IB Gateway is the straightforward pairing.

The provider handles the reconnect side: `IBKRConnection.ensure()` holds one long-lived
connection and transparently re-establishes it when the socket drops, so the daily restart
does not require an API restart.

---

## 7. Configure and verify

```bash
# apps/api/.env
IBKR_ENABLED=true
IBKR_HOST=127.0.0.1
IBKR_PORT=4002          # Gateway paper
IBKR_CLIENT_ID=17
IBKR_MARKET_DATA_TYPE=3 # 3 = delayed; switch to 1 once OPRA is active
```

Test the provider directly, without the API:

```bash
cd apps/api
.venv/bin/python -m volatility_engine.providers.ibkr AAPL --port 4002
```

Then check the service sees it:

```bash
curl http://localhost:8000/api/v1/health | jq .ibkr
curl 'http://localhost:8000/api/v1/market/quote/AAPL?provider=ibkr' | jq .meta
```

**Start on paper** (`IBKR_PORT=4002`). Move to live only once quotes look right.

---

## 8. What the API does with IBKR data

- **IV term structure** — ATM call model-greek IV at the near and ~45-day expiries.
- **`historical_iv_series`** — `OPTION_IMPLIED_VOLATILITY` daily history, 1 year. This is the
  real §6.1 percentile input, replacing Yahoo's proxy immediately rather than waiting a year
  for snapshots to accumulate.
- **`rv_30`** — `HISTORICAL_VOLATILITY`, latest.
- **ADV** — `TRADES` daily volume, 30-day mean, multiplied by `volume_lot_size` because IB
  reports historical stock volume in round lots. Verify this against a ticker you know and set
  it to 1 if your feed already returns share counts.
- **Earnings dates** — IBKR needs a fundamentals subscription for these, so the API overlays
  **Yahoo's earnings calendar** on IBKR data instead. You get IBKR's real IV history *and*
  real earnings reactions, rather than the largest-daily-move proxy.

---

## Troubleshooting

| Symptom | Cause |
|---|---|
| Connection refused | Gateway not running, or the API host is not in trusted IPs. |
| Connects then immediately drops | Another session is using the same username. Use the second user. |
| `modelGreeks` is always `None` | No OPRA subscription, or market data type is delayed and the contract has no delayed greeks. |
| Works all day, dies overnight | The daily Gateway restart. Run IBC. |
| ADV looks 100× too small | `volume_lot_size` — see above. |
