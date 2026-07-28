/**
 * Typed API client, shared by the Next.js app and the Expo app.
 *
 * Deliberately built on plain `fetch` with no HTTP library: it is the one
 * networking primitive that behaves identically in the browser, in React Native,
 * and in a Next.js server component, which is what lets both clients share this
 * file verbatim.
 */

import type {
  BacktestRequest,
  BacktestResponse,
  EvaluateResponse,
  HealthResponse,
  IVHistoryResponse,
  MarketInputs,
  MonteCarloRequest,
  MonteCarloResponse,
  ProviderName,
  ProvidersResponse,
  QuoteResponse,
  SavedPlan,
  SavedPlanCreate,
  ScanRequest,
  ScanResponse,
  SizingResponse,
  Thresholds,
  TradePlanResponse,
  WatchlistItem,
} from './types';

export const DEFAULT_THRESHOLDS: Thresholds = {
  vol_threshold: 1_000_000,
  iv_rv_threshold: 1.2,
  drift_threshold: 0.01,
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly detail?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ClientOptions {
  baseUrl: string;
  /** Returns a Clerk token. Omit when the API runs with AUTH_REQUIRED=false. */
  getToken?: () => Promise<string | null> | string | null;
  /** Per-request timeout. Yahoo fetches for a cold symbol can be slow. */
  timeoutMs?: number;
}

export class VolatilityApi {
  private readonly baseUrl: string;
  private readonly getToken?: ClientOptions['getToken'];
  private readonly timeoutMs: number;

  constructor(options: ClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, '');
    this.getToken = options.getToken;
    this.timeoutMs = options.timeoutMs ?? 45_000;
  }

  private async request<T>(
    path: string,
    init: RequestInit & { query?: Record<string, string | number | boolean | undefined> } = {},
  ): Promise<T> {
    const { query, ...rest } = init;
    const url = new URL(`${this.baseUrl}/api/v1${path}`);
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined) url.searchParams.set(key, String(value));
      }
    }

    const headers = new Headers(rest.headers);
    // Let the browser/RN set the boundary for multipart bodies.
    if (rest.body && !(rest.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json');
    }
    const token = await this.getToken?.();
    if (token) headers.set('Authorization', `Bearer ${token}`);

    // AbortSignal.timeout is not available on all React Native runtimes.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    let response: Response;
    try {
      response = await fetch(url.toString(), {
        ...rest,
        headers,
        signal: rest.signal ?? controller.signal,
      });
    } catch (error) {
      clearTimeout(timer);
      if ((error as Error).name === 'AbortError') {
        throw new ApiError(`Request timed out after ${this.timeoutMs}ms`, 408);
      }
      throw new ApiError(
        `Could not reach the API at ${this.baseUrl}. Is it running?`,
        0,
        error,
      );
    }
    clearTimeout(timer);

    if (response.status === 204) return undefined as T;

    const text = await response.text();
    const payload = text ? safeJson(text) : null;

    if (!response.ok) {
      const detail =
        payload && typeof payload === 'object' && 'detail' in payload
          ? (payload as { detail: unknown }).detail
          : text;
      throw new ApiError(formatDetail(detail, response.status), response.status, detail);
    }
    return payload as T;
  }

  // ---- Strategy -------------------------------------------------------
  evaluate(inputs: MarketInputs, thresholds: Thresholds = DEFAULT_THRESHOLDS) {
    return this.request<EvaluateResponse>('/strategy/evaluate', {
      method: 'POST',
      body: JSON.stringify({ inputs, thresholds }),
    });
  }

  tradePlan(params: {
    inputs: MarketInputs;
    thresholds?: Thresholds;
    portfolio_value: number;
    debit_per_spread?: number | null;
    payoff_points?: number;
  }) {
    return this.request<TradePlanResponse>('/strategy/trade-plan', {
      method: 'POST',
      body: JSON.stringify({ thresholds: DEFAULT_THRESHOLDS, ...params }),
    });
  }

  sizing(portfolioValue: number) {
    return this.request<SizingResponse>('/strategy/sizing', {
      query: { portfolio_value: portfolioValue },
    });
  }

  demoInputs() {
    return this.request<MarketInputs>('/strategy/demo');
  }

  // ---- Market data ----------------------------------------------------
  quote(symbol: string, provider: ProviderName = 'yahoo', force = false) {
    return this.request<QuoteResponse>(`/market/quote/${encodeURIComponent(symbol)}`, {
      query: { provider, force },
    });
  }

  scan(payload: ScanRequest) {
    return this.request<ScanResponse>('/market/scan', {
      method: 'POST',
      body: JSON.stringify({ thresholds: DEFAULT_THRESHOLDS, provider: 'yahoo', ...payload }),
    });
  }

  ivHistory(symbol: string) {
    return this.request<IVHistoryResponse>(`/market/iv-history/${encodeURIComponent(symbol)}`);
  }

  providers() {
    return this.request<ProvidersResponse>('/market/providers');
  }

  // ---- Validation -----------------------------------------------------
  backtest(payload: BacktestRequest = {}) {
    return this.request<BacktestResponse>('/validation/backtest', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  backtestCsv(file: File | Blob, opts: { trades_per_year?: number; starting_capital?: number } = {}) {
    const form = new FormData();
    form.append('file', file as Blob, 'events.csv');
    return this.request<BacktestResponse>('/validation/backtest/csv', {
      method: 'POST',
      body: form,
      query: {
        trades_per_year: opts.trades_per_year,
        starting_capital: opts.starting_capital,
      },
    });
  }

  monteCarlo(payload: MonteCarloRequest = {}) {
    return this.request<MonteCarloResponse>('/validation/monte-carlo', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  // ---- User data ------------------------------------------------------
  watchlist() {
    return this.request<WatchlistItem[]>('/watchlist');
  }

  addToWatchlist(symbol: string, note?: string) {
    return this.request<WatchlistItem>('/watchlist', {
      method: 'POST',
      body: JSON.stringify({ symbol, note }),
    });
  }

  removeFromWatchlist(id: number) {
    return this.request<void>(`/watchlist/${id}`, { method: 'DELETE' });
  }

  plans() {
    return this.request<SavedPlan[]>('/plans');
  }

  savePlan(plan: SavedPlanCreate) {
    return this.request<SavedPlan>('/plans', {
      method: 'POST',
      body: JSON.stringify(plan),
    });
  }

  deletePlan(id: number) {
    return this.request<void>(`/plans/${id}`, { method: 'DELETE' });
  }

  // ---- Meta -----------------------------------------------------------
  health() {
    return this.request<HealthResponse>('/health');
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function formatDetail(detail: unknown, status: number): string {
  if (typeof detail === 'string' && detail) return detail;
  // FastAPI validation errors arrive as an array of {loc, msg, type}.
  if (Array.isArray(detail)) {
    return detail
      .map((d) =>
        typeof d === 'object' && d && 'msg' in d
          ? `${(d as { loc?: unknown[] }).loc?.slice(1).join('.') ?? ''} ${(d as { msg: string }).msg}`.trim()
          : String(d),
      )
      .join('; ');
  }
  return `Request failed with status ${status}`;
}
