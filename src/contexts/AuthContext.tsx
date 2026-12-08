import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { getApiErrorStatus } from "../api/error-handler";
import {
  clearAccessToken,
  getAccessToken,
  getCurrentUser,
  loginWithEmail,
  logoutSession,
  refreshSession,
  setAccessToken,

} from "../features/auth/api/auth.api";
import type { AuthState, AuthUser } from "./auth-context";
import { authTokenStorage } from "../services/auth-token-storage.service";
import { AuthContext } from "./auth-context";

const EMPTY_PERMISSIONS: string[] = [];

function normalizeStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];

  const normalized = value
    .map((entry: unknown) => {
      if (typeof entry === "string") return entry.trim();

      if (entry && typeof entry === "object") {
        const item = entry as Record<string, unknown>;

        for (const key of ["name", "code", "slug", "key", "permission"]) {
          if (typeof item[key] === "string") {
            return item[key].trim();
          }
        }
      }

      return "";
    })
    .filter(Boolean)
    .map((entry) => entry.toLowerCase());

  return Array.from(new Set(normalized));
}

function buildUserProfile(value: unknown): AuthUser | null {
  if (!value || typeof value !== "object") return null;

  const root = value as Record<string, unknown>;
  const nested =
    root.user && typeof root.user === "object"
      ? (root.user as Record<string, unknown>)
      : root.data && typeof root.data === "object"
        ? (root.data as Record<string, unknown>)
        : root;

  const candidate =
    nested.user && typeof nested.user === "object"
      ? (nested.user as Record<string, unknown>)
      : nested;

  const id = candidate.id;
  const email = typeof candidate.email === "string" ? candidate.email.trim() : "";

  if ((typeof id !== "string" && typeof id !== "number") || !email) {
    return null;
  }

  const status = typeof candidate.status === "string" ? candidate.status : "active";
  const name =
    typeof candidate.full_name === "string"
      ? candidate.full_name
      : typeof candidate.name === "string"
        ? candidate.name
        : null;

  const roles = normalizeStringList(candidate.roles);
  const permissions = normalizeStringList(candidate.permissions);

  return {
    id: String(id),
    email,
    full_name: name,
    name,
    status,
    roles,
    permissions,
  };
}

