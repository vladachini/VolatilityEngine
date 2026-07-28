"""
IBKR live market-data provider (PRD §2 data ingestion).

Connects to a running TWS or IB Gateway instance via **ib_async** and pulls
everything VolatilityEngine.evaluate_ticker() needs:

  iv_near, iv_45, iv_30, rv_30, avg_30day_volume, historical_iv_series,
  atm_call_price, atm_put_price, historical_moves  (+ spot, drift for sizing/legs)

Why ib_async and not ib_insync
------------------------------
ib_insync was archived after its author's death in early 2024. `ib_async`
(github.com/ib-api-reloaded/ib_async) is the maintained successor with the same
API surface. Do not add ib_insync back.

Why this module is async
------------------------
The old Streamlit version called the blocking API and slept the thread. Under
FastAPI that would stall the event loop for the length of every option snapshot,
so this uses ib_async's native asyncio API throughout. `IBKRConnection` keeps one
long-lived connection per process and re-establishes it on demand — IB Gateway
force-restarts daily, and reconnect churn is slow enough that per-request
connect/disconnect is not viable for a web service.

Prerequisites
-------------
1. Install Trader Workstation (TWS) or IB Gateway and log in.
2. Enable the API:  Configure > API > Settings > "Enable ActiveX and Socket Clients".
3. Socket ports:  TWS live 7496 / paper 7497;  Gateway live 4001 / paper 4002.
4. `pip install ib_async`.

Operational notes for a server deployment
-----------------------------------------
* **Use a second IBKR username** dedicated to this service. IBKR permits only one
  concurrent session per username, so logging into TWS on a desktop will silently
  disconnect the server's gateway.
* Run IB Gateway headless under IBC or IBeam so the forced daily restart
  re-authenticates without a human.
* Live option greeks need an OPRA subscription. Without one use
  market_data_type=3 (delayed) — fine for setup detection, but *not* for the
  §6.5 velocity exit, which is the whole reason to prefer IBKR over Yahoo.

Quick standalone test (with TWS/Gateway running):
    python -m volatility_engine.providers.ibkr AAPL --port 7497
"""
from __future__ import annotations

import asyncio
import math
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd

# 1=live, 2=frozen, 3=delayed, 4=delayed-frozen
MARKET_DATA_LIVE = 1
MARKET_DATA_DELAYED = 3

# IB reports historical STK daily volume in round lots (1 lot = 100 shares).
# Multiply to recover share counts so the ADV liquidity filter is comparable to the
# PRD's share-based threshold. Verify against a known ticker and set to 1 if your
# feed already returns shares.
DEFAULT_VOLUME_LOT_SIZE = 100


def _import_ib():
    try:
        import ib_async
    except ImportError as e:  # pragma: no cover - import guard
        raise ImportError(
            "ib_async is not installed. Run: pip install ib_async\n"
            "(ib_insync is archived and unmaintained — do not use it.)"
        ) from e
    return ib_async


class IBKRConnection:
    """
    One long-lived ib_async connection, created on demand and reused.

    IB Gateway restarts daily and drops the socket; `ensure()` transparently
    reconnects rather than failing the request. Callers should treat the returned
    IB handle as valid only for the duration of the call.
    """

    def __init__(
        self,
        host: str = "127.0.0.1",
        port: int = 7497,
        client_id: int = 17,
        market_data_type: int = MARKET_DATA_DELAYED,
        timeout: float = 15.0,
    ):
        self.host = host
        self.port = port
        self.client_id = client_id
        self.market_data_type = market_data_type
        self.timeout = timeout
        self._ib = None
        self._lock = asyncio.Lock()

    async def ensure(self):
        """Return a connected IB handle, connecting or reconnecting if needed."""
        async with self._lock:
            if self._ib is not None and self._ib.isConnected():
                return self._ib
            ib_async = _import_ib()
            self._ib = ib_async.IB()
            await self._ib.connectAsync(
                self.host, self.port, clientId=self.client_id, timeout=self.timeout
            )
            self._ib.reqMarketDataType(self.market_data_type)
            return self._ib

    async def close(self) -> None:
        async with self._lock:
            if self._ib is not None and self._ib.isConnected():
                self._ib.disconnect()
            self._ib = None

    @property
    def connected(self) -> bool:
        return self._ib is not None and self._ib.isConnected()


def _days_to(expiry: str) -> int:
    """Calendar days from today to an IBKR 'YYYYMMDD' expiry string."""
    d = datetime.strptime(expiry, "%Y%m%d").date()
    return (d - datetime.now().date()).days


