import { VolatilityApi } from '@volatility/core';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Resolves the API base URL for whichever device is running the bundle.
 *
 * "localhost" means the device itself, so it works in the iOS simulator but
 * points a physical phone at its own loopback. Expo reports the dev machine's LAN
 * IP in the bundle URL, so derive the host from that and the app talks to your
 * laptop over Wi-Fi with no manual configuration.
 */
function resolveBaseUrl(): string {
  const configured = Constants.expoConfig?.extra?.apiUrl as string | undefined;
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv;

  // `hostUri` is the dev server address Expo injects; `manifest2` carries it in
  // some dev-build shapes and is loosely typed, hence the cast.
  const constants = Constants as unknown as {
    expoConfig?: { hostUri?: string };
    manifest2?: { extra?: { expoGo?: { developer?: { hostUri?: string } } } };
  };
  const hostUri =
    constants.expoConfig?.hostUri ??
    constants.manifest2?.extra?.expoGo?.developer?.hostUri;

  if (hostUri && Platform.OS !== 'web') {
    const host = hostUri.split(':')[0];
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return `http://${host}:8000`;
    }
  }
  return configured ?? 'http://localhost:8000';
}

export const API_BASE_URL = resolveBaseUrl();

export const api = new VolatilityApi({ baseUrl: API_BASE_URL });
