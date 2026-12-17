
import { createBrowserRouter, Navigate } from "react-router-dom";

import ProtectedRoute from "../features/auth/components/ProtectedRoute";
import ForbiddenPage from "../features/auth/pages/ForbiddenPage";
import ForgotPasswordPage from "../features/auth/pages/ForgotPasswordPage";
import LoginPage from "../features/auth/pages/LoginPage";
import RegisterPage from "../features/auth/pages/RegisterPage";
import RegistrationStatusPage from "../features/auth/pages/RegistrationStatusPage";
import ResetPasswordPage from "../features/auth/pages/ResetPasswordPage";
import ProfilePage from "../features/auth/pages/ProfilePage";
import ApplicationsPage from "../features/admin/pages/ApplicationsPage";
import RegistrationManagement from "../features/admin/pages/RegistrationManagement";
import UserManagementPage from "../features/admin/pages/UserManagementPage";
import AccessManagementPage from "../features/admin/pages/AccessManagementPage";
import DashboardPage from "../features/dashboard/pages/DashboardPage";
import MainLayout from "../layouts/MainLayout";
import CompanyManagementPage from "../features/companies/pages/CompanyManagementPage";
import EmployeeManagementPage from "../features/employees/pages/EmployeeManagementPage";
import DriverManagementPage from "../features/drivers/pages/DriverManagementPage";
import ContractorManagementPage from "../features/contractors/pages/ContractorManagementPage";
import LocationManagementPage from "../features/locations/pages/LocationManagementPage";
import ClientManagementPage from "../features/clients/pages/ClientManagementPage";
import CustomerManagementPage from "../features/customers/pages/CustomerManagementPage";
import SiteManagementPage from "../features/sites/pages/SiteManagementPage";
import ProductManagementPage from "../features/products/pages/ProductManagementPage";
import RateMatrixManagementPage from "../features/rate-matrix/pages/RateMatrixManagementPage";
import QuotationManagementPage from "../features/quotations/pages/QuotationManagementPage";
import OrderManagementPage from "../features/orders/pages/OrderManagementPage";
import UserActivityPage from "../features/admin/pages/UserActivityPage";
import CrmBlueprintPage from "../features/blueprint/pages/CrmBlueprintPage";
import FieldTrackingPage from "../features/field-tracking/pages/FieldTrackingPage";
import { getRouteReadPermissions } from "../config/permissions";
import MyTasksPage from "../features/tasks/pages/MyTasksPage";
import TeamTasksPage from "../features/tasks/pages/TeamTasksPage";
import MyListsPage from "../features/tasks/pages/MyListsPage";
import TaskCalendarPage from "../features/tasks/pages/TaskCalendarPage";
import TaskNotificationsPage from "../features/tasks/pages/TaskNotificationsPage";
import TaskReportsPage from "../features/tasks/pages/TaskReportsPage";
import CreateTaskPage from "../features/tasks/components/CreateTaskPage";
import TaskDetailsPage from "../features/tasks/components/TaskDetailsPage";