def _mid_or_last(ticker) -> Optional[float]:
    """Best available price: mid, then last, then close."""
    bid, ask = ticker.bid, ticker.ask
    if bid and ask and bid > 0 and ask > 0 and not math.isnan(bid) and not math.isnan(ask):
        return (bid + ask) / 2.0
    for px in (ticker.last, ticker.close):
        if px and not math.isnan(px) and px > 0:
            return float(px)
    return None


class IBKRDataProvider:
    """Async wrapper around ib_async returning engine-ready metric dicts."""

    def __init__(
        self,
        connection: IBKRConnection,
        volume_lot_size: int = DEFAULT_VOLUME_LOT_SIZE,
        snapshot_timeout: float = 10.0,
    ):
        self.connection = connection
        self.volume_lot_size = volume_lot_size
        self.snapshot_timeout = snapshot_timeout

    # ------------------------------------------------------------------
    # Internal helpers
    # ------------------------------------------------------------------
    async def _hist_series(
        self, contract, what_to_show: str, duration: str = "1 Y", bar: str = "1 day"
    ) -> pd.DataFrame:
        ib = await self.connection.ensure()
        ib_async = _import_ib()
        bars = await ib.reqHistoricalDataAsync(
            contract,
            endDateTime="",
            durationStr=duration,
            barSizeSetting=bar,
            whatToShow=what_to_show,
            useRTH=True,
            formatDate=1,
        )
        df = ib_async.util.df(bars)
        return df if df is not None else pd.DataFrame()

    async def _option_snapshot(
        self, symbol: str, expiry: str, strike: float, right: str,
        exchange: str = "SMART", currency: str = "USD",
    ) -> Tuple[Optional[float], Optional[float]]:
        """(price, implied_vol) for a single option leg."""
        ib = await self.connection.ensure()
        ib_async = _import_ib()
        opt = ib_async.Option(symbol, expiry, strike, right, exchange, currency=currency)
        qualified = await ib.qualifyContractsAsync(opt)
        if not qualified:
            return None, None

        ticker = ib.reqMktData(opt, "", False, False)
        try:
            # Poll until model greeks (IV) and a usable price both arrive, or we give
            # up. Greeks often land a beat after the first price tick.
            deadline = asyncio.get_running_loop().time() + self.snapshot_timeout
            while asyncio.get_running_loop().time() < deadline:
                await asyncio.sleep(0.25)
                if ticker.modelGreeks is not None and _mid_or_last(ticker) is not None:
                    break
            iv = None
            if ticker.modelGreeks is not None and ticker.modelGreeks.impliedVol:
                iv = float(ticker.modelGreeks.impliedVol)
            return _mid_or_last(ticker), iv
        finally:
            ib.cancelMktData(opt)

    # ------------------------------------------------------------------
    # Public: pull everything the engine needs for one symbol
    # ------------------------------------------------------------------
    async def fetch_ticker_metrics(
        self, symbol: str, exchange: str = "SMART", currency: str = "USD",
        n_earnings_moves: int = 6,
    ) -> Dict[str, Any]:
        ib = await self.connection.ensure()
        ib_async = _import_ib()

        stock = ib_async.Stock(symbol.upper(), exchange, currency)
        await ib.qualifyContractsAsync(stock)

        # --- Spot, daily volume, daily returns (TRADES) ---
        trades = await self._hist_series(stock, "TRADES", duration="1 Y", bar="1 day")
        if trades.empty:
            raise RuntimeError(f"No historical TRADES data returned for {symbol}.")
        spot = float(trades["close"].iloc[-1])
        avg_30day_volume = int(trades["volume"].tail(30).mean() * self.volume_lot_size)
        closes = trades["close"].astype(float)
        daily_ret = closes.pct_change().dropna()

        # historical_moves: proxy for earnings reactions = the N largest absolute daily
        # moves over the past year (signed). True earnings dates need a fundamentals
        # subscription; the API layer overlays Yahoo's real earnings calendar when it
        # can, and falls back to this transparent stand-in.
        largest = daily_ret.reindex(daily_ret.abs().sort_values(ascending=False).index)
        historical_moves: List[float] = [float(x) for x in largest.head(n_earnings_moves)]
        drift = float(np.mean(historical_moves)) if historical_moves else 0.0

        # --- IV (underlying 30d) history + realized vol (IBKR-computed) ---
        # This is the real 252-day IV series the Yahoo provider can only approximate.
        iv_hist = await self._hist_series(stock, "OPTION_IMPLIED_VOLATILITY")
        historical_iv_series = (
            iv_hist["close"].astype(float) if not iv_hist.empty else pd.Series(dtype=float)
        )
        iv_30 = float(historical_iv_series.iloc[-1]) if len(historical_iv_series) else 0.0

        rv_hist = await self._hist_series(stock, "HISTORICAL_VOLATILITY")
        rv_30 = float(rv_hist["close"].astype(float).iloc[-1]) if not rv_hist.empty else 0.0

        # --- Option chain: ATM strike, near & ~45d expiries ---
        chains = await ib.reqSecDefOptParamsAsync(
            stock.symbol, "", stock.secType, stock.conId
        )
        chain = next((c for c in chains if c.exchange == "SMART"), chains[0] if chains else None)
        if chain is None:
            raise RuntimeError(f"No option chain found for {symbol}.")

        future_exp = sorted(e for e in chain.expirations if _days_to(e) >= 0)
        if not future_exp:
            raise RuntimeError(f"No future expirations for {symbol}.")
        near_exp = future_exp[0]
        exp_45 = min(future_exp, key=lambda e: abs(_days_to(e) - 45))
        atm_strike = min(chain.strikes, key=lambda s: abs(s - spot))

        # ATM call IV at the near and 45d expiries -> term-structure slope, plus the
        # front-week put for the Expected Move straddle. Run concurrently: each is a
        # network round trip with a settle delay, and they are independent.
        (near_call_px, iv_near), (_, iv_45), (near_put_px, _) = await asyncio.gather(
            self._option_snapshot(symbol, near_exp, atm_strike, "C", exchange, currency),
            self._option_snapshot(symbol, exp_45, atm_strike, "C", exchange, currency),
            self._option_snapshot(symbol, near_exp, atm_strike, "P", exchange, currency),
        )

        return {
            "ticker": symbol.upper(),
            "spot": spot,
            "iv_near": iv_near or 0.0,
            "iv_45": iv_45 or 0.0,
            "iv_30": iv_30,
            "rv_30": rv_30,
            "volume": avg_30day_volume,
            "atm_call": near_call_px or 0.0,
            "atm_put": near_put_px or 0.0,
            "drift": drift,
            "historical_iv_series": [float(x) for x in historical_iv_series.tolist()],
            "hist_moves": historical_moves,
            "_meta": {
                "source": (
                    "ibkr (live)"
                    if self.connection.market_data_type == MARKET_DATA_LIVE
                    else "ibkr (delayed)"
                ),
                "atm_strike": atm_strike,
                "near_expiry": near_exp,
                "exp_45": exp_45,
                "days_to_near": _days_to(near_exp),
                "days_to_45leg": _days_to(exp_45),
                "market_data_type": self.connection.market_data_type,
                "next_earnings": None,  # overlaid from the Yahoo calendar by the API
                "iv_history_proxy": None,  # IBKR gives the true IV series
            },
        }