type AuthProviderProps = {
  children: ReactNode;
};

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [authState, setAuthState] = useState<AuthState>("initializing");

  const clearSession = useCallback(async () => {
    setUser(null);
    setRoles([]);
    setPermissions([]);
    setIsAuthenticated(false);
    setAuthState("unauthenticated");

    clearAccessToken();
    await authTokenStorage.setRefreshToken(null);
  }, []);

  const applyUser = useCallback((value: unknown) => {
    const nextUser = buildUserProfile(value);

    if (!nextUser) {
      throw new Error(
        "The current-user API returned an unexpected user response. Check GET /api/auth/me.",
      );
    }

    const normalizedStatus = (nextUser.status ?? "active").trim().toLowerCase();

    setUser(nextUser);
    setRoles(nextUser.roles ?? EMPTY_PERMISSIONS);
    setPermissions(nextUser.permissions ?? EMPTY_PERMISSIONS);
    setIsAuthenticated(true);
    setAuthState(
      normalizedStatus === "pending" ||
      normalizedStatus === "pending_approval" ||
      normalizedStatus === "under_review"
        ? "pending"
        : normalizedStatus === "rejected"
          ? "rejected"
          : normalizedStatus === "suspended"
            ? "suspended"
            : normalizedStatus === "inactive"
              ? "forbidden"
              : "authenticated",
    );
  }, []);

  const initialize = useCallback(async () => {
    setIsLoading(true);
    setAuthState("initializing");

    try {
      await authTokenStorage.initialize();

      let token = getAccessToken();

      // Access token missing, but a persistent refresh token exists.
      // Try restoring the session before sending the user to login.
      if (!token) {
        const storedRefreshToken = authTokenStorage.getRefreshToken();

        if (!storedRefreshToken) {
          await clearSession();
          return;
        }

        const refreshed = await refreshSession();
        const refreshedAccessToken =
          refreshed.accessToken ?? refreshed.token;

        if (!refreshedAccessToken) {
          throw new Error("Refresh response did not include an access token.");
        }

        setAccessToken(refreshedAccessToken);

        await authTokenStorage.setRefreshToken(
          refreshed.refreshToken ?? storedRefreshToken,
        );

        token = refreshedAccessToken;
      }

      const currentUser = await getCurrentUser();
      applyUser(currentUser);
    } catch (error) {
      const status = getApiErrorStatus(error);

      if (status === 401) {
        // Server has rejected the session.
        await clearSession();
      } else {
        // Network/server error: preserve both tokens and allow retry.
        setUser(null);
        setRoles([]);
        setPermissions([]);
        setIsAuthenticated(false);
        setAuthState("error");

        console.warn(
          "Unable to verify the saved session. The local tokens were preserved.",
        );
      }
    } finally {
      setIsLoading(false);
    }
  }, [applyUser, clearSession]);

  const login = useCallback(
    async (email: string, password: string): Promise<AuthUser> => {
      setIsLoading(true);

      try {
        const session = await loginWithEmail(email, password);
        const accessToken = session.accessToken ?? session.token ?? getAccessToken();

        if (!accessToken) {
          throw new Error("Login succeeded without an access token.");
        }

        setAccessToken(accessToken);
await authTokenStorage.setRefreshToken(
  session.refreshToken ?? authTokenStorage.getRefreshToken(),
);

        const currentUser = await getCurrentUser();
        applyUser(currentUser);
        return currentUser;
      } catch (error) {
        if (getApiErrorStatus(error) === 401) {
          await clearSession();
        } else {
          // Login may have succeeded but /me may have failed temporarily.
          // Preserve the newly saved tokens for the next retry.
          if (getAccessToken()) {
            setAuthState("error");
            setIsAuthenticated(false);
          } else {
            await clearSession();
          }
        }

        throw error;
      } finally {
        setIsLoading(false);
      }
    },
    [applyUser, clearSession],
  );

    const logout = useCallback(async () => {
    try {
      await logoutSession();
    } finally {
      await clearSession();
    }
  }, [clearSession]);

  const refresh = useCallback(async () => {
    const token = getAccessToken();
    const storedRefreshToken = authTokenStorage.getRefreshToken();

    if (!token && !storedRefreshToken) {
      await clearSession();
      return;
    }

    setIsLoading(true);

    try {
      const session = await refreshSession();
      const accessToken = session.token ?? session.accessToken;

      if (!accessToken) {
        throw new Error("Refresh response did not include an access token.");
      }

      setAccessToken(accessToken);

      await authTokenStorage.setRefreshToken(
        session.refreshToken ?? storedRefreshToken,
      );

      const currentUser = await getCurrentUser();
      applyUser(currentUser);
    } catch (error) {
      if (getApiErrorStatus(error) === 401) {
        await clearSession();
      } else {
        setAuthState("error");
        setIsAuthenticated(false);
      }
    } finally {
      setIsLoading(false);
    }
  }, [applyUser, clearSession]);


    useEffect(() => {
    const handleSessionExpired = () => {
      void clearSession();
    };

    window.addEventListener("auth:session-expired", handleSessionExpired);

    return () => {
      window.removeEventListener(
        "auth:session-expired",
        handleSessionExpired,
      );
    };
  }, [clearSession]);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  const value = useMemo(
    () => ({
      user,
      roles,
      permissions,
      isAuthenticated,
      isLoading,
      authState,
      setIsAuthenticated,
      login,
      logout,
      initialize,
      refreshSession: refresh,
      hasPermission: (permission: string) =>
        permissions.some(
          (item) =>
            item.trim().toLowerCase() === permission.trim().toLowerCase(),
        ),
      hasAnyPermission: (requiredPermissions: readonly string[]) =>
        requiredPermissions.some((permission) =>
          permissions.some(
            (item) =>
              item.trim().toLowerCase() === permission.trim().toLowerCase(),
          ),
        ),
      hasAllPermissions: (requiredPermissions: readonly string[]) =>
        requiredPermissions.every((permission) =>
          permissions.some(
            (item) =>
              item.trim().toLowerCase() === permission.trim().toLowerCase(),
          ),
        ),
    }),
    [authState, isAuthenticated, isLoading, initialize, login, logout, permissions, refresh, roles, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
