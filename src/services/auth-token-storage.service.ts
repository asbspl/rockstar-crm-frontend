
import { Capacitor, registerPlugin } from "@capacitor/core";
import { SecureStoragePlugin } from "capacitor-secure-storage-plugin";
import { storageService } from "./storage.service";

const REFRESH_TOKEN_KEY = "rockstar_refresh_token";
const ACCESS_TOKEN_KEY = "rockstar_access_token";

type NativeAuthTokens = {
  accessToken: string;
  refreshToken: string;
  sessionId: number;
};

const FieldTrackingNative = registerPlugin<{
  getAuthTokens(): Promise<NativeAuthTokens>;
  updateAuthTokens(options: {
    accessToken: string;
    refreshToken: string;
  }): Promise<{ updated: boolean }>;
}>("FieldTracking");

let refreshTokenCache: string | null = null;

export const authTokenStorage = {
  getRefreshToken(): string | null {
    return refreshTokenCache;
  },

  async initialize(): Promise<void> {
    const legacyToken = window.sessionStorage.getItem(REFRESH_TOKEN_KEY);

    if (Capacitor.isNativePlatform()) {
      try {
        const result = await SecureStoragePlugin.get({
          key: REFRESH_TOKEN_KEY,
        });
        refreshTokenCache = result.value || null;
      } catch {
        refreshTokenCache = null;
      }

      try {
        const native = await FieldTrackingNative.getAuthTokens();

        if (
          native.sessionId > 0 &&
          native.accessToken &&
          native.refreshToken
        ) {
          storageService.set(ACCESS_TOKEN_KEY, native.accessToken);
          await SecureStoragePlugin.set({
            key: REFRESH_TOKEN_KEY,
            value: native.refreshToken,
          });
          refreshTokenCache = native.refreshToken;
        }
      } catch {
        // Native tracking service may not have an active session.
      }

      if (!refreshTokenCache && legacyToken) {
        await SecureStoragePlugin.set({
          key: REFRESH_TOKEN_KEY,
          value: legacyToken,
        });
        refreshTokenCache = legacyToken;
      }

      window.sessionStorage.removeItem(REFRESH_TOKEN_KEY);
      return;
    }

    refreshTokenCache = legacyToken;
  },

  async setRefreshToken(token: string | null): Promise<void> {
    refreshTokenCache = token;

    if (!token) {
      window.sessionStorage.removeItem(REFRESH_TOKEN_KEY);

      if (Capacitor.isNativePlatform()) {
        try {
          await SecureStoragePlugin.remove({
            key: REFRESH_TOKEN_KEY,
          });
        } catch {
          // Token may not exist.
        }
      } else {
        window.sessionStorage.removeItem(REFRESH_TOKEN_KEY);
      }

      return;
    }

    if (Capacitor.isNativePlatform()) {
      await SecureStoragePlugin.set({
        key: REFRESH_TOKEN_KEY,
        value: token,
      });
    } else {
      window.sessionStorage.setItem(REFRESH_TOKEN_KEY, token);
    }
  },

  async syncNativeAuthTokens(
    accessToken: string,
    refreshToken: string | null,
  ): Promise<void> {
    if (
      !Capacitor.isNativePlatform() ||
      !accessToken ||
      !refreshToken
    ) {
      return;
    }

    try {
      const native = await FieldTrackingNative.getAuthTokens();

      if (native.sessionId > 0) {
        await FieldTrackingNative.updateAuthTokens({
          accessToken,
          refreshToken,
        });
      }
    } catch {
      // Native tracking may not be running.
    }
  },
};
