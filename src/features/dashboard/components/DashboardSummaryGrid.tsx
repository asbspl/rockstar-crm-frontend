
import {
  Building2,
  Users,
  Car,
  Wrench,
  Handshake,
  UserRound,
  MapPin,
  FileText,
  FileCheck2,
} from "lucide-react";

import { useNavigate } from "react-router-dom";

import SummaryCard from "./SummaryCard";
import type { DashboardSummary } from "../types/dashboard.types";
import { usePermissions } from "../../../hooks/usePermissions";
import { getRouteReadPermissions } from "../../../config/permissions";

const metricDefinitions = [
  {
    key: "companies",
    label: "Total Companies",
    icon: Building2,
    path: "/settings/companies",
  },
  {
    key: "employees",
    label: "Total Employees",
    icon: Users,
    path: "/settings/employees",
  },
  {
    key: "drivers",
    label: "Total Drivers",
    icon: Car,
    path: "/settings/drivers",
  },
  {
    key: "contractors",
    label: "Total Contractors",
    icon: Wrench,
    path: "/settings/contractors",
  },
  {
    key: "clients",
    label: "Total Clients",
    icon: Handshake,
    path: "/customers/clients",
  },
  {
    key: "customers",
    label: "Total Customers",
    icon: UserRound,
    path: "/customers/customers",
  },
  {
    key: "sites",
    label: "Total Sites",
    icon: MapPin,
    path: "/customers/sites",
  },
  {
    key: "quotations",
    label: "Total Quotations",
    icon: FileText,
    path: "/customers/quotations",
  },
  {
    key: "orders",
    label: "Total Orders",
    icon: FileCheck2,
    path: "/customers/orders",
  },
] as const;

interface DashboardSummaryGridProps {
  summary: DashboardSummary;
}

function DashboardSummaryGrid({ summary }: DashboardSummaryGridProps) {
  const navigate = useNavigate();
  const { hasAnyPermission } = usePermissions();

  const visibleMetrics = metricDefinitions.filter(({ path }) => {
    const requiredPermissions = getRouteReadPermissions(path);

    return (
      requiredPermissions.length > 0 &&
      hasAnyPermission(requiredPermissions)
    );
  });

  return (
    <section
      className="dashboard-summary-grid"
      aria-label="Dashboard summary metrics"
    >
      {visibleMetrics.map(({ key, label, icon: Icon, path }) => (
        <SummaryCard
          key={key}
          title={label}
          value={summary[key]}
          icon={<Icon size={20} strokeWidth={1.6} />}
          onClick={() => navigate(path)}
        />
      ))}
    </section>
  );
}

export default DashboardSummaryGrid;
