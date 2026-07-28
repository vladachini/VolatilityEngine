"""
Market-data providers. Each returns the same engine-ready dict shape, so the API
can seed `VolatilityEngine.evaluate_ticker()` from any source interchangeably.

  yahoo — free, keyless, ~15-min delayed. Good for setup detection and scanning.
  ibkr  — real-time/delayed via IB Gateway. Required for the §6.5 velocity exit.
"""
