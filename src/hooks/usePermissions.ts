import { useAuthContext } from "../contexts/useAuthContext";
import {
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
  type Permission,
} from "../config/permissions";

export function usePermissions(
  userPermissions?: readonly Permission[],
  bypassAdmin = false,
) {
  const { permissions: authPermissions, roles } = useAuthContext();
  const permissions = userPermissions ?? authPermissions;
  const hasAdminRole =
    bypassAdmin &&
    roles.some((role) =>
      ["admin", "super_admin"].includes(role.trim().toLowerCase()),
    );

  return {
    hasPermission: (permission: Permission) =>
      hasAdminRole || hasPermission(permissions, permission),
    hasAnyPermission: (permissionKeys: readonly Permission[]) =>
      hasAdminRole || hasAnyPermission(permissions, permissionKeys),
    hasAllPermissions: (permissionKeys: readonly Permission[]) =>
      hasAdminRole || hasAllPermissions(permissions, permissionKeys),
  };
}