async def fetch_ibkr_metrics(
    symbol: str, host: str = "127.0.0.1", port: int = 7497, client_id: int = 17,
    market_data_type: int = MARKET_DATA_DELAYED,
) -> Dict[str, Any]:
    """One-shot convenience wrapper: connect, fetch, disconnect."""
    conn = IBKRConnection(
        host=host, port=port, client_id=client_id, market_data_type=market_data_type
    )
    try:
        return await IBKRDataProvider(conn).fetch_ticker_metrics(symbol)
    finally:
        await conn.close()


if __name__ == "__main__":  # pragma: no cover - manual/headless smoke test
    import argparse
    import json

    p = argparse.ArgumentParser(description="Fetch engine metrics from IBKR via ib_async.")
    p.add_argument("symbol")
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--port", type=int, default=7497,
                   help="TWS 7497(paper)/7496(live), Gateway 4002(paper)/4001(live)")
    p.add_argument("--client-id", type=int, default=17)
    p.add_argument("--market-data-type", type=int, default=3, help="1 live, 3 delayed")
    args = p.parse_args()

    data = asyncio.run(fetch_ibkr_metrics(
        args.symbol, host=args.host, port=args.port,
        client_id=args.client_id, market_data_type=args.market_data_type,
    ))
    preview = dict(data)  # trim long series for readable console output
    preview["historical_iv_series"] = f"<{len(data['historical_iv_series'])} values>"
    print(json.dumps(preview, indent=2, default=str))
