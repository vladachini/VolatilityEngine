import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, DEFAULT_THRESHOLDS, VolatilityApi } from '../client';
import type { MarketInputs } from '../types';

const inputs: MarketInputs = {
  ticker: 'DEMO',
  spot: 150,
  iv_near: 0.85,
  iv_45: 0.55,
  iv_30: 0.7,
  rv_30: 0.45,
  volume: 4_500_000,
  atm_call: 4.2,
  atm_put: 3.9,
  drift: 0.018,
  historical_iv_series: [],
  hist_moves: [],
};

let fetchMock: ReturnType<typeof vi.fn>;

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  } as Response;
}

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('URL construction', () => {
  it('prefixes every path with /api/v1', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ signal: 'Recommend' }));
    const api = new VolatilityApi({ baseUrl: 'http://localhost:8000' });
    await api.evaluate(inputs);
    expect(fetchMock.mock.calls[0]![0]).toBe('http://localhost:8000/api/v1/strategy/evaluate');
  });

  it('strips a trailing slash from the base URL so paths never double up', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));
    const api = new VolatilityApi({ baseUrl: 'http://localhost:8000/' });
    await api.health();
    expect(fetchMock.mock.calls[0]![0]).toBe('http://localhost:8000/api/v1/health');
  });

  it('encodes symbols that would otherwise break the path', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));
    const api = new VolatilityApi({ baseUrl: 'http://x' });
    await api.quote('BRK/B');
    expect(fetchMock.mock.calls[0]![0]).toContain('BRK%2FB');
  });

  it('serialises query parameters and omits undefined ones', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));
    const api = new VolatilityApi({ baseUrl: 'http://x' });
    await api.quote('AAPL', 'ibkr', true);
    const url = fetchMock.mock.calls[0]![0] as string;
    expect(url).toContain('provider=ibkr');
    expect(url).toContain('force=true');

    fetchMock.mockClear();
    await api.backtestCsv(new Blob(['a']), { trades_per_year: 50 });
    const csvUrl = fetchMock.mock.calls[0]![0] as string;
    expect(csvUrl).toContain('trades_per_year=50');
    expect(csvUrl).not.toContain('starting_capital');
  });
});

describe('request bodies', () => {
  it('applies default thresholds when the caller omits them', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));
    const api = new VolatilityApi({ baseUrl: 'http://x' });
    await api.evaluate(inputs);
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body as string);
    expect(body.thresholds).toEqual(DEFAULT_THRESHOLDS);
  });

  it('lets an explicit threshold override the default', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));
    const api = new VolatilityApi({ baseUrl: 'http://x' });
    await api.tradePlan({
      inputs,
      portfolio_value: 50_000,
      thresholds: { ...DEFAULT_THRESHOLDS, iv_rv_threshold: 2 },
    });
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body as string);
    expect(body.thresholds.iv_rv_threshold).toBe(2);
    expect(body.portfolio_value).toBe(50_000);
  });

  it('sets a JSON content-type for JSON bodies', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));
    const api = new VolatilityApi({ baseUrl: 'http://x' });
    await api.evaluate(inputs);
    const headers = fetchMock.mock.calls[0]![1].headers as Headers;
    expect(headers.get('Content-Type')).toBe('application/json');
  });

  it('leaves the content-type unset for FormData so the boundary is generated', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));
    const api = new VolatilityApi({ baseUrl: 'http://x' });
    await api.backtestCsv(new Blob(['iv_near\n0.8']));
    const headers = fetchMock.mock.calls[0]![1].headers as Headers;
    expect(headers.get('Content-Type')).toBeNull();
  });
});

describe('authentication', () => {
  it('attaches a bearer token when a provider is configured', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));
    const api = new VolatilityApi({ baseUrl: 'http://x', getToken: () => 'tok_123' });
    await api.watchlist();
    const headers = fetchMock.mock.calls[0]![1].headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer tok_123');
  });

  it('awaits an async token provider', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));
    const api = new VolatilityApi({
      baseUrl: 'http://x',
      getToken: async () => 'tok_async',
    });
    await api.watchlist();
    const headers = fetchMock.mock.calls[0]![1].headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer tok_async');
  });

  it('sends no header when the provider returns null', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));
    const api = new VolatilityApi({ baseUrl: 'http://x', getToken: () => null });
    await api.watchlist();
    const headers = fetchMock.mock.calls[0]![1].headers as Headers;
    expect(headers.get('Authorization')).toBeNull();
  });
});

describe('error handling', () => {
  it('surfaces FastAPI string details verbatim', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ detail: 'Symbol not found.' }, 404));
    const api = new VolatilityApi({ baseUrl: 'http://x' });
    await expect(api.quote('NOPE')).rejects.toThrow('Symbol not found.');
  });

  it('flattens FastAPI 422 validation arrays into a readable message', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        { detail: [{ loc: ['body', 'sizing_fraction'], msg: 'less than or equal to 1' }] },
        422,
      ),
    );
    const api = new VolatilityApi({ baseUrl: 'http://x' });
    await expect(api.monteCarlo({ sizing_fraction: 5 })).rejects.toThrow(
      /sizing_fraction less than or equal to 1/,
    );
  });

  it('reports status on an ApiError so callers can branch on it', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ detail: 'nope' }, 503));
    const api = new VolatilityApi({ baseUrl: 'http://x' });
    await expect(api.health()).rejects.toMatchObject({ status: 503, name: 'ApiError' });
  });

  it('turns a network failure into an actionable message, not "fetch failed"', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    const api = new VolatilityApi({ baseUrl: 'http://localhost:8000' });
    await expect(api.health()).rejects.toThrow(/Could not reach the API/);
  });

  it('reports a timeout as 408 rather than a generic abort', async () => {
    const abortError = new Error('aborted');
    abortError.name = 'AbortError';
    fetchMock.mockRejectedValue(abortError);
    const api = new VolatilityApi({ baseUrl: 'http://x', timeoutMs: 5 });
    await expect(api.health()).rejects.toMatchObject({ status: 408 });
  });
});

describe('response parsing', () => {
  it('returns undefined for 204 No Content instead of trying to parse it', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 204, text: async () => '' } as Response);
    const api = new VolatilityApi({ baseUrl: 'http://x' });
    await expect(api.removeFromWatchlist(1)).resolves.toBeUndefined();
  });

  it('parses a JSON body into the typed shape', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ signal: 'Avoid', conviction: null, reason: 'r', checks: [], metrics: {} }),
    );
    const api = new VolatilityApi({ baseUrl: 'http://x' });
    const result = await api.evaluate(inputs);
    expect(result.signal).toBe('Avoid');
    expect(result.conviction).toBeNull();
  });

  it('does not throw when a successful response body is not JSON', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, text: async () => 'plain' } as Response);
    const api = new VolatilityApi({ baseUrl: 'http://x' });
    await expect(api.health()).resolves.toBe('plain');
  });
});

describe('ApiError', () => {
  it('is an Error subclass so instanceof narrowing works in catch blocks', () => {
    const err = new ApiError('boom', 500);
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(500);
  });
});
