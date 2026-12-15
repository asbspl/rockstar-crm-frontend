export type AuthRefreshResult = {
  accessToken: string;
  refreshToken: string | null;
};

let refreshPromise: Promise<AuthRefreshResult> | null = null;

export function refreshAuthOnce(
  operation: () => Promise<AuthRefreshResult>,
): Promise<AuthRefreshResult> {
  if (!refreshPromise) {
    refreshPromise = operation().finally(() => {
      refreshPromise = null;
    });
  }

  return refreshPromise;
}