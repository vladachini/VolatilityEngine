# Volatility Engine — iOS

Expo / React Native app sharing `@volatility/core` and `@volatility/theme` with the web app.

```bash
pnpm dev:mobile     # press `i` for the iOS simulator, or scan the QR code
```

Requires the API running on port 8000.

**On a physical device** the API URL is derived from the Expo dev server's LAN address
automatically, so the phone reaches your laptop over Wi-Fi with no configuration. `localhost`
would point the phone at itself. Override with `EXPO_PUBLIC_API_URL` when needed.

## Tabs

| Tab | Contents |
|---|---|
| **Signal** | Signal banner + gate pills, metrics, IV charts, sizing, legs, payoff, exits |
| **Scanner** | Watchlist ranked by signal → conviction → IV percentile; tap a row to load it |
| **Backtest** | Derived stats vs PRD constants, equity curve, P&L histogram |
| **Monte Carlo** | Equity fan, Risk of Ruin, P(finish below start) |
| **Inputs** | The Streamlit sidebar: data source, portfolio, thresholds, chain overrides |

## Structure

```
app/                  expo-router screens (file = route)
src/
├── components/
│   ├── ui.tsx        Primitives mirroring the web set
│   └── charts.tsx    Charts drawn directly with react-native-svg
├── hooks/useEngine   Debounced evaluation + IV-series bootstrap
└── lib/
    ├── api.ts        Base-URL resolution for simulator vs device
    └── store.ts      zustand + AsyncStorage
```

## Notes

- **Charts are hand-drawn** with `react-native-svg` rather than a charting library. The four
  shapes needed are a few dozen lines of path math each, and the RN charting ecosystem is a
  choice between unmaintained, very large, or WebView-based packages.
- **Steppers instead of sliders.** RN has no built-in slider, and on a phone a discrete
  stepper is easier to hit precisely than a 4px track.
- **Touch targets are ≥44pt**, and gate pills carry a glyph plus an accessibility label so the
  pass/fail state never depends on color.
- **CSV upload is web-only.** File picking on iOS needs `expo-document-picker`; the backtest
  itself runs identically on both.

## Monorepo notes

pnpm's symlinked store hides some packages that Expo imports directly. `@expo/metro-runtime`
and `@babel/runtime` are therefore explicit dependencies. Do **not** switch the workspace to
`node-linker=hoisted` to solve this — it flattens the web app's React 19 types together with
Expo SDK 52's React 18 types and breaks the web build.

## Build & verify

```bash
pnpm --filter @volatility/mobile typecheck
npx expo export --platform ios --output-dir /tmp/ios-bundle    # proves Metro resolves everything
```
