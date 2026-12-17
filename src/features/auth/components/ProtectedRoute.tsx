
import type { ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuthContext } from "../../../contexts/useAuthContext";

interface ProtectedRouteProps {
  children?: ReactNode;
  requiredPermissions?: readonly string[];
  requiredAllPermissions?: readonly string[];
  bypassRoles?: readonly string[];
}

function ProtectedRoute({
  children,
  requiredPermissions,
  requiredAllPermissions,
  bypassRoles,
}: ProtectedRouteProps) {
  const {
    isAuthenticated,
    isLoading,
    authState,
    roles,
    hasAnyPermission,
    hasAllPermissions,
    initialize,
  } = useAuthContext();

  const location = useLocation();

  // Wait until authentication check finishes.
  if (isLoading) {
    return (
      <div
        className="auth-loading"
        aria-live="polite"
        aria-busy="true"
      >
        Checking your session...
      </div>
    );
  }

  // Temporary network/server error: preserve session and allow retry.
  if (authState === "error") {
    return (
      <div
        className="auth-loading"
        role="alert"
        aria-live="polite"
      >
        <p>Unable to verify your saved session.</p>
        <p>Please check your internet connection and try again.</p>

        <button
          type="button"
          onClick={() => void initialize()}
          disabled={isLoading}
        >
          Retry
        </button>
      </div>
    );
  }

  // No valid authenticated session: redirect to login.
  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
        state={{
          from: location.pathname + location.search,
        }}
      />
    );
  }

  if (
    authState === "pending" ||
    authState === "rejected" ||
    authState === "suspended"
  ) {
    return <Navigate to="/registration-status" replace />;
  }

  if (authState === "forbidden") {
    return <Navigate to="/forbidden" replace />;
  }

  // Check required permissions.
  if (
    !bypassRoles?.some((role) =>
      roles.some((userRole) =>
        userRole.trim().toLowerCase() === role.trim().toLowerCase(),
      ),
    ) &&
    requiredPermissions &&
    (requiredPermissions.length === 0 ||
      !hasAnyPermission(requiredPermissions))
  ) {
    return <Navigate to="/forbidden" replace />;
  }

  if (
    !bypassRoles?.some((role) =>
      roles.some((userRole) =>
        userRole.trim().toLowerCase() === role.trim().toLowerCase(),
      ),
    ) &&
    requiredAllPermissions &&
    (requiredAllPermissions.length === 0 ||
      !hasAllPermissions(requiredAllPermissions))
  ) {
    return <Navigate to="/forbidden" replace />;
  }

  return children ?? <Outlet />;
}

export default ProtectedRoute;
