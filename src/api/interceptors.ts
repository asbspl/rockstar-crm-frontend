
import type {
  AxiosError,
  AxiosInstance,
  InternalAxiosRequestConfig,
} from "axios";
import axios from "axios";
import { storageService } from "../services/storage.service";
import { authTokenStorage } from "../services/auth-token-storage.service";
import { refreshAuthOnce } from "../services/auth-refresh-lock.service";
import { normalizeApiError } from "./error-handler";

const ACCESS_TOKEN_KEY = "rockstar_access_token";

type RetryableRequest = InternalAxiosRequestConfig & {
  _retry?: boolean;
};

type RefreshResponse = {
  accessToken?: string;
  access_token?: string;
  token?: string;
  refreshToken?: string;
  refresh_token?: string;
  data?: {
    accessToken?: string;
    access_token?: string;
    token?: string;
    refreshToken?: string;
    refresh_token?: string;
  };
};

function getStoredToken(): string | null {
  return storageService.get(ACCESS_TOKEN_KEY);
}

function saveToken(token: string): void {
  storageService.set(ACCESS_TOKEN_KEY, token);
}

export function attachApiInterceptors(client: AxiosInstance): void {
  client.interceptors.request.use((config) => {
    const token = getStoredToken();

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    if (typeof FormData !== "undefined" && config.data instanceof FormData) {
      delete config.headers["Content-Type"];
    }

    return config;
  });

  client.interceptors.response.use(
    (response) => response,
    async (error: AxiosError) => {
      const originalRequest = error.config as RetryableRequest | undefined;
      const requestUrl = originalRequest?.url ?? "";

      const isAuthRequest =
        /\/auth\/(login|register|refresh|logout|request-password-reset|reset-password|forgot-password)(?:[/?]|$)/i.test(
          requestUrl,
        );

      if (
        error.response?.status !== 401 ||
        !originalRequest ||
        originalRequest._retry ||
        isAuthRequest
      ) {
        return Promise.reject(normalizeApiError(error));
      }

      originalRequest._retry = true;

      try {
        const baseURL = client.defaults.baseURL ?? "";
        const refreshPath = /\/api\/?$/i.test(baseURL)
          ? "/auth/refresh"
          : "/api/auth/refresh";

        const result = await refreshAuthOnce(async () => {
          const storedRefreshToken = authTokenStorage.getRefreshToken();

          const response = await axios.post<RefreshResponse>(
            `${baseURL.replace(/\/+$/, "")}${refreshPath}`,
            storedRefreshToken ? { refreshToken: storedRefreshToken } : {},
            { withCredentials: true },
          );

          const payload = response.data?.data ?? response.data;

          const accessToken =
            payload?.accessToken ??
            payload?.access_token ??
            payload?.token;

          const newRefreshToken =
            payload?.refreshToken ??
            payload?.refresh_token ??
            storedRefreshToken;

          if (!accessToken) {
            throw new Error(
              "Refresh endpoint did not return an access token.",
            );
          }

          await authTokenStorage.setRefreshToken(
            newRefreshToken ?? null,
          );
          await authTokenStorage.syncNativeAuthTokens(
  accessToken,
  newRefreshToken ?? storedRefreshToken,
);

          return {
            accessToken,
            refreshToken: newRefreshToken ?? null,
          };
        });

        saveToken(result.accessToken);

        originalRequest.headers.set(
          "Authorization",
          `Bearer ${result.accessToken}`,
        );

        return client(originalRequest);
           } catch (refreshError) {
        const refreshStatus = axios.isAxiosError(refreshError)
          ? refreshError.response?.status ?? null
          : null;

        // Only clear tokens when the server explicitly rejects the refresh token.
        // Network failures and server errors must not destroy a valid local session.
        if (refreshStatus === 401) {
          storageService.remove(ACCESS_TOKEN_KEY);
          await authTokenStorage.setRefreshToken(null);

          window.dispatchEvent(
            new CustomEvent("auth:session-expired"),
          );
        }

        return Promise.reject(normalizeApiError(refreshError));
      }
    },
  );
}
