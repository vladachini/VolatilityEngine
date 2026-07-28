import { VolatilityApi } from '@volatility/core';

const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000';

/**
 * Single client instance for the app.
 *
 * When Clerk is wired up, pass `getToken` here and every request picks up the
 * bearer token automatically — no call site changes.
 */
export const api = new VolatilityApi({ baseUrl });