const router = createBrowserRouter([
  {
    path: "/",
    element: <Navigate to="/dashboard" replace />,
  },
  {
    path: "/login",
    element: <LoginPage />,
  },
  {
    path: "/register",
    element: <RegisterPage />,
  },
  {
    path: "/forgot-password",
    element: <ForgotPasswordPage />,
  },
  {
    path: "/reset-password",
    element: <ResetPasswordPage />,
  },
  {
    path: "/registration-status",
    element: <RegistrationStatusPage />,
  },
  {
    path: "/forbidden",
    element: <ForbiddenPage />,
  },

  // CRM routes require an active session; each module applies its own permission.
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <MainLayout />,
        children: [
          {
            path: "/dashboard",
            element: (
              <ProtectedRoute requiredPermissions={getRouteReadPermissions("/dashboard")}>
                <DashboardPage />
              </ProtectedRoute>
            ),
          },

          {
            path: "/crm-blueprint",
            element: (
              <ProtectedRoute
                requiredPermissions={getRouteReadPermissions("/crm-blueprint")}
              >
                <CrmBlueprintPage />
              </ProtectedRoute>
            ),
          },

{
    path: "/tasks/:taskId/edit",
    element: (
        <ProtectedRoute requiredPermissions={["tasks.update"]}>
            <CreateTaskPage />
        </ProtectedRoute>
    ),
},
          {
            path: "/tasks",
            element: (
              <ProtectedRoute
                requiredPermissions={["tasks.read"]}
              >
                <MyTasksPage />
              </ProtectedRoute>
            ),
          },
          {
            path: "/tasks/team",
            element: (
              <ProtectedRoute
                requiredPermissions={["tasks.team.read"]}
              >
                <TeamTasksPage />
              </ProtectedRoute>
            ),
          },
          {
            path: "/tasks/create",
            element: (
              <ProtectedRoute
                requiredPermissions={["tasks.create"]}
              >
                <CreateTaskPage />
              </ProtectedRoute>
            ),
          },
          {
            path: "/tasks/:taskId",
            element: (
              <ProtectedRoute
                requiredPermissions={["tasks.read"]}
              >
                <TaskDetailsPage />
              </ProtectedRoute>
            ),
          },
          {
            path: "/tasks/lists",
            element: (
              <ProtectedRoute
                requiredPermissions={["tasks.lists.read"]}
              >
                <MyListsPage />
              </ProtectedRoute>
            ),
          },
          {
            path: "/tasks/calendar",
            element: (
              <ProtectedRoute
                requiredPermissions={["tasks.read"]}
              >
                <TaskCalendarPage />
              </ProtectedRoute>
            ),
          },
          {
            path: "/tasks/notifications",
            element: (
              <ProtectedRoute
                requiredPermissions={["tasks.notifications.read"]}
              >
                <TaskNotificationsPage />
              </ProtectedRoute>
            ),
          },
          {
            path: "/tasks/reports",
            element: (
              <ProtectedRoute
                requiredPermissions={["tasks.reports.read"]}
              >
                <TaskReportsPage />
              </ProtectedRoute>
            ),
          },

          {
            path: "/field-tracking",
            element: (
              <ProtectedRoute
                requiredPermissions={getRouteReadPermissions("/field-tracking")}
              >
                <FieldTrackingPage />
              </ProtectedRoute>
            ),
          },
          {
            path: "/settings/companies",
            element: (
              <ProtectedRoute requiredPermissions={getRouteReadPermissions("/settings/companies")}>
                <CompanyManagementPage />
              </ProtectedRoute>
            ),
          },
          {
            path: "/settings/employees",
            element: (
              <ProtectedRoute requiredPermissions={getRouteReadPermissions("/settings/employees")}>
                <EmployeeManagementPage />
              </ProtectedRoute>
            ),
          },
          {
            path: "settings/drivers",
            element: (
              <ProtectedRoute requiredPermissions={getRouteReadPermissions("/settings/drivers")}>
                <DriverManagementPage />
              </ProtectedRoute>
            ),
          },
          {
            path: "/settings/contractors",
            element: (
              <ProtectedRoute requiredPermissions={getRouteReadPermissions("/settings/contractors")}>
                <ContractorManagementPage />
              </ProtectedRoute>
            ),
          },
          {
            path: "/customers/locations",
            element: (
              <ProtectedRoute requiredPermissions={getRouteReadPermissions("/customers/locations")}>
                <LocationManagementPage />
              </ProtectedRoute>
            ),
          },
          {
            path: "/customers/clients",
            element: (
              <ProtectedRoute requiredPermissions={getRouteReadPermissions("/customers/clients")}>
                <ClientManagementPage />
              </ProtectedRoute>
            ),
          },
          {
            path: "/customers/customers",
            element: (
              <ProtectedRoute requiredPermissions={getRouteReadPermissions("/customers/customers")}>
                <CustomerManagementPage />
              </ProtectedRoute>
            ),
          },
          {
            path: "/customers/sites",
            element: (
              <ProtectedRoute requiredPermissions={getRouteReadPermissions("/customers/sites")}>
                <SiteManagementPage />
              </ProtectedRoute>
            ),
          },
          {
            path: "/customers/quotations",
            element: (
              <ProtectedRoute requiredPermissions={getRouteReadPermissions("/customers/quotations")}>
                <QuotationManagementPage />
              </ProtectedRoute>
            ),
          },
          {
            path: "/customers/orders",
            element: (
              <ProtectedRoute requiredPermissions={getRouteReadPermissions("/customers/orders")}>
                <OrderManagementPage />
              </ProtectedRoute>
            ),
          },

          {
            path: "/products/products",
            element: (
              <ProtectedRoute requiredPermissions={getRouteReadPermissions("/products/products")}>
                <ProductManagementPage />
              </ProtectedRoute>
            ),
          },
          {
            path: "/products/rate-matrix",
            element: (
              <ProtectedRoute requiredPermissions={getRouteReadPermissions("/products/rate-matrix")}>
                <RateMatrixManagementPage />
              </ProtectedRoute>
            ),
          },
          {
            path: "/profile",
            element: <ProfilePage />,
          },
          {
            path: "/profile/permissions",
            element: <ProfilePage />,
          },
          {
            path: "/profile/settings",
            element: <ProfilePage />,
          },
        ],
      },
    ],
  },

  // Admin routes
  {
    element: (
      <ProtectedRoute />
    ),
    children: [
      {
        element: <MainLayout />,
        children: [
          {
            path: "/admin",
            element: <Navigate to="/admin/applications" replace />,
          },
          {
            path: "/admin/applications",
            element: (
              <ProtectedRoute requiredPermissions={getRouteReadPermissions("/admin/applications")}>
                <ApplicationsPage />
              </ProtectedRoute>
            ),
          },
          {
            path: "/admin/registrations",
            element: (
              <ProtectedRoute requiredPermissions={getRouteReadPermissions("/admin/registrations")}>
                <RegistrationManagement />
              </ProtectedRoute>
            ),
          },
          {
            path: "/admin/users",
            element: (
              <ProtectedRoute requiredPermissions={getRouteReadPermissions("/admin/users")}>
                <UserManagementPage />
              </ProtectedRoute>
            ),
          },
          {
            path: "/admin/access",
            element: (
              <ProtectedRoute requiredAllPermissions={getRouteReadPermissions("/admin/access")}>
                <AccessManagementPage />
              </ProtectedRoute>
            ),
          },
          {
            path: "/admin/user-activity",
            element: (
              <ProtectedRoute requiredPermissions={["audit_logs.read"]}>
                <UserActivityPage />
              </ProtectedRoute>
            ),
          },
        ],
      },
    ],
  },



  // Redirect unknown URLs
  {
    path: "*",
    element: <Navigate to="/dashboard" replace />,
  },
]);

export default router;
