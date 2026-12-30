import React, { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  GoogleMap,
  MarkerF,
  PolylineF,
  InfoWindowF,
  useJsApiLoader,
  useGoogleMap,
} from "@react-google-maps/api";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { Camera, CameraDirection } from "@capacitor/camera";
import { Check, Search } from "lucide-react";
import { getAccessToken, getRefreshToken } from "../../auth/api/auth.api";
import { env } from "../../../config/env";
// import PuneAreaLayers from "../components/PuneAreaLayers";
// import puneAreaData from "../data/puneAreaData.json";

import { useAuthContext } from "../../../contexts/useAuthContext";
import {
  createFieldLead,
  discardFieldLeadPhoto,
  getAdminLiveDashboard,
  getTrackingAlerts,
  getAdminEmployees,
  getDailyTrackingMap,
  getDailyMatchedRoutes,
  type DailyMatchedRoutes,
  getTrackingStatus,
  startTracking,
  stopTracking,
  uploadGpsPoint,
  type FieldLead,
  type DailyTrackingMap,
  type DailyTrackingDelta,
  type DailyTrackingStop,
  type DailyTrackingSummary,
  type DailyTrackingSession,
  type LiveEmployee,
  type TrackingEmployee,
  type TrackingSession,
  type TrackingAlert,
  getFieldLeadPhoto,
  uploadFieldLeadPhoto,
} from "../api/field-tracking.api";
import "./field-tracking.css";

type RetailType = "dealer" | "shop" | "";

const EMPTY_DAILY_EMPLOYEES: DailyTrackingMap["employees"] = [];

function getEmployeeColor(employeeId: number) {
  const hue = ((Math.abs(employeeId) * 137.508) % 360 + 360) % 360;
  return `hsl(${hue.toFixed(2)} 72% 40%)`;
}

function getAsiaKolkataDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(
    parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value])
  );
  return `${values.year}-${values.month}-${values.day}`;
}

function getErrorMessage(reason: unknown, fallback: string) {
  if (typeof reason !== "object" || reason === null || !("response" in reason)) return fallback;
  const response = reason.response;
  if (typeof response !== "object" || response === null || !("data" in response)) return fallback;
  const data = response.data;
  if (typeof data !== "object" || data === null || !("message" in data)) return fallback;
  return typeof data.message === "string" ? data.message : fallback;
}


const FieldTrackingNative = registerPlugin<{
  getPermissionStatus(): Promise<{
  locationEnabled: boolean;
  preciseLocationGranted: boolean;
  backgroundLocationGranted: boolean;
  notificationsGranted: boolean;
  internetAvailable: boolean;
}>;

requestPreciseLocation(): Promise<{ granted: boolean }>;
openAppSettings(): Promise<void>;

requestNotifications(): Promise<{ granted: boolean }>;

openLocationSettings(): Promise<void>;
openBackgroundLocationSettings(): Promise<void>;
openInternetPanel(): Promise<void>;
  start(options: { sessionId: number; apiBaseUrl: string; accessToken: string; refreshToken: string }): Promise<{ started: boolean }>;
  stop(): Promise<{ stopped: boolean }>;
  flushBeforeStop(): Promise<{ flushed: boolean }>;
  resume(): Promise<{ resumed: boolean }>;
  getAuthTokens(): Promise<{
    accessToken: string;
    refreshToken: string;
    sessionId: number;
  }>;
  updateAuthTokens(options: {
    accessToken: string;
    refreshToken: string;
  }): Promise<{ updated: boolean }>;
  getDiagnostics(): Promise<{ logs: Array<{
    provider: string;
    accuracy: number | null;
    latitude: number;
    longitude: number;
    captured_at: number;
    accepted: boolean;
    reason: string;
  }> }>;
    getTrackingRecoveryPermissionStatus(): Promise<{ granted: boolean }>;
  openTrackingRecoverySettings(): Promise<{ opened: boolean }>;
}>("FieldTracking");


  

function FocusLead({ lead }: { lead: FieldLead | null }) {
  const map = useGoogleMap();

  useEffect(() => {
    if (!map || !lead) return;

    map.panTo({
      lat: Number(lead.latitude),
      lng: Number(lead.longitude),
    });
    map.setZoom(17);
  }, [lead, map]);

  return null;
}

function SmoothBikeMarker({
  employee,
  selected,
  onSelect,
}: {
  employee: LiveEmployee;
  selected: boolean;
  onSelect: (employee: LiveEmployee) => void;
}) {
  const map = useGoogleMap();

  const target = {
    lat: Number(employee.latitude),
    lng: Number(employee.longitude),
  };

  const [position, setPosition] = useState(target);
  const animationFrameRef = useRef<number | null>(null);

  useEffect(() => {
    if (animationFrameRef.current !== null) {
      window.cancelAnimationFrame(animationFrameRef.current);
    }

    const from = position;
    const started = performance.now();

    const animate = (now: number) => {
      const progress = Math.min(1, (now - started) / 700);
      const eased = 1 - (1 - progress) * (1 - progress);

      setPosition({
        lat: from.lat + (target.lat - from.lat) * eased,
        lng: from.lng + (target.lng - from.lng) * eased,
      });

      if (progress < 1) {
        animationFrameRef.current =
          window.requestAnimationFrame(animate);
      } else {
        animationFrameRef.current = null;
      }
    };

    animationFrameRef.current =
      window.requestAnimationFrame(animate);

    return () => {
      if (animationFrameRef.current !== null) {
        window.cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target.lat, target.lng]);

  const heading = Number.isFinite(Number(employee.heading_degrees))
    ? Math.max(0, Math.min(360, Number(employee.heading_degrees)))
    : 0;

  const color = getEmployeeColor(employee.employee_id);

  const bikeSvg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="52" height="52" viewBox="0 0 64 64">
      <g transform="rotate(${heading} 32 32)">
        <circle cx="32" cy="32" r="29" fill="#ffffff" stroke="${color}" stroke-width="4"/>
        <circle cx="16" cy="44" r="8" fill="${color}" stroke="#ffffff" stroke-width="3"/>
        <circle cx="48" cy="44" r="8" fill="${color}" stroke="#ffffff" stroke-width="3"/>
        <path d="M16 44h13l7-10 12 10M29 34l-5-12h10l9 12M24 22h-7"
          fill="none" stroke="${color}" stroke-width="5"
          stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M32 24l7 10" stroke="#0f172a"
          stroke-width="3" stroke-linecap="round"/>
      </g>
    </svg>
  `;

  const speedMps =
    employee.speed_mps == null ? null : Number(employee.speed_mps);

  const speedText =
    speedMps != null && Number.isFinite(speedMps)
      ? `${(speedMps * 3.6).toFixed(1)} km/h`
      : "Unavailable";

  return (
    <>
      <MarkerF
        position={position}
        zIndex={1000}
        icon={{
          url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(bikeSvg)}`,
          scaledSize: new google.maps.Size(52, 52),
          anchor: new google.maps.Point(26, 26),
        }}
        onClick={() => {
          onSelect(employee);
          map?.panTo(target);
          map?.setZoom(18);
        }}
      />

      {selected && (
        <InfoWindowF
          position={position}
          onCloseClick={() => onSelect(employee)}
        >
          <div>
            <strong>{employee.employee_name}</strong>
            {employee.employee_code
              ? ` (${employee.employee_code})`
              : ""}
            <br />
            Status: {employee.status || "unknown"}
            <br />
            Heading: {heading.toFixed(0)}deg
            <br />
            Speed: {speedText}
            <br />
            Accuracy:{" "}
            {employee.accuracy_meters == null
              ? "-"
              : `${Math.round(employee.accuracy_meters)} m`}
            <br />
            Captured:{" "}
            {employee.captured_at
              ? new Date(employee.captured_at).toLocaleString()
              : "-"}
          </div>
        </InfoWindowF>
      )}
    </>
  );
}

function FollowSelectedBike({
  employee,
  enabled,
}: {
  employee: LiveEmployee | null;
  enabled: boolean;
}) {
  const map = useGoogleMap();

  useEffect(() => {
    if (
      !map ||
      !enabled ||
      employee?.latitude == null ||
      employee?.longitude == null
    ) {
      return;
    }

    map.panTo({
      lat: Number(employee.latitude),
      lng: Number(employee.longitude),
    });
  }, [
    map,
    enabled,
    employee?.employee_id,
    employee?.latitude,
    employee?.longitude,
  ]);

  return null;
}

type AutoFocusEmployeesProps = {
  employees: LiveEmployee[];
  isAdmin: boolean;
  selectedEmployeeIds: number[];
  selectedEmployeeId?: number | null;
};

function AutoFocusEmployees({
  employees,
  isAdmin,
  selectedEmployeeIds,
  selectedEmployeeId,
}: AutoFocusEmployeesProps) {
const map = useGoogleMap();
const lastFocusedEmployeeRef = useRef<number | null>(null);
const userInteractedRef = useRef(false);

useEffect(() => {
  if (!map) return;

  const markUserInteraction = () => {
    userInteractedRef.current = true;
  };

  const zoomListener = map.addListener("zoom_changed", markUserInteraction);
  const dragListener = map.addListener("dragstart", markUserInteraction);

  return () => {
    google.maps.event.removeListener(zoomListener);
    google.maps.event.removeListener(dragListener);
  };
}, [map]);

  useEffect(() => {
    if (!map) return;

    if (userInteractedRef.current) return;

    // Selected employee asel tar tyalach priority.
    const selectedEmployee = selectedEmployeeId != null
      ? employees.find(
          (employee) =>
            employee.employee_id === selectedEmployeeId &&
            employee.latitude != null &&
            employee.longitude != null &&
            Number.isFinite(Number(employee.latitude)) &&
            Number.isFinite(Number(employee.longitude)) &&
            !(Number(employee.latitude) === 0 &&
              Number(employee.longitude) === 0)
        )
      : undefined;

    if (selectedEmployee) {
      // Same employee sathi GPS update zalyavar map reset nako.
      if (lastFocusedEmployeeRef.current === selectedEmployeeId) return;

      map.setCenter({
        lat: Number(selectedEmployee.latitude),
        lng: Number(selectedEmployee.longitude),
      });
      map.setZoom(17);

      lastFocusedEmployeeRef.current = selectedEmployeeId ?? null;
      return;
    }

    // Selected employee cha GPS ajun milala nasel tar wait kar.
    if (selectedEmployeeId != null) return;

    if (lastFocusedEmployeeRef.current !== null) return;

    const validEmployees = employees.filter((employee) => {
      const lat = Number(employee.latitude);
      const lng = Number(employee.longitude);

      return (
        Number.isFinite(lat) &&
        lat >= -90 &&
        lat <= 90 &&
        Number.isFinite(lng) &&
        lng >= -180 &&
        lng <= 180 &&
        !(lat === 0 && lng === 0)
      );
    });

    const employeesToFocus =
      isAdmin && selectedEmployeeIds.length > 0
        ? validEmployees.filter((employee) =>
            selectedEmployeeIds.includes(employee.employee_id)
          )
        : validEmployees;

    if (employeesToFocus.length === 1) {
      map.setCenter({
        lat: Number(employeesToFocus[0].latitude),
        lng: Number(employeesToFocus[0].longitude),
      });
      map.setZoom(17);
    } else if (employeesToFocus.length > 1) {
      const bounds = new google.maps.LatLngBounds();

      employeesToFocus.forEach((employee) => {
        bounds.extend({
          lat: Number(employee.latitude),
          lng: Number(employee.longitude),
        });
      });

      map.fitBounds(bounds, 70);
    }

    if (employeesToFocus.length > 0) {
      lastFocusedEmployeeRef.current = -1;
    }
  }, [
    map,
    employees,
    isAdmin,
    selectedEmployeeIds,
    selectedEmployeeId,
  ]);

  return null;
}


function formatDuration(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${hours}h ${minutes}m`;
}

function downloadDailyTrackingReport(
  date: string,
  employees: DailyTrackingMap["employees"],
  stops: Array<DailyTrackingStop & {
    employee_name: string;
    employee_code: string;
    stop_number: number;
  }>
) {
  const headers = [
    "Record type", "Tracking date", "Employee ID", "Employee", "Employee code",
    "Session count", "Daily start", "Daily end", "Tracking duration (seconds)",
    "Distance (km)", "Total stops", "Total stop duration (seconds)", "Lead count",
    "Stop number", "Stop start", "Stop end", "Individual stop duration (seconds)",
    "Latitude", "Longitude",
  ];
  const rows: unknown[][] = employees.map((employee) => {
    const summary = employee.summary;
    return [
      "Daily summary", date, summary.employee_id, summary.employee_name, summary.employee_code,
      summary.session_count, summary.started_at, summary.ended_at, summary.tracking_duration_seconds,
      summary.distance_km, summary.stop_count, summary.stop_duration_seconds, summary.lead_count,
      "", "", "", "", "", "",
    ];
  });
  for (const stop of stops) {
    rows.push([
      "Stop", date, stop.employee_id, stop.employee_name, stop.employee_code,
      "", "", "", "", "", "", "", "", stop.stop_number, stop.started_at, stop.ended_at,
      stop.duration_seconds, stop.latitude, stop.longitude,
    ]);
  }
  const escape = (value: unknown) =>
    `"${String(value ?? "").replace(/"/g, '""')}"`;
  const csv = [headers, ...rows].map((row) => row.map(escape).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "field-tracking-daily-report.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function getGoogleMapsLink(latitude: number, longitude: number) {
  const lat = Number(latitude);
  const lng = Number(longitude);

  if (
    !Number.isFinite(lat) ||
    lat < -90 ||
    lat > 90 ||
    !Number.isFinite(lng) ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }

  return `https://www.google.com/maps?q=${lat},${lng}`;
}

function getLeadTitle(lead: FieldLead) {
  if (lead.lead_type === "project") return lead.site_name || lead.lead_name;
  if (lead.retail_type === "dealer") return lead.dealer_name || lead.lead_name;
  return lead.shop_name || lead.lead_name;
}

function compareTrackingIds(left: number | string, right: number | string) {
  const leftId = BigInt(left);
  const rightId = BigInt(right);
  return leftId < rightId ? -1 : leftId > rightId ? 1 : 0;
}

function calculateDailySummary(employee: DailyTrackingMap["employees"][number], date: string): DailyTrackingSummary {
  const dayStart = new Date(`${date}T00:00:00.000Z`).getTime();
  const dayEnd = dayStart + 24 * 60 * 60 * 1000;
  const now = Date.now();
  let activeSessionCount = 0;
  let trackingDurationSeconds = 0;
  let distanceMeters = 0;
  let travelSeconds = 0;
  let firstStartedAt: number | null = null;
  let lastEndedAt: number | null = null;
  let stopCount = 0;
  let stopDurationSeconds = 0;
  let leadCount = 0;

  for (const session of employee.sessions) {
    const started = Math.max(new Date(session.started_at).getTime(), dayStart);
    const sessionEnd = new Date(session.ended_at || session.expires_at).getTime();
    const ended = Math.min(sessionEnd, dayEnd, now);
    trackingDurationSeconds += Number.isFinite(started) && Number.isFinite(ended)
      ? Math.max(0, Math.floor((ended - started) / 1000))
      : 0;
    if (firstStartedAt === null || started < firstStartedAt) firstStartedAt = started;
    if (session.status === "active" && !session.ended_at) activeSessionCount += 1;
    else if (lastEndedAt === null || ended > lastEndedAt) lastEndedAt = ended;

    let previous: DailyTrackingSession["points"][number] | null = null;
    for (const point of [...session.points].sort((a, b) =>
      a.captured_at.localeCompare(b.captured_at) || compareTrackingIds(a.id, b.id)
    )) {
      const accuracy = point.accuracy_meters == null ? 100 : Number(point.accuracy_meters);
      if (accuracy > 100) continue;
      if (previous) {
        const toRadians = (value: number) => value * Math.PI / 180;
        const dLat = toRadians(Number(point.latitude) - Number(previous.latitude));
        const dLng = toRadians(Number(point.longitude) - Number(previous.longitude));
        const lat1 = toRadians(Number(previous.latitude));
        const lat2 = toRadians(Number(point.latitude));
        const haversine = Math.sin(dLat / 2) ** 2 +
          Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
        const segment = 2 * 6371000 * Math.asin(Math.sqrt(haversine));
        const elapsed = (
          new Date(point.captured_at).getTime() - new Date(previous.captured_at).getTime()
        ) / 1000;
        if (segment >= 5 && segment <= 250 && elapsed > 0 && elapsed <= 15 * 60) {
          distanceMeters += segment;
          travelSeconds += elapsed;
        }
      }
      previous = point;
    }

    stopCount += session.stops.length;
    stopDurationSeconds += session.stops.reduce(
      (total, stop) => total + Number(stop.day_duration_seconds || 0),
      0
    );
    leadCount += session.leads.length;
  }

  return {
    employee_id: employee.employee_id,
    employee_name: employee.employee_name,
    employee_code: employee.employee_code,
    tracking_date: date,
    session_count: employee.sessions.length,
    active_session_count: activeSessionCount,
    status: activeSessionCount ? "active" : "stopped",
    started_at: firstStartedAt === null ? null : new Date(firstStartedAt).toISOString(),
    ended_at: activeSessionCount || lastEndedAt === null ? null : new Date(lastEndedAt).toISOString(),
    tracking_duration_seconds: trackingDurationSeconds,
    distance_km: Number((distanceMeters / 1000).toFixed(2)),
    travel_seconds: Math.floor(travelSeconds),
    stop_count: stopCount,
    stop_duration_seconds: stopDurationSeconds,
    lead_count: leadCount,
    interruption_count: employee.summary.interruption_count || 0,
    interruption_duration_seconds: employee.summary.interruption_duration_seconds || 0,
    interruption_details: employee.summary.interruption_details || [],
  };
}

function mergeDailyTrackingDelta(current: DailyTrackingMap, delta: DailyTrackingDelta): DailyTrackingMap {
  const employees = new Map(current.employees.map((employee) => [employee.employee_id, employee]));
  for (const incomingEmployee of delta.employees) {
    const existingEmployee = employees.get(incomingEmployee.employee_id);
    const sessions = new Map(
      (existingEmployee?.sessions || []).map((session) => [session.session_id, session])
    );
    for (const incomingSession of incomingEmployee.sessions) {
      const existingSession = sessions.get(incomingSession.session_id);
      const points = new Map(
        (existingSession?.points || []).map((point) => [String(point.id), point])
      );
      for (const point of incomingSession.points) points.set(String(point.id), point);
      const stops = new Map(
        (existingSession?.stops || []).map((stop) => [String(stop.id), stop])
      );
      for (const stop of incomingSession.stops) stops.set(String(stop.id), stop);
      const leads = new Map(
        (existingSession?.leads || []).map((lead) => [String(lead.id), lead])
      );
      for (const lead of incomingSession.leads) leads.set(String(lead.id), lead);
      sessions.set(incomingSession.session_id, {
        ...existingSession,
        ...incomingSession,
        points: [...points.values()].sort((a, b) =>
          a.captured_at.localeCompare(b.captured_at) || compareTrackingIds(a.id, b.id)
        ),
        stops: [...stops.values()].sort((a, b) =>
          a.started_at.localeCompare(b.started_at) || compareTrackingIds(a.id, b.id)
        ),
        leads: [...leads.values()].sort((a, b) =>
          a.submitted_at.localeCompare(b.submitted_at) || compareTrackingIds(a.id, b.id)
        ),
      });
    }
    const mergedEmployee: DailyTrackingMap["employees"][number] = {
      employee_id: incomingEmployee.employee_id,
      employee_name: incomingEmployee.employee_name,
      employee_code: incomingEmployee.employee_code,
      sessions: [...sessions.values()].sort((a, b) =>
        a.started_at.localeCompare(b.started_at) || compareTrackingIds(a.session_id, b.session_id)
      ),
      summary: existingEmployee?.summary || {
        employee_id: incomingEmployee.employee_id,
        employee_name: incomingEmployee.employee_name,
        employee_code: incomingEmployee.employee_code,
        tracking_date: delta.date,
        session_count: 0,
        active_session_count: 0,
        status: "stopped",
        started_at: null,
        ended_at: null,
        tracking_duration_seconds: 0,
        distance_km: 0,
        travel_seconds: 0,
        stop_count: 0,
        stop_duration_seconds: 0,
        lead_count: 0,
      },
    };
    mergedEmployee.summary = calculateDailySummary(mergedEmployee, delta.date);
    employees.set(mergedEmployee.employee_id, mergedEmployee);
  }
  return { date: delta.date, employees: [...employees.values()] };
}

function isDailyTrackingDelta(
  data: DailyTrackingMap | DailyTrackingDelta
): data is DailyTrackingDelta {
  return "incremental" in data && data.incremental === true;
}


export default function FieldTrackingPage() {
  const { hasPermission, hasAnyPermission } = useAuthContext();
  const canAdminView = hasPermission("live_tracking.view_all");
  const canStart = hasPermission("live_tracking.start");
  const canStop = hasPermission("live_tracking.stop");

  const {
  isLoaded: googleMapsLoaded,
  loadError: googleMapsLoadError,
} = useJsApiLoader({
  id: "rockstar-google-maps",
  googleMapsApiKey: env.googleMapsApiKey,
});

  const [pendingPermissionAction, setPendingPermissionAction] = useState<
    "start" | "lead" | null
  >(null);

  const [permissionCheckBusy, setPermissionCheckBusy] = useState(false);

  const permissionResumeRef = useRef(false);

  const checkDevicePermissions = async () => {
    if (!Capacitor.isNativePlatform()) {
      return {
        locationEnabled: true,
        preciseLocationGranted: true,
        backgroundLocationGranted: true,
        notificationsGranted: true,
        internetAvailable: navigator.onLine,
      };
    }

    return await FieldTrackingNative.getPermissionStatus();
  };
  const [session, setSession] = useState<TrackingSession | null>(null);
  const [current, setCurrent] = useState<GeolocationPosition | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [gpsDiagnostics, setGpsDiagnostics] = useState<Array<{
  provider: string;
  accuracy: number | null;
  latitude: number;
  longitude: number;
  captured_at: number;
  accepted: boolean;
  reason: string;
}>>([]);
const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
const [diagnosticsLoading, setDiagnosticsLoading] = useState(false);

const loadGpsDiagnostics = async () => {
  try {
    setDiagnosticsLoading(true);
    setError('');
    const result = await FieldTrackingNative.getDiagnostics();
    const logs = Array.isArray(result.logs) ? result.logs : [];
    setGpsDiagnostics(logs);
    setDiagnosticsOpen(true);
    setNotice('Native GPS diagnostics loaded: ' + logs.length + ' records.');
  } catch (error) {
    console.error('Native GPS diagnostics failed:', error);
    setError('Native GPS diagnostics read hot nahi.');
  } finally {
    setDiagnosticsLoading(false);
  }
};
  const [live, setLive] = useState<LiveEmployee[]>([]);
  const [selectedBikeEmployeeId, setSelectedBikeEmployeeId] = useState<number | null>(null);
  const [followSelectedBike, setFollowSelectedBike] = useState(false);
  const [trackingAlerts, setTrackingAlerts] = useState<TrackingAlert[]>([]);
  const [trackingEmployees, setTrackingEmployees] = useState<TrackingEmployee[]>([]);
  const [employeeListState, setEmployeeListState] = useState<"loading" | "loaded" | "error">("loading");
  const [dailyMapResult, setDailyMapResult] = useState<{
    requestKey: string;
    data: DailyTrackingMap;
  } | null>(null);
  const [matchedRoutesResult, setMatchedRoutesResult] = useState<{
    requestSignature: string;
    data: DailyMatchedRoutes | null;
  } | null>(null);
  const [matchedRouteRetry, setMatchedRouteRetry] = useState(0);
  const [leadFormOpen, setLeadFormOpen] = useState(false);
  const [leadFormStep, setLeadFormStep] = useState<"type" | "details">("type");
  const [shortName, setShortName] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [phone, setPhone] = useState("");
  const [leadAddress, setLeadAddress] = useState("");
  const [leadType, setLeadType] = useState<"retail" | "project">("retail");
  const [retailType, setRetailType] = useState<RetailType>("");
  const [shopName, setShopName] = useState("");
  const [dealerName, setDealerName] = useState("");
  const [dealerCapacity, setDealerCapacity] = useState("");
  const [groupName, setGroupName] = useState("");
  const [currentBrand, setCurrentBrand] = useState("");
  const [currentBrandRate, setCurrentBrandRate] = useState("");
  const [siteName, setSiteName] = useState("");
  const [projectDesignation, setProjectDesignation] = useState("");
  const [shopPhoto, setShopPhoto] = useState<File | null>(null);
  const [photoValidationError, setPhotoValidationError] = useState(false);
  const [shopPhotoPreview, setShopPhotoPreview] = useState("");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [photoUploadId, setPhotoUploadId] = useState<string | null>(null);
  const [photoUploadState, setPhotoUploadState] = useState<"empty" | "captured" | "uploading" | "uploaded" | "failed">("empty");
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraFacingMode, setCameraFacingMode] = useState<"user" | "environment">("environment");
  const [cameraRequesting, setCameraRequesting] = useState(false);
  const [cameraPermissionDenied, setCameraPermissionDenied] = useState(false);
  const [leadPhotoUrl, setLeadPhotoUrl] = useState("");
  const [selectedLead, setSelectedLead] = useState<FieldLead | null>(null);
  const [selectedStopKey, setSelectedStopKey] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState(() => getAsiaKolkataDate());
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<number[]>([]);
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [employeeStatusFilter, setEmployeeStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [expandedReportEmployeeId, setExpandedReportEmployeeId] = useState<number | null>(null);
  const [expandedStopId, setExpandedStopId] = useState<string | null>(null);
  const intervalRef = useRef<number | null>(null);
  const uploadIntervalRef = useRef<number | null>(null);

const pendingGpsPointsRef = useRef<
  Parameters<typeof uploadGpsPoint>[0][]
>([]);

const gpsCaptureInFlightRef = useRef(false);
const gpsUploadInFlightRef = useRef(false);
  const dailyMapSyncRef = useRef<{
    requestKey: string;
    pointId: string;
    updatedAfter: string;
  } | null>(null);
  const dailyMapInFlightRef = useRef(false);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const previousPhotoUploadIdRef = useRef<string | null>(null);
  const cameraRequestIdRef = useRef(0);
  const cameraRequestActiveRef = useRef(false);
  const employeeSelectionKey = canAdminView
    ? [...selectedEmployeeIds].sort((left, right) => left - right).join(",")
    : "self";

  const dailyMapRequestKey = `${selectedDate}:${employeeSelectionKey}`;
  const dailyMap = dailyMapResult?.requestKey === dailyMapRequestKey
    ? dailyMapResult.data
    : null;
  const hasDailyMap = dailyMap !== null;

  const dailyMapRouteSignature = dailyMap
    ? dailyMap.employees.flatMap((employee) =>
      employee.sessions.map((trackingSession) => {
        const latestPoint = trackingSession.points[trackingSession.points.length - 1];
        return [
          employee.employee_id,
          trackingSession.session_id,
          trackingSession.points.length,
          latestPoint?.id ?? "",
          latestPoint?.captured_at ?? "",
        ].join(":");
      })
    ).join("|")
    : "";
  const matchedRouteRequestSignature =
    `${dailyMapRequestKey}:${dailyMapRouteSignature}`;


  useEffect(() => {
    if (!hasDailyMap) return;

    let active = true;
    let retryTimer: number | null = null;
    const requestSignature = matchedRouteRequestSignature;

    getDailyMatchedRoutes(
      selectedDate,
      canAdminView ? selectedEmployeeIds : undefined
    )
      .then((data) => {
        if (!active) return;

        setMatchedRoutesResult({ requestSignature, data });

        // Retry only while at least one route-gap recovery is pending.
        const hasPendingRecovery = data.employees?.some((employee) =>
          employee.sessions?.some(
            (session) => session.recovery_pending === true
          )
        );

        if (hasPendingRecovery) {
          retryTimer = window.setTimeout(
            () => setMatchedRouteRetry((attempt) => attempt + 1),
            30000
          );
        }
      })
      .catch((reason) => {
        if (!active) return;

        setMatchedRoutesResult({ requestSignature, data: null });
        setError(getErrorMessage(reason, "Unable to load road-matched routes."));

        retryTimer = window.setTimeout(
          () => setMatchedRouteRetry((attempt) => attempt + 1),
          30000
        );
      });

    return () => {
      active = false;

      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
      }
    };
  }, [
    hasDailyMap,
    dailyMapRequestKey,
    matchedRouteRequestSignature,
    selectedDate,
    selectedEmployeeIds,
    canAdminView,
    matchedRouteRetry,
  ]);

  useEffect(() => {
    if (!cameraVideoRef.current || !cameraStream) return;
    cameraVideoRef.current.srcObject = cameraStream;
    void cameraVideoRef.current.play().catch(() => {
      setError("Unable to start the camera preview. Check camera permission and try again.");
    });
  }, [cameraStream]);

  useEffect(() => {
    const preview = shopPhotoPreview;
    return () => {
      if (preview.startsWith("blob:")) URL.revokeObjectURL(preview);
    };
  }, [shopPhotoPreview]);

  useEffect(() => () => {
    cameraStream?.getTracks().forEach((track) => track.stop());
  }, [cameraStream]);

  useEffect(() => () => {
    cameraRequestIdRef.current += 1;
    cameraRequestActiveRef.current = false;
  }, []);

  useEffect(() => {
    if (!selectedLead || !selectedLead.shop_photo_path) {
      setLeadPhotoUrl("");
      return;
    }
    let active = true;
    let objectUrl = "";
    getFieldLeadPhoto(selectedLead.id)
      .then((photo) => {
        objectUrl = URL.createObjectURL(photo);
        if (active) setLeadPhotoUrl(objectUrl);
        else URL.revokeObjectURL(objectUrl);
      })
      .catch((reason) => {
        if (active) setError(reason?.response?.data?.message || "Unable to load the lead photo.");
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [selectedLead]);

  const refreshEmployeeData = async () => {
    const status = await getTrackingStatus();
    setSession(status.session);
    if (Capacitor.isNativePlatform() && status.session?.status === "active") {
      const accessToken = getAccessToken();
      const refreshToken = getRefreshToken();
      if (!accessToken) {
        setError("The Android tracking service cannot resume without an access token. Sign in again.");
        return;
      }
      await FieldTrackingNative.start({
        sessionId: status.session.id,
        apiBaseUrl: env.apiBaseUrl,
        accessToken,
        refreshToken: refreshToken || "",
      });

      try {
        const recovery =
          await FieldTrackingNative.getTrackingRecoveryPermissionStatus();

        if (!recovery.granted) {
          setNotice(
            "Tracking is active. Enable Alarms & reminders permission in Android Settings for automatic tracking recovery."
          );
        }
      } catch (recoveryError) {
        console.warn("Unable to check tracking recovery permission.", recoveryError);
      }
    }
  };

  useEffect(() => {
    refreshEmployeeData().catch((reason) => setError(reason?.response?.data?.message || "Unable to load tracking status."));
  }, []);
  useEffect(() => {
  if (canAdminView) return;

  let active = true;
  let timer: number | null = null;

  const pollTrackingStatus = async () => {
    let nextDelay = 60000;

    try {
      const status = await getTrackingStatus();

      if (!active) return;

      setSession(status.session);

      nextDelay = status.session?.status === "active"
        ? 30000
        : 60000;
    } catch (reason) {
      if (active) {
        setError(
          getErrorMessage(
            reason,
            "Unable to refresh tracking status."
          )
        );
      }
    } finally {
      if (active) {
        timer = window.setTimeout(pollTrackingStatus, nextDelay);
      }
    }
  };

  timer = window.setTimeout(pollTrackingStatus, 30000);

  return () => {
    active = false;

    if (timer !== null) {
      window.clearTimeout(timer);
    }
  };
}, [canAdminView]);

  useEffect(() => {
    if (!canAdminView) return;
    let active = true;
    getAdminEmployees()
      .then((employees) => {
        if (active) {
          setTrackingEmployees(employees);
          setEmployeeListState("loaded");
        }
      })
      .catch((reason) => {
        if (active) {
          setEmployeeListState("error");
          setError(reason?.response?.data?.message || "Unable to load Field Tracking employees.");
        }
      });
    return () => {
      active = false;
    };
  }, [canAdminView]);

  useEffect(() => {
    if (!canAdminView) return;
    let active = true;
    let timer: number | null = null;
    let inFlight = false;
    const schedule = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = null;
      if (active && !document.hidden) {
        timer = window.setTimeout(() => {
          timer = null;
          void loadLivePositions();
        }, livePollDelay);
      }
    };
    let livePollDelay = 60000;
    const loadLivePositions = async () => {
      if (!active || document.hidden) return;
      if (inFlight) {
        schedule();
        return;
      }
      inFlight = true;
      try {
        const data = await getAdminLiveDashboard(
  selectedEmployeeIds.length ? selectedEmployeeIds : undefined
);
        if (active) {
          setLive(data.employees);
          livePollDelay = data.has_active_tracking ? 15000 : 60000;
        }
      } catch (reason: unknown) {
        if (active) setError(getErrorMessage(reason, "Unable to load live employee locations."));
      } finally {
        inFlight = false;
        schedule();
      }
    };
    const handleVisibility = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = null;
      if (!document.hidden) void loadLivePositions();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    void loadLivePositions();
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", handleVisibility);
      if (timer !== null) window.clearTimeout(timer);
    };
}, [canAdminView, selectedEmployeeIds]);

  useEffect(() => {
    if (!canAdminView) return;
    let active = true;
    let timer: number | null = null;
    let previousNewestId = 0;

const loadAlerts = async () => {
  try {
    const alerts = await getTrackingAlerts({ status: "open" });
    if (!active) return;

    // Hide suspected interruption alerts from the UI.
// Hide these alert types from the UI.
const hiddenEventTypes = [
  "SUSPECTED_INTERRUPTION",
  "MANUALLY_STOPPED",
];

const visibleAlerts = alerts.filter(
  (alert) =>
    !hiddenEventTypes.includes(
      String(alert.event_type || "").toUpperCase()
    )
);

    setTrackingAlerts(visibleAlerts);

    // Show notices only for visible alert types.
    const newest = visibleAlerts[0];

    if (newest && Number(newest.id) > previousNewestId) {
      previousNewestId = Number(newest.id);

      setNotice(
        `${newest.employee_name} (${newest.employee_code}) - ${newest.event_type}`
      );
    }
  } catch (reason: unknown) {
    if (active) {
      setError(
        getErrorMessage(reason, "Unable to load tracking alerts.")
      );
    }
  } finally {
    if (active) {
      timer = window.setTimeout(loadAlerts, 30000);
    }
  }
};

    void loadAlerts();
    return () => {
      active = false;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [canAdminView]);

  const hasActiveTracking = canAdminView
    ? live.length > 0
    : session?.status === "active";

  useEffect(() => {
    const requestKey = dailyMapRequestKey;
    if (dailyMapSyncRef.current?.requestKey !== requestKey) {
      dailyMapSyncRef.current = { requestKey, pointId: "0", updatedAfter: "" };
    }
    let active = true;
    let timer: number | null = null;
const isToday = selectedDate === getAsiaKolkataDate();

// Today's reports must continue syncing even after tracking stops.
const shouldPoll = isToday;

const schedule = (delay = hasActiveTracking ? 10000 : 60000) => {
      if (timer !== null) window.clearTimeout(timer);
      timer = null;
      if (active && !document.hidden && shouldPoll) {
        timer = window.setTimeout(() => {
          timer = null;
          void loadDailyMap();
        }, delay);
      }
    };
    const loadDailyMap = async () => {
      if (!active || document.hidden) return;
      if (dailyMapInFlightRef.current) {
        schedule(250);
        return;
      }
      dailyMapInFlightRef.current = true;
      const syncState = dailyMapSyncRef.current;
      const sync = syncState?.updatedAfter
        ? { pointId: syncState.pointId, updatedAfter: syncState.updatedAfter }
        : undefined;
      try {
        const data = await getDailyTrackingMap(
          selectedDate,
          canAdminView ? selectedEmployeeIds : undefined,
          sync
        );
        if (!active) return;
        if (isDailyTrackingDelta(data)) {
          setDailyMapResult((previous) => previous?.requestKey === requestKey
            ? { requestKey, data: mergeDailyTrackingDelta(previous.data, data) }
            : previous);
        } else {
          setDailyMapResult({ requestKey, data });
        }
        if (dailyMapSyncRef.current?.requestKey === requestKey) {
          dailyMapSyncRef.current = {
            requestKey,
            pointId: data.sync_cursor || "0",
            updatedAfter: data.sync_at || new Date().toISOString(),
          };
        }
      } catch (reason: unknown) {
        if (active) setError(getErrorMessage(reason, "Unable to load daily tracking data."));
      } finally {
        dailyMapInFlightRef.current = false;
        schedule();
      }
    };
    const handleVisibility = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = null;
      if (!document.hidden) void loadDailyMap();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    void loadDailyMap();
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", handleVisibility);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [
    selectedDate,
    selectedEmployeeIds,
    canAdminView,
    dailyMapRequestKey,
    hasActiveTracking,
  ]);


  const captureAndUpload = () => {
    if (Capacitor.isNativePlatform()) return;
    if (!session || session.status !== "active") return;
    if (gpsCaptureInFlightRef.current) return;

    gpsCaptureInFlightRef.current = true;

    navigator.geolocation.getCurrentPosition(
      (position) => {
        gpsCaptureInFlightRef.current = false;
        setCurrent(position);

        const payload = {
          session_id: session.id,
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy_meters: position.coords.accuracy,
          speed_mps: position.coords.speed,
          heading_degrees: position.coords.heading,
          captured_at: new Date(position.timestamp).toISOString(),
          device_point_id: `${session.id}-${position.timestamp}`,
        };

        pendingGpsPointsRef.current.push(payload);
      },
      (reason) => {
        gpsCaptureInFlightRef.current = false;
        setError(reason.message || "GPS location is unavailable.");
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      }
    );
  };

  const uploadPendingGpsPoints = async () => {
    if (gpsUploadInFlightRef.current) return;
    if (!pendingGpsPointsRef.current.length) return;

    gpsUploadInFlightRef.current = true;

    const batch = pendingGpsPointsRef.current.splice(0);

    try {
      for (let index = 0; index < batch.length; index += 1) {
        try {
          await uploadGpsPoint(batch[index]);
        } catch (reason: any) {
          pendingGpsPointsRef.current.unshift(...batch.slice(index));

          setError(
            reason?.response?.data?.message ||
            "GPS points could not be uploaded. They will be retried."
          );

          break;
        }
      }
    } finally {
      gpsUploadInFlightRef.current = false;
    }
  };

  useEffect(() => {
    if (Capacitor.isNativePlatform()) return;

    if (session?.status !== "active") {
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
      }

      if (uploadIntervalRef.current !== null) {
        window.clearInterval(uploadIntervalRef.current);
      }

      intervalRef.current = null;
      uploadIntervalRef.current = null;
      pendingGpsPointsRef.current = [];
      return;
    }

    // Capture GPS every 5 seconds.
    void captureAndUpload();

    intervalRef.current = window.setInterval(() => {
      captureAndUpload();
    }, 5000);

    // Upload captured GPS points every 10 seconds.
    uploadIntervalRef.current = window.setInterval(() => {
      void uploadPendingGpsPoints();
    }, 10000);

    return () => {
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
      }

      if (uploadIntervalRef.current !== null) {
        window.clearInterval(uploadIntervalRef.current);
      }

      intervalRef.current = null;
      uploadIntervalRef.current = null;
    };
  }, [session?.id, session?.status]);


const handleStart = async () => {
  setError("");
  setNotice("");

  if (!navigator.geolocation) {
    setError("GPS is not supported by this device.");
    return;
  }

  if (permissionCheckBusy) return;

  setBusy(true);
  setPermissionCheckBusy(true);
  setUploadProgress(0);

  try {
    if (Capacitor.isNativePlatform()) {
      let status = await checkDevicePermissions();

      if (!status.locationEnabled) {
        setPendingPermissionAction("start");
        setError(
          "Turn On Device Location: Your device location is currently turned OFF. Please turn ON Location Services to start tracking your field visits."
        );
        await FieldTrackingNative.openLocationSettings();
        return;
      }

      if (!status.preciseLocationGranted) {
        const result = await FieldTrackingNative.requestPreciseLocation();

        if (!result.granted) {
          setPendingPermissionAction(null);
          setError(
            'Allow Precise Location: Please enable Precise Location to accurately track your movements and record the correct travel route.'
          );
          return;
        }

        status = await checkDevicePermissions();
      }

      if (!status.backgroundLocationGranted) {
        setPendingPermissionAction("start");
        setError(
          'Allow Background Location: Please select "Allow all the time" to continue tracking even when the app is minimized or your phone screen is locked.'
        );
        await FieldTrackingNative.openBackgroundLocationSettings();
        return;
      }

      if (!status.notificationsGranted) {
        const result = await FieldTrackingNative.requestNotifications();

        if (!result.granted) {
          setPendingPermissionAction(null);
          setError(
            "Allow Notifications: Please allow notifications so you can see the Field Tracking status while tracking is active."
          );
          return;
        }

        status = await checkDevicePermissions();
      }

      if (!status.internetAvailable) {
        setPendingPermissionAction("start");
        setError(
          "Internet Connection Required: Your internet connection is currently OFF. Please turn ON Wi-Fi or Mobile Data to start Field Tracking and sync your location data."
        );
        await FieldTrackingNative.openInternetPanel();
        return;
      }
    } else if (!navigator.onLine) {
      setError(
        "Internet Connection Required: Please turn ON your internet connection to start Field Tracking."
      );
      return;
    }

    setPendingPermissionAction(null);

    await new Promise<void>((resolve, reject) =>
      navigator.geolocation.getCurrentPosition(
        () => resolve(),
        (reason) =>
          reject(new Error(reason.message || "GPS permission is required.")),
        {
          enableHighAccuracy: true,
          timeout: 15000,
        }
      )
    );

    const nextSession = await startTracking();

    if (Capacitor.isNativePlatform()) {
      const accessToken = getAccessToken();

      if (!accessToken) {
        await stopTracking(nextSession.id);
        throw new Error(
          "The Android tracking service cannot start without an access token. Sign in again."
        );
      }

      try {
        await FieldTrackingNative.start({
          sessionId: nextSession.id,
          apiBaseUrl: env.apiBaseUrl,
          accessToken,
          refreshToken: getRefreshToken() || "",
        });
      } catch (nativeError) {
        try {
          const stopped = await stopTracking(nextSession.id);
          setSession(stopped);
        } catch {
          setSession(nextSession);
          throw new Error(
            "Android tracking failed to start, and the server session could not be stopped. Stop tracking manually."
          );
        }

        throw nativeError;
      }
    }

      setSession(nextSession);

    let recoveryPermissionGranted = true;

    if (Capacitor.isNativePlatform()) {
      try {
        const recovery =
          await FieldTrackingNative.getTrackingRecoveryPermissionStatus();

        recoveryPermissionGranted = recovery.granted;
      } catch (recoveryError) {
        console.warn("Unable to check tracking recovery permission.", recoveryError);
        recoveryPermissionGranted = false;
      }
    }

    setNotice(
      recoveryPermissionGranted
        ? "Tracking started."
        : "Tracking started, but automatic recovery is not enabled. Enable Alarms & reminders permission in Android Settings."
    );
  } catch (reason: any) {
    setError(reason?.message || "Unable to start tracking.");
  } finally {
    setBusy(false);
    setPermissionCheckBusy(false);
  }
};


  const handleStop = async () => {
    if (!session) return;
    setBusy(true);
    try {
      if (Capacitor.isNativePlatform()) await FieldTrackingNative.flushBeforeStop();
      const stopped = await stopTracking(session.id);
      setSession(stopped);
      if (Capacitor.isNativePlatform()) {
        await FieldTrackingNative.stop();
      }
      setNotice("Tracking stopped.");
    } catch (reason: any) {
      if (Capacitor.isNativePlatform()) {
        await FieldTrackingNative.resume().catch((resumeError) => {
          setError(resumeError?.message || "Tracking could not resume after the stop request failed.");
        });
      }
      setError(reason?.response?.data?.message || "Unable to stop tracking.");
    } finally {
      setBusy(false);
    }
  };


const openLeadForm = async () => {
  // Modal immediately open
  setError("");
  setNotice("");
  setPhotoValidationError(false);
  setLeadFormStep("type");
  setLeadFormOpen(true);

  if (!navigator.geolocation) {
    setError("GPS is not available.");
    return;
  }

  if (permissionCheckBusy) return;

  setPermissionCheckBusy(true);

  try {
    if (Capacitor.isNativePlatform()) {
      let status = await checkDevicePermissions();

      if (!status.locationEnabled) {
        setPendingPermissionAction("lead");
        setError(
          "Turn On Device Location: Your device location is currently turned OFF. Please turn ON Location Services to capture your current location."
        );
        await FieldTrackingNative.openLocationSettings();
        return;
      }

      if (!status.preciseLocationGranted) {
        const result = await FieldTrackingNative.requestPreciseLocation();

        if (!result.granted) {
          setPendingPermissionAction(null);
          setError(
            "Allow Precise Location: Please enable Precise Location to accurately record your current location."
          );
          return;
        }

        status = await checkDevicePermissions();
      }

      if (!status.internetAvailable) {
        setPendingPermissionAction("lead");
        setError(
          "Internet Connection Required: Please turn ON your internet connection to continue creating a lead at your current location."
        );
        await FieldTrackingNative.openInternetPanel();
        return;
      }
    } else if (!navigator.onLine) {
      setError(
        "Internet Connection Required: Please turn ON your internet connection to continue creating a lead at your current location."
      );
      return;
    }

    setPendingPermissionAction(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCurrent(position);
      },
      (reason) => {
        setError(reason.message || "GPS permission is required.");
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  } catch (reason: any) {
    setError(reason?.message || "Unable to get current location.");
  } finally {
    setPermissionCheckBusy(false);
  }
};

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const handleAppVisible = async () => {
      if (document.visibilityState !== "visible") return;
      if (!pendingPermissionAction || permissionResumeRef.current) return;

      permissionResumeRef.current = true;

      try {
        const action = pendingPermissionAction;

        // Re-check and continue the pending action.
        setPendingPermissionAction(null);

        if (action === "start") {
          await handleStart();
        } else if (action === "lead") {
          await openLeadForm();
        }
      } catch (error: any) {
        setError(error?.message || "Unable to resume the requested action.");
      } finally {
        permissionResumeRef.current = false;
      }
    };

    document.addEventListener("visibilitychange", handleAppVisible);

    return () => {
      document.removeEventListener("visibilitychange", handleAppVisible);
    };
  }, [pendingPermissionAction]);

  const resetLeadTypeFields = () => {
    cameraRequestIdRef.current += 1;
    cameraRequestActiveRef.current = false;
    setCameraRequesting(false);
    cameraStream?.getTracks().forEach((track) => track.stop());
    setCameraStream(null);

    const pendingPhotoId = photoUploadId || previousPhotoUploadIdRef.current;
    if (pendingPhotoId) {
      discardFieldLeadPhoto(pendingPhotoId).catch((reason) => {
        setError(reason?.response?.data?.message || "The unused photo upload could not be discarded.");
      });
    }
    previousPhotoUploadIdRef.current = null;
    setPhotoUploadId(null);
    setPhotoUploadState("empty");
    setShopPhoto(null);
    setShopPhotoPreview("");
    setPhotoValidationError(false);
    setCameraPermissionDenied(false);
    setUploadProgress(0);
    setShortName("");
    setDealerName("");
    setShopName("");
    setContactPerson("");
    setPhone("");
    setLeadAddress("");
    setProjectDesignation("");
    setGroupName("");
    setCurrentBrand("");
    setCurrentBrandRate("");
    setDealerCapacity("");
    setSiteName("");
  };

  const handleMainLeadTypeChange = (nextType: "retail" | "project") => {
    if (nextType === leadType) return;
    resetLeadTypeFields();
    setRetailType("");
    setLeadType(nextType);
    if (nextType === "project") setLeadFormStep("details");
  };

  const handleRetailTypeChange = (nextType: RetailType) => {
    if (nextType === retailType) return;
    resetLeadTypeFields();
    setRetailType(nextType);
    if (nextType) setLeadFormStep("details");
  };

  const uploadCapturedPhoto = async (file: File, previousUploadId: string | null) => {
    setShopPhoto(file);
    setPhotoUploadId(null);
    setPhotoUploadState("uploading");
    setPhotoValidationError(false);
    setUploadProgress(0);
    try {
      const uploaded = await uploadFieldLeadPhoto(file, setUploadProgress);
      setPhotoUploadId(uploaded.upload_id);
      setPhotoUploadState("uploaded");
      setNotice("Shop/site photo uploaded successfully.");
      if (previousUploadId) {
        await discardFieldLeadPhoto(previousUploadId).catch((reason) => {
          setError(reason?.response?.data?.message || "The previous unused photo could not be discarded.");
        });
      }
      previousPhotoUploadIdRef.current = null;
    } catch (reason: any) {
      setPhotoUploadState("failed");
      setError(reason?.response?.data?.message || "Photo upload failed. Retry the upload before submitting the lead.");
    }
  };

  const captureShopPhoto = async () => {
    if (cameraRequestActiveRef.current || cameraStream) return;
    cameraRequestActiveRef.current = true;
    const requestId = ++cameraRequestIdRef.current;
    setCameraRequesting(true);
    setError("");
    setNotice("");
    const previousUploadId = photoUploadId || previousPhotoUploadIdRef.current;
    previousPhotoUploadIdRef.current = previousUploadId || previousPhotoUploadIdRef.current;
    setShopPhoto(null);
    setShopPhotoPreview("");
    setPhotoUploadId(null);
    setPhotoUploadState("empty");
    setUploadProgress(0);
    setCameraPermissionDenied(false);

    try {
      if (Capacitor.isNativePlatform()) {
        let permission = await Camera.checkPermissions();
        if (requestId !== cameraRequestIdRef.current) return;
        if (permission.camera !== "granted") {
          permission = await Camera.requestPermissions({ permissions: ["camera"] });
        }
        if (requestId !== cameraRequestIdRef.current) return;
        if (permission.camera !== "granted") {
          setCameraPermissionDenied(true);
          throw new Error("Camera permission is required. Allow camera access, then try again.");
        }
        const photo = await Camera.takePhoto({
          quality: 85,
          cameraDirection: CameraDirection.Rear,
          editable: "no",
          saveToGallery: false,
          correctOrientation: true,
        });
        if (requestId !== cameraRequestIdRef.current) return;
        if (!photo.uri) throw new Error("The camera did not return a captured image.");
        const localPhotoUrl = Capacitor.convertFileSrc(photo.uri);
        const photoResponse = await fetch(localPhotoUrl);
        if (requestId !== cameraRequestIdRef.current) return;
        if (!photoResponse.ok) throw new Error("Unable to read the captured camera photo.");
        const blob = await photoResponse.blob();
const file = new File([blob], "shop-site.jpg", { type: "image/jpeg" });

setShopPhotoPreview((previousPreview) => {
  if (previousPreview) {
    URL.revokeObjectURL(previousPreview);
  }

  return URL.createObjectURL(file);
});

setPhotoUploadState("captured");
await uploadCapturedPhoto(file, previousPhotoUploadIdRef.current);
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera access is unavailable in this browser or page context. Use a supported browser over HTTPS and allow camera access in site settings.");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
  video: {
    facingMode: { ideal: cameraFacingMode },
  },
  audio: false,
});
      if (requestId !== cameraRequestIdRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      setCameraStream(stream);
    } catch (reason: any) {
      if (requestId !== cameraRequestIdRef.current) return;
      const denied = reason?.name === "NotAllowedError" || reason?.name === "PermissionDeniedError";
      if (denied) {
        setCameraPermissionDenied(true);
      }
      setPhotoUploadState("empty");
      if (denied) {
        setError(Capacitor.isNativePlatform()
          ? "Camera permission was denied. Allow Camera in Android app settings, then close and reopen this form."
          : "Camera permission was denied. Allow camera access for this site in browser settings, then close and reopen this form.");
      } else if (["NotFoundError", "NotReadableError", "OverconstrainedError", "NotSupportedError"].includes(reason?.name)) {
        setError("No usable camera is available. Connect or enable a camera, close other apps using it, and check this site's browser camera settings.");
      } else {
        setError(reason?.message || "Unable to access the camera. Check this site's browser camera settings and try again.");
      }
    } finally {
      if (requestId === cameraRequestIdRef.current) {
        cameraRequestActiveRef.current = false;
        setCameraRequesting(false);
      }
    }
  };
  const switchCamera = async () => {
  const nextMode = cameraFacingMode === "environment" ? "user" : "environment";

  cameraStream?.getTracks().forEach((track) => track.stop());
  setCameraStream(null);
  setCameraFacingMode(nextMode);

  cameraRequestActiveRef.current = false;

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: nextMode },
      },
      audio: false,
    });

    setCameraStream(stream);
    setError("");
  } catch (reason: any) {
    setError(reason?.message || "Unable to switch camera.");
  }
};

  const captureWebCameraFrame = async () => {
    const video = cameraVideoRef.current;
    if (!video || !cameraStream || video.videoWidth === 0 || video.videoHeight === 0) {
      setError("Camera preview is not ready. Wait for the camera, then try again.");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      setError("Unable to capture an image from the camera.");
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    cameraStream.getTracks().forEach((track) => track.stop());
    setCameraStream(null);
    canvas.toBlob(async (blob) => {
      if (!blob) {
        setError("The camera image could not be captured.");
        return;
      }
      const file = new File([blob], "shop-site.jpg", { type: "image/jpeg" });
      setShopPhotoPreview(URL.createObjectURL(file));
      setPhotoUploadState("captured");
      await uploadCapturedPhoto(file, previousPhotoUploadIdRef.current);
    }, "image/jpeg", 0.88);
  };

  const closeCameraPreview = () => {
    cameraRequestIdRef.current += 1;
    cameraRequestActiveRef.current = false;
    setCameraRequesting(false);
    cameraStream?.getTracks().forEach((track) => track.stop());
    setCameraStream(null);
    setError("");
  };

  const retryShopPhotoUpload = async () => {
    if (!shopPhoto) return;
    await uploadCapturedPhoto(shopPhoto, previousPhotoUploadIdRef.current);
  };

  const openCameraSettings = async () => {
    if (!Capacitor.isNativePlatform()) {
      setError("Enable camera permission in your browser's site settings, then retry.");
      return;
    }
    try {
      await FieldTrackingNative.openAppSettings();
    } catch (reason: any) {
      setError(reason?.message || "Unable to open app settings. Enable camera permission in Android settings.");
    }
  };

  const closeLeadForm = () => {
    setLeadFormOpen(false);
    setLeadFormStep("type");
    cameraRequestIdRef.current += 1;
    cameraRequestActiveRef.current = false;
    setCameraRequesting(false);
    cameraStream?.getTracks().forEach((track) => track.stop());
    setCameraStream(null);
    const pendingPhotoId = photoUploadId || previousPhotoUploadIdRef.current;
    if (pendingPhotoId) {
      discardFieldLeadPhoto(pendingPhotoId).catch((reason) => {
        setError(reason?.response?.data?.message || "The unused photo upload could not be discarded.");
      });
    }
    previousPhotoUploadIdRef.current = null;
    setPhotoUploadId(null);
    setPhotoUploadState("empty");
    setPhotoValidationError(false);
    setCameraPermissionDenied(false);
    setShopPhoto(null);
    setShopPhotoPreview("");
    setLeadType("retail");
    setRetailType("");
    setShortName("");
    setShopName("");
    setDealerName("");
    setDealerCapacity("");
    setGroupName("");
    setContactPerson("");
    setProjectDesignation("");
    setCurrentBrand("");
    setCurrentBrandRate("");
    setSiteName("");
    setPhone("");
    setLeadAddress("");
  };

  const submitLead = async (event: FormEvent) => {
    event.preventDefault();
    if (leadFormStep === "type") return;
    if (leadType === "retail" && !retailType) {
      setError("Select a Retail Type before submitting.");
      return;
    }
    if (!current) {
      setError("Capture the GPS location before submitting.");
      return;
    }
    if (!shopPhoto || !photoUploadId || photoUploadState !== "uploaded") {
      setPhotoValidationError(true);
      return;
    }
    setBusy(true);
    try {
      const submissionPosition = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 15000 })
      );
      await createFieldLead({
        short_name: shortName,
        phone,
        address: leadAddress,
        lead_type: leadType,
        retail_type: leadType === "retail" ? retailType : null,
        ...(leadType === "retail" && retailType === "shop"
          ? { shop_name: shopName }
          : {}),
        ...(leadType === "retail" && retailType === "dealer"
          ? { dealer_name: dealerName, dealer_capacity: dealerCapacity }
          : {}),
        ...(leadType === "project"
          ? { group_name: groupName, site_name: siteName }
          : {}),
        ...(leadType === "project" || retailType !== ""
          ? { contact_person: contactPerson, contact_person_designation: projectDesignation }
          : {}),
        ...(leadType === "retail"
          ? { current_brand: currentBrand, current_brand_rate: currentBrandRate === "" ? null : Number(currentBrandRate) }
          : {}),
        latitude: submissionPosition.coords.latitude,
        longitude: submissionPosition.coords.longitude,
        gps_accuracy_meters: submissionPosition.coords.accuracy,
        ...(session?.status === "active" ? { tracking_session_id: session.id } : {}),
        shop_photo_upload_id: photoUploadId,
      });
      setLeadFormOpen(false);
      setLeadFormStep("type");
      setShortName("");
      setContactPerson("");
      setPhone("");
      setLeadAddress("");
      setLeadType("retail");
      setRetailType("");
      setShopName("");
      setDealerName("");
      setDealerCapacity("");
      setGroupName("");
      setCurrentBrand("");
      setCurrentBrandRate("");
      setSiteName("");
      setContactPerson("");
      setProjectDesignation("");
      setShopPhoto(null);
      setShopPhotoPreview("");
      setPhotoUploadId(null);
      setPhotoUploadState("empty");
      setPhotoValidationError(false);
      setUploadProgress(100);
      setNotice("Lead submitted successfully.");
      const syncState = dailyMapSyncRef.current;
      const sync = syncState?.requestKey === dailyMapRequestKey && syncState.updatedAfter
        ? { pointId: syncState.pointId, updatedAfter: syncState.updatedAfter }
        : undefined;
      const updatedMap = await getDailyTrackingMap(
        selectedDate,
        canAdminView ? selectedEmployeeIds : undefined,
        sync
      );
      if (isDailyTrackingDelta(updatedMap)) {
        setDailyMapResult((previous) => previous?.requestKey === dailyMapRequestKey
          ? { requestKey: dailyMapRequestKey, data: mergeDailyTrackingDelta(previous.data, updatedMap) }
          : previous);
      } else {
        setDailyMapResult({ requestKey: dailyMapRequestKey, data: updatedMap });
      }
      if (dailyMapSyncRef.current?.requestKey === dailyMapRequestKey) {
        dailyMapSyncRef.current = {
          requestKey: dailyMapRequestKey,
          pointId: updatedMap.sync_cursor || "0",
          updatedAfter: updatedMap.sync_at || new Date().toISOString(),
        };
      }
    } catch (reason: any) {
      setError(reason?.response?.data?.message || reason?.message || "Unable to submit lead.");
    } finally {
      setBusy(false);
    }
  };

  const dailyEmployees = dailyMap?.employees || EMPTY_DAILY_EMPLOYEES;
  const routeSegments = useMemo(
    () => dailyEmployees.flatMap((employee) => employee.sessions.map((session) => ({
      employee_id: employee.employee_id,
      employee_name: employee.employee_name,
      session_id: session.session_id,
      points: session.points,
    }))),
    [dailyEmployees]
  );
  const matchedRoutes = useMemo(() => {
    if (
      matchedRoutesResult?.requestSignature !== matchedRouteRequestSignature ||
      !matchedRoutesResult.data
    ) {
      return [];
    }

    return matchedRoutesResult.data.employees.flatMap((employee) =>
      employee.sessions
        .map((session) => ({
          employee_id: employee.employee_id,
          session_id: session.session_id,
          match_status: session.match_status,
          matched_point_count: session.matched_point_count,
          segments: session.route_geometry?.type === "MultiLineString"
            ? session.route_geometry.coordinates.map((line) =>
              line
                .filter(
                  (coordinate) =>
                    Number.isFinite(Number(coordinate[0])) &&
                    Number(coordinate[0]) >= -180 &&
                    Number(coordinate[0]) <= 180 &&
                    Number.isFinite(Number(coordinate[1])) &&
                    Number(coordinate[1]) >= -90 &&
                    Number(coordinate[1]) <= 90
                )
                .map(
                  (coordinate) =>
                    [Number(coordinate[1]), Number(coordinate[0])] as [number, number]
                )
            )
            : [],

            recoveredSegments: (session.recovered_segments || []).flatMap((recovery) => {
              const coordinates = recovery.geometry?.coordinates;

              if (
                recovery.geometry?.type !== "LineString" ||
                !Array.isArray(coordinates)
              ) {
                return [];
              }

              const positions = coordinates
                .filter(
                  (coordinate) =>
                    Array.isArray(coordinate) &&
                    Number.isFinite(Number(coordinate[0])) &&
                    Number(coordinate[0]) >= -180 &&
                    Number(coordinate[0]) <= 180 &&
                    Number.isFinite(Number(coordinate[1])) &&
                    Number(coordinate[1]) >= -90 &&
                    Number(coordinate[1]) <= 90
                )
                .map(
                  (coordinate) =>
                    [Number(coordinate[1]), Number(coordinate[0])] as [number, number]
                );

              return positions.length >= 2 ? [positions] : [];
            }),
        }))
    );
  }, [matchedRoutesResult, matchedRouteRequestSignature]);



  const dailyStops = useMemo(() => {
    const stops = dailyEmployees.flatMap((employee) => employee.sessions.flatMap((trackingSession) =>
      trackingSession.stops.map((stop) => ({
        ...stop,
        employee_id: employee.employee_id,
        employee_name: employee.employee_name,
        employee_code: employee.employee_code,
      }))
    ));
    stops.sort((left, right) =>
      left.employee_name.localeCompare(right.employee_name) ||
      left.started_at.localeCompare(right.started_at) ||
      left.id - right.id
    );
    const stopCounts = new Map<number, number>();
    return stops.map((stop) => {
      const stop_number = (stopCounts.get(stop.employee_id) || 0) + 1;
      stopCounts.set(stop.employee_id, stop_number);
      return { ...stop, stop_number };
    });
  }, [dailyEmployees]);
  const dailyLeads = useMemo(
    () => dailyEmployees.flatMap((employee) => employee.sessions.flatMap((trackingSession) =>
      trackingSession.leads.map((lead) => ({
        ...lead,
        employee_id: employee.employee_id,
        employee_name: employee.employee_name,
      }))
    )),
    [dailyEmployees]
  );
  const isSelectedDateToday = selectedDate === getAsiaKolkataDate();
  const visibleLiveEmployees = useMemo<LiveEmployee[]>(() => {
    if (!isSelectedDateToday) return [];
    if (canAdminView) {
      return live.filter((employee) =>
        !selectedEmployeeIds.length ||
        selectedEmployeeIds.includes(employee.employee_id)
      );
    }
    return dailyEmployees.flatMap((employee) => {
      const latestSession = [...employee.sessions]
        .sort((left, right) => right.started_at.localeCompare(left.started_at))[0];
      if (!latestSession) return [];
      const latestPoint = [...latestSession.points]
        .sort((left, right) =>
          right.captured_at.localeCompare(left.captured_at) ||
          compareTrackingIds(right.id, left.id)
        )[0];
      if (!latestPoint) return [];
      return [{
        session_id: latestSession.session_id,
        employee_id: employee.employee_id,
        employee_name: employee.employee_name,
        employee_code: employee.employee_code,
        latitude: Number(latestPoint.latitude),
        longitude: Number(latestPoint.longitude),
        accuracy_meters: latestPoint.accuracy_meters == null ? null : Number(latestPoint.accuracy_meters),
        captured_at: latestPoint.captured_at,
        heading_degrees: latestPoint.heading_degrees == null ? null : Number(latestPoint.heading_degrees),
        speed_mps: latestPoint.speed_mps == null ? null : Number(latestPoint.speed_mps),
        status: latestSession.status,
        stops: latestSession.stops.map((stop) => ({
          latitude: Number(stop.latitude),
          longitude: Number(stop.longitude),
          started_at: stop.started_at,
          ended_at: stop.ended_at,
          duration_seconds: stop.duration_seconds,
        })),
      }];
    });
  }, [isSelectedDateToday, canAdminView, live, selectedEmployeeIds, dailyEmployees]);
  const selectedBikeEmployee = useMemo(
    () => visibleLiveEmployees.find((employee) =>
      employee.employee_id === selectedBikeEmployeeId
    ) || null,
    [visibleLiveEmployees, selectedBikeEmployeeId]
  );
  const activeEmployeeIds = useMemo(
    () => new Set(live.map((employee) => employee.employee_id)),
    [live]
  );
  const filteredTrackingEmployees = useMemo(() => {
    const search = employeeSearch.trim().toLocaleLowerCase();
    return trackingEmployees.filter((employee) => {
      const isActive = activeEmployeeIds.has(employee.employee_id);
      const matchesStatus = employeeStatusFilter === "all" ||
        (employeeStatusFilter === "active" ? isActive : !isActive);
      return matchesStatus && String(employee.employee_name || "").toLocaleLowerCase().includes(search);
    });
  }, [trackingEmployees, activeEmployeeIds, employeeSearch, employeeStatusFilter]);

  const reportRows: DailyTrackingSummary[] = dailyEmployees.map((employee) => employee.summary);
  const dashboardSummary = useMemo(() => {
    const rows = dailyEmployees.map((employee) => employee.summary);
    return {
      sessions: rows.reduce((total, row) => total + row.session_count, 0),
      active: rows.reduce((total, row) => total + row.active_session_count, 0),
      distance: rows.reduce((total, row) => total + (Number(row.distance_km) || 0), 0),
      stops: rows.reduce((total, row) => total + (Number(row.stop_count) || 0), 0),
      stopSeconds: rows.reduce((total, row) => total + (Number(row.stop_duration_seconds) || 0), 0),
      leads: rows.reduce((total, row) => total + (Number(row.lead_count) || 0), 0),
    };
  }, [dailyEmployees]);

  return (
    <div className="field-tracking-page">
      <div className="field-tracking-heading">
        <div>
          <h1>Field Tracking</h1>
          <p>Employee GPS tracking, routes, stops, market visits, and lead locations.</p>
        </div>
        {session?.status === "active" ? (
          canStop && <button className="ft-button danger" disabled={busy} onClick={handleStop}>Stop Tracking</button>
        ) : (
          canStart && <button className="ft-button primary" disabled={busy} onClick={handleStart}>Start Tracking</button>
        )}
      </div>

      {error && <div className="ft-alert error">{error}</div>}
      {true && (
  <button
    className="ft-button diagnostics-btn primary"
    type="button"
    disabled={diagnosticsLoading}
    onClick={loadGpsDiagnostics}
  >
    {diagnosticsLoading ? "Loading GPS Logs..." : "View GPS Diagnostics"}
  </button>
)}
{diagnosticsOpen && (
  <section className="ft-map-card" style={{ marginTop: 12 }}>
    <div className="ft-section-title">
      <h2>GPS Diagnostics ({gpsDiagnostics.length})</h2>
      <button
        className="ft-button"
        type="button"
        onClick={() => setDiagnosticsOpen(false)}
      >
        Close
      </button>
    </div>

    {gpsDiagnostics.length === 0 ? (
      <p>No GPS logs found. Start tracking and check again.</p>
    ) : (
      <div style={{ overflowX: "auto" }}>
        <table>
          <thead>
            <tr>
              <th>Time</th>
              <th>Provider</th>
              <th>Accuracy</th>
              <th>Status</th>
              <th>Reason</th>
              <th>Coordinates</th>
            </tr>
          </thead>
          <tbody>
            {[...gpsDiagnostics].reverse().map((log, index) => (
              <tr key={`${log.captured_at}-${index}`}>
                <td>{log.captured_at ? new Date(log.captured_at).toLocaleTimeString() : "-"}</td>
                <td>{log.provider || "-"}</td>
                <td>{log.accuracy == null ? "-" : `${Math.round(log.accuracy)} m`}</td>
                <td>{log.accepted ? "Accepted" : "Rejected"}</td>
                <td>{log.reason}</td>
                <td>{Number(log.latitude).toFixed(6)}, {Number(log.longitude).toFixed(6)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </section>
)}
      {notice && <div className="ft-alert success">{notice}</div>}
      {canAdminView && trackingAlerts.length > 0 && (
        <div className="ft-alert-panel" aria-label="Tracking interruption alerts">
          {trackingAlerts.slice(0, 5).map((alert) => (
            <div className="ft-alert warning" key={alert.id}>
              <strong>{alert.employee_name} ({alert.employee_code})</strong>
              {" - "}
              {alert.event_type}
              {" - "}
              {new Date(alert.server_detected_at).toLocaleString()}
              {" - "}
              {alert.classification}
            </div>
          ))}
        </div>
      )}

      <section className="ft-status-grid">
        <article><span>Tracking status</span><strong>{session?.status || "inactive"}</strong></article>
        <article><span>Active sessions</span><strong>{dashboardSummary.active}</strong></article>
        <article><span>Distance</span><strong>{dashboardSummary.distance.toFixed(2)} km</strong></article>
        <article><span>Confirmed stops</span><strong>{dashboardSummary.stops}</strong></article>
        <article><span>Stop duration</span><strong>{formatDuration(dashboardSummary.stopSeconds)}</strong></article>
        <article><span>Field leads</span><strong>{dashboardSummary.leads}</strong></article>
      </section>

      {hasAnyPermission(["live_tracking.start", "live_tracking.stop"]) && (
        <button className="ft-button primary" onClick={openLeadForm}>Create Lead at Current Location</button>
      )}

      <section className="ft-map-card">
        <div className="ft-section-title">
          <h2>{canAdminView ? "Daily employee tracking map" : "My daily tracking map"}</h2>
          <label className="ft-date-filter">Date
            <input type="date" value={selectedDate} max={getAsiaKolkataDate()}
              onChange={(event) => {
                setSelectedLead(null);
                setSelectedDate(event.target.value);
              }} />
          </label>
        </div>
        {canAdminView && (
          <section className="ft-admin-filter" aria-label="Employee filters">
            <div className="ft-employee-heading">
              <div>
                <h3>Employees <span className="ft-employee-count">{trackingEmployees.length}</span></h3>
                <p>Select employees to focus their tracking data.</p>
              </div>
              <span className="ft-employee-selected-count">{selectedEmployeeIds.length} selected</span>
            </div>
            <label className="ft-employee-search">
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                value={employeeSearch}
                onChange={(event) => setEmployeeSearch(event.target.value)}
                placeholder="Search employee by name…"
                aria-label="Search employee by name"
              />
            </label>
            <div className="ft-employee-filters" role="group" aria-label="Filter employees by tracking status">
              {([
                ["all", "All Employees"],
                ["active", "Tracking Active"],
                ["inactive", "Tracking Inactive"],
              ] as const).map(([filter, label]) => (
                <button
                  key={filter}
                  type="button"
                  className={employeeStatusFilter === filter ? "is-active" : ""}
                  aria-pressed={employeeStatusFilter === filter}
                  onClick={() => setEmployeeStatusFilter(filter)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="ft-employee-list" role="group" aria-label="Field Tracking employees">
              {filteredTrackingEmployees.length ? filteredTrackingEmployees.map((employee) => {
                const isSelected = selectedEmployeeIds.includes(employee.employee_id);
                const isActive = activeEmployeeIds.has(employee.employee_id);
                const initials = String(employee.employee_name || "Employee")
                  .trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((part) => part[0])
                  .join("")
                  .toUpperCase();
                return (
                  <button
                    key={employee.employee_id}
                    type="button"
                    className={`ft-employee-option${isSelected ? " is-selected" : ""}`}
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedLead(null);
                      setSelectedEmployeeIds((current) => (
                        isSelected
                          ? current.filter((id) => id !== employee.employee_id)
                          : [...current, employee.employee_id]
                      ));
                    }}
                  >
                    <span className="ft-employee-avatar" aria-hidden="true">{initials}</span>
                    <span className="ft-employee-name">
                      {employee.employee_name}
                      {employee.employee_code ? ` (${employee.employee_code})` : ""}
                    </span>
                    <span className={`ft-employee-status${isActive ? " is-active" : ""}`}>
                      <span aria-hidden="true" />
                      {isActive ? "Active" : "Inactive"}
                    </span>
                    <span className="ft-employee-check" aria-hidden="true">
                      {isSelected && <Check size={15} strokeWidth={3} />}
                    </span>
                  </button>
                );
              }) : (
                <div className="ft-employee-empty" role="status">
                  {employeeListState === "loading"
                    ? "Loading employees…"
                    : employeeListState === "error"
                      ? "Unable to load employees. See the error message above and try again."
                      : trackingEmployees.length
                        ? "No employees match your search or tracking filter."
                        : "No active employees with Field Tracking access."}
                </div>
              )}
            </div>
          </section>
        )}
        {dailyEmployees.length > 0 && (
          <div className="ft-map-legend" aria-label="Employee route colors">
            {dailyEmployees.map((employee) => (
              <span key={employee.employee_id}>
                <i style={{ backgroundColor: getEmployeeColor(employee.employee_id) }} aria-hidden="true" />
                {employee.employee_name}
              </span>
            ))}
          </div>
        )}
        {routeSegments.length > 0 && (
          <div className="ft-route-status" aria-live="polite">
            {routeSegments.map((segment) => {
              const route = matchedRoutes.find((candidate) =>
                candidate.employee_id === segment.employee_id &&
                candidate.session_id === segment.session_id
              );
const hasMatchedGeometry = Boolean(
  route &&
  ["matched", "partial_match"].includes(route.match_status) &&
  route.segments.some((line) => line.length > 1)
);

const hasRecoveredGeometry = Boolean(
  route?.recoveredSegments?.some((line) => line.length > 1)
);

const hasRoadGeometry = hasMatchedGeometry || hasRecoveredGeometry;
              if (hasRoadGeometry && route?.match_status === "matched") return null;

              const pending = matchedRoutesResult?.requestSignature !== matchedRouteRequestSignature;
              const message = pending
                ? "Matching road route..."
                : hasRoadGeometry
                  ? "Part of the road route is unavailable; unmatched GPS points are not connected."
                  : "Road route unavailable";
              return (
                <div key={`${segment.employee_id}-${segment.session_id}`}>
                  <strong>{segment.employee_name}</strong> · Session {segment.session_id}: {message}
                </div>
              );
            })}
          </div>
        )}
        {selectedBikeEmployee && (
          <div className="ft-follow-control">
            <button
              type="button"
              className={`ft-button secondary${followSelectedBike ? " is-active" : ""}`}
              aria-pressed={followSelectedBike}
              onClick={() => setFollowSelectedBike((enabled) => !enabled)}
            >
              {followSelectedBike ? "Stop Following" : "Follow Employee"}
            </button>
            <span>
              Selected: {selectedBikeEmployee.employee_name}
              {selectedBikeEmployee.employee_code ? ` (${selectedBikeEmployee.employee_code})` : ""}
            </span>
          </div>
        )}
{googleMapsLoadError ? (
  <div className="ft-map" role="alert">
    Google Maps load hot nahi. API key ani Google Maps JavaScript API settings check kar.
  </div>
) : !googleMapsLoaded ? (
  <div className="ft-map" role="status">
    Google Maps loading...
  </div>
) : (
<GoogleMap
  mapContainerClassName="ft-map"
  options={{
    streetViewControl: false,
    fullscreenControl: true,
    mapTypeControl: true,
    clickableIcons: false,
    mapTypeId: google.maps.MapTypeId.ROADMAP,
  }}
  onLoad={(map) => {
    map.setCenter({ lat: 18.5204, lng: 73.8567 });
    map.setZoom(12);
  }}
>
  {/* <PuneAreaLayers mapData={puneAreaData} /> */}

  <AutoFocusEmployees
    employees={visibleLiveEmployees}
    isAdmin={canAdminView}
    selectedEmployeeIds={selectedEmployeeIds}
    selectedEmployeeId={selectedBikeEmployeeId}
  />

  <FollowSelectedBike
    employee={selectedBikeEmployee}
    enabled={followSelectedBike}
  />

    {visibleLiveEmployees.map((employee) => (
      employee.latitude != null &&
      employee.longitude != null &&
      Number.isFinite(Number(employee.latitude)) &&
      Number.isFinite(Number(employee.longitude)) && (
        <SmoothBikeMarker
          key={`${employee.employee_id}-${employee.session_id}`}
          employee={employee}
          selected={selectedBikeEmployeeId === employee.employee_id}
          onSelect={(selectedEmployee) => {
            setSelectedBikeEmployeeId(selectedEmployee.employee_id);
          }}
        />
      )
    ))}

    {routeSegments.map((segment) => {
      const sessionKey = `${segment.employee_id}-${segment.session_id}`;

      const matched = matchedRoutes.find(
        (route) =>
          route.employee_id === segment.employee_id &&
          route.session_id === segment.session_id
      );


      // Join all matched route segments into one continuous map path.
      // The gap between consecutive segments is shown as a direct line.
      const matchedPositions =
        matched &&
        Number(matched.matched_point_count) >= 2 &&
        ["matched", "partial_match"].includes(matched.match_status)
          ? [
              matched.segments
                .filter(
                  (positions) =>
                    Array.isArray(positions) &&
                    positions.length >= 2 &&
                    positions.every(
                      (position) =>
                        Array.isArray(position) &&
                        Number.isFinite(position[0]) &&
                        Number.isFinite(position[1])
                    )
                )
                .flat(),
            ]
          : [];

      return matchedPositions
        .filter((positions) => positions.length >= 2)
        .map((positions, index) => (
          <PolylineF
            key={`${sessionKey}-continuous-${index}`}
            path={positions.map((position) => ({
              lat: Number(position[0]),
              lng: Number(position[1]),
            }))}
            options={{
              strokeColor: getEmployeeColor(segment.employee_id),
              strokeOpacity: 0.9,
              strokeWeight: 5,
              geodesic: true,
            }}
          />
        ));
      })}

    {dailyStops.map((stop) => {
      if (
        !Number.isFinite(Number(stop.latitude)) ||
        !Number.isFinite(Number(stop.longitude))
      ) return null;

      const stopKey = `${stop.employee_id}-${stop.id}`;

      return (
        <React.Fragment key={stopKey}>
          <MarkerF
            position={{
              lat: Number(stop.latitude),
              lng: Number(stop.longitude),
            }}
            label={{
              text: `S${stop.stop_number}`,
              color: "#ffffff",
              fontWeight: "bold",
            }}
            icon={{
              path: google.maps.SymbolPath.CIRCLE,
              scale: 15,
              fillColor: getEmployeeColor(stop.employee_id),
              fillOpacity: 1,
              strokeColor: "#ffffff",
              strokeWeight: 2,
            }}
            onClick={() => {
              setSelectedStopKey(stopKey);
              setSelectedLead(null);
            }}
          />

          {selectedStopKey === stopKey && (
            <InfoWindowF
              position={{
                lat: Number(stop.latitude),
                lng: Number(stop.longitude),
              }}
              onCloseClick={() => setSelectedStopKey(null)}
            >
              <div>
                <strong>Employee: {stop.employee_name}</strong>
                <br />
                Stop: {stop.stop_number}
                <br />
                Duration: {formatDuration(Number(stop.duration_seconds) || 0)}
                <br />
                Start: {new Date(stop.started_at).toLocaleString()}
                <br />
                End: {stop.ended_at
                  ? new Date(stop.ended_at).toLocaleString()
                  : "Ongoing"}
                <br />
                <a
                  href={getGoogleMapsLink(
                    Number(stop.latitude),
                    Number(stop.longitude)
                  ) || "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open in Google Maps
                </a>
              </div>
            </InfoWindowF>
          )}
        </React.Fragment>
      );
    })}

    {dailyLeads.map((lead) => {
      if (
        !Number.isFinite(Number(lead.latitude)) ||
        !Number.isFinite(Number(lead.longitude))
      ) return null;

      const markerLabel = String(
        lead.short_name || getLeadTitle(lead)
      ).slice(0, 30);

      const isSelected = selectedLead?.id === lead.id;

      return (
        <React.Fragment key={`${lead.employee_id}-${lead.id}`}>
          <MarkerF
            position={{
              lat: Number(lead.latitude),
              lng: Number(lead.longitude),
            }}
            title={getLeadTitle(lead)}
            label={{
              text: markerLabel,
              color: "#ffffff",
              fontWeight: "bold",
              fontSize: "11px",
            }}
            icon={{
              path: google.maps.SymbolPath.CIRCLE,
               scale: isSelected ? 27 : 22,
              fillColor: getEmployeeColor(lead.employee_id),
              fillOpacity: 1,
              strokeColor: "#ffffff",
              strokeWeight: 2,
            }}
            onClick={() => {
              setSelectedLead(lead);
              setSelectedStopKey(null);
            }}
          />

          {isSelected && (
            <InfoWindowF
              position={{
                lat: Number(lead.latitude),
                lng: Number(lead.longitude),
              }}
              onCloseClick={() => setSelectedLead(null)}
            >
              <div>
                <strong>{getLeadTitle(lead)}</strong>
                <br />
                Short name: {lead.short_name}
                <br />
                Employee: {lead.employee_name || "Employee"}
                <br />
                Contact: {lead.phone || "-"}
                <br />
                Created: {new Date(lead.submitted_at).toLocaleString()}
                <br />
                Status: {lead.status}
                <br />
                Conversion: {lead.status === "converted"
                  ? "Converted"
                  : "Not converted"}
                <br />
                <a
                  href={getGoogleMapsLink(
                    Number(lead.latitude),
                    Number(lead.longitude)
                  ) || "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open in Google Maps
                </a>
              </div>
            </InfoWindowF>
          )}
        </React.Fragment>
      );
    })}

    <FocusLead lead={selectedLead} />
  </GoogleMap>
)}
      </section>

      {selectedLead && (
        <section className="ft-lead-panel">
          <div className="ft-section-title">
            <h2>{getLeadTitle(selectedLead)}</h2>
            <button type="button" className="ft-button secondary" onClick={() => setSelectedLead(null)}>Close</button>
          </div>
          <div className="ft-lead-details">
            {leadPhotoUrl && <img src={leadPhotoUrl} alt="Shop or site" />}
            <dl>
              <div><dt>Short name</dt><dd>{selectedLead.short_name || "-"}</dd></div>
              <div><dt>Employee</dt><dd>{selectedLead.employee_name || "-"}</dd></div>
              <div><dt>Contact</dt><dd>{selectedLead.phone || "-"}</dd></div>
              <div><dt>Created</dt><dd>{new Date(selectedLead.submitted_at).toLocaleString()}</dd></div>
              <div>
  <dt>Location</dt>
  <dd>
    <a
      href={getGoogleMapsLink(
        Number(selectedLead.latitude),
        Number(selectedLead.longitude)
      ) || "#"}
      target="_blank"
      rel="noopener noreferrer"
    >
      Open in Google Maps
    </a>
  </dd>
</div>
              <div><dt>Lead status</dt><dd>{selectedLead.status}</dd></div>
              <div><dt>Conversion status</dt><dd>{selectedLead.status === "converted" ? "Converted" : "Not converted"}</dd></div>
              <div><dt>Lead type</dt><dd>{selectedLead.lead_type ? String(selectedLead.lead_type).toUpperCase() : "RETAIL"}</dd></div>
              {selectedLead.lead_type === "retail" && (
                <div><dt>Retail type</dt><dd>{selectedLead.retail_type ? String(selectedLead.retail_type).toUpperCase() : "-"}</dd></div>
              )}
              {selectedLead.lead_type === "project" ? (
                <>
                  <div><dt>Group name</dt><dd>{selectedLead.group_name || "-"}</dd></div>
                  <div><dt>Site name</dt><dd>{selectedLead.site_name || "-"}</dd></div>
                  <div><dt>Contact person</dt><dd>{selectedLead.contact_person || "-"}</dd></div>
                  <div><dt>Designation</dt><dd>{selectedLead.contact_person_designation || "-"}</dd></div>
                </>
              ) : selectedLead.retail_type === "dealer" ? (
                <>
                  <div><dt>Dealer name</dt><dd>{selectedLead.dealer_name || "-"}</dd></div>
                  <div><dt>Contact person</dt><dd>{selectedLead.contact_person || "-"}</dd></div>
                  <div><dt>Designation</dt><dd>{selectedLead.contact_person_designation || "-"}</dd></div>
                  <div><dt>Current use brand</dt><dd>{selectedLead.current_brand || "-"}</dd></div>
                  <div><dt>Brand rate</dt><dd>{selectedLead.current_brand_rate == null ? "-" : String(selectedLead.current_brand_rate)}</dd></div>
                  <div><dt>Dealer capacity</dt><dd>{selectedLead.dealer_capacity || "-"}</dd></div>
                </>
              ) : selectedLead.retail_type === "shop" ? (
                <>
                  <div><dt>Shop name</dt><dd>{selectedLead.shop_name || "-"}</dd></div>
                  <div><dt>Contact person</dt><dd>{selectedLead.contact_person || "-"}</dd></div>
                  <div><dt>Designation</dt><dd>{selectedLead.contact_person_designation || "-"}</dd></div>
                  <div><dt>Current use brand</dt><dd>{selectedLead.current_brand || "-"}</dd></div>
                  <div><dt>Brand rate</dt><dd>{selectedLead.current_brand_rate == null ? "-" : String(selectedLead.current_brand_rate)}</dd></div>
                </>
              ) : (
                <>
                  <div><dt>Shop name</dt><dd>{selectedLead.shop_name || "-"}</dd></div>
                  <div><dt>Currently used brand</dt><dd>{selectedLead.current_brand || "-"}</dd></div>
                  <div><dt>Brand rate</dt><dd>{selectedLead.current_brand_rate == null ? "-" : String(selectedLead.current_brand_rate)}</dd></div>
                </>
              )}
            </dl>
          </div>
        </section>
      )}

      <section className="ft-panel">
        <div className="ft-section-title">
          <h2>Tracking reports</h2>
          {hasPermission("live_tracking.reports.export") && (
            <button
              className="ft-button secondary"
              type="button"
              disabled={!dailyMap}
              onClick={() => downloadDailyTrackingReport(selectedDate, dailyEmployees, dailyStops)}
            >
              Export CSV
            </button>
          )}
        </div>
        <div className="ft-table-wrap">
          <table className="ft-table">
            <thead><tr>{canAdminView && <th>Employee</th>}<th>Tracking date</th><th>Start</th><th>End</th><th>Duration</th><th>Stops</th><th>Stop duration</th><th>Leads</th></tr></thead>
            <tbody>
              {reportRows.map((row) => (
                <tr
                  key={row.employee_id}
                  onClick={() => {
                    if (canAdminView) {
                      setSelectedLead(null);
                      setSelectedEmployeeIds([row.employee_id]);
                    }
                  }}
                >
                  {canAdminView && (
                    <td>
                      {row.employee_name || "-"}
                      {row.employee_code ? ` (${row.employee_code})` : ""}
                    </td>
                  )}
                  <td>{new Date(`${row.tracking_date}T00:00:00`).toLocaleDateString()}</td>
                  <td>{row.started_at ? new Date(row.started_at).toLocaleTimeString() : "-"}</td>
                  <td>{row.ended_at ? new Date(row.ended_at).toLocaleTimeString() : "-"}</td>
                  <td>{formatDuration(row.tracking_duration_seconds)}</td>
                  <td>{row.stop_count}</td>
                  <td>{formatDuration(row.stop_duration_seconds)}</td>
                  <td>{row.lead_count}</td>
                </tr>
              ))}
              {!reportRows.length && <tr><td colSpan={canAdminView ? 8 : 7} className="ft-empty">No tracking data found for this date.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="ft-mobile-cards">
          {reportRows.map((row) => {
            const expanded = expandedReportEmployeeId === row.employee_id;
            return (
              <button
                className={`ft-mobile-card${expanded ? " is-expanded" : ""}`}
                type="button"
                key={row.employee_id}
                aria-expanded={expanded}
                onClick={() => setExpandedReportEmployeeId(expanded ? null : row.employee_id)}
              >
                <span className="ft-mobile-card-primary">
                  {row.employee_name || "-"}{row.employee_code ? ` (${row.employee_code})` : ""}
                </span>
                <span className="ft-mobile-card-summary">
                  <span><strong>Tracking date</strong>{new Date(`${row.tracking_date}T00:00:00`).toLocaleDateString()}</span>
                  <span><strong>Number of stops</strong>{row.stop_count}</span>
                </span>
                {expanded && (
                  <span className="ft-mobile-card-details">
                    <span><strong>Start time</strong>{row.started_at ? new Date(row.started_at).toLocaleTimeString() : "-"}</span>
                    <span><strong>End time</strong>{row.ended_at ? new Date(row.ended_at).toLocaleTimeString() : "-"}</span>
                    <span><strong>Total duration</strong>{formatDuration(row.tracking_duration_seconds)}</span>
                    <span><strong>Stop duration</strong>{formatDuration(row.stop_duration_seconds)}</span>
                    <span><strong>Leads</strong>{row.lead_count}</span>
                  </span>
                )}
              </button>
            );
          })}
          {!reportRows.length && <p className="ft-mobile-empty">No tracking data found for this date.</p>}
        </div>
      </section>

      {dailyStops.length > 0 && (
        <section className="ft-panel">
          <div className="ft-section-title"><h2>Stops for selected date</h2></div>
          <div className="ft-table-wrap">
            <table className="ft-table">
              <thead><tr>{canAdminView && <th>Employee</th>}<th>Stop #</th><th>Stop date</th><th>Start</th><th>End</th><th>Duration</th><th>Location</th></tr></thead>
              <tbody>
                {dailyStops.map((stop) => {
                  const locationUrl = stop.latitude == null || stop.longitude == null
                    ? null
                    : getGoogleMapsLink(Number(stop.latitude), Number(stop.longitude));
                  return (
                    <tr key={`${stop.employee_id}-${stop.id}`}>
                      {canAdminView && <td>{stop.employee_name || "-"}</td>}
                      <td>{stop.stop_number}</td>
                      <td>{new Date(`${new Date(stop.started_at).toISOString().slice(0, 10)}T00:00:00`).toLocaleDateString()}</td>
                      <td>{new Date(stop.started_at).toLocaleTimeString()}</td>
                      <td>{stop.ended_at ? new Date(stop.ended_at).toLocaleTimeString() : "-"}</td>
                      <td>{formatDuration(Number(stop.duration_seconds) || 0)}</td>
                      <td>
                        {locationUrl
                          ? <a href={locationUrl} target="_blank" rel="noopener noreferrer">Open in Google Maps</a>
                          : "-"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="ft-mobile-cards">
            {dailyStops.map((stop) => {
              const id = `${stop.employee_id}-${stop.id}`;
              const expanded = expandedStopId === id;
              const locationUrl = stop.latitude == null || stop.longitude == null
                ? null
                : getGoogleMapsLink(Number(stop.latitude), Number(stop.longitude));
              return (
                <div className={`ft-mobile-card${expanded ? " is-expanded" : ""}`} key={id}>
                  <button
                    className="ft-mobile-card-toggle"
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => setExpandedStopId(expanded ? null : id)}
                  >
                    <span className="ft-mobile-card-primary">{stop.employee_name || "-"}</span>
                    <span className="ft-mobile-card-summary">
                      <span><strong>Stop number</strong>{stop.stop_number}</span>
                      <span><strong>Stop date</strong>{new Date(`${new Date(stop.started_at).toISOString().slice(0, 10)}T00:00:00`).toLocaleDateString()}</span>
                    </span>
                  </button>
                  {expanded && (
                    <span className="ft-mobile-card-details">
                      <span><strong>Start time</strong>{new Date(stop.started_at).toLocaleTimeString()}</span>
                      <span><strong>End time</strong>{stop.ended_at ? new Date(stop.ended_at).toLocaleTimeString() : "-"}</span>
                      <span><strong>Stop duration</strong>{formatDuration(Number(stop.duration_seconds) || 0)}</span>
                      <span>
                        <strong>Location</strong>
                        {locationUrl
                          ? <a href={locationUrl} target="_blank" rel="noopener noreferrer">Open in Google Maps</a>
                          : "-"}
                      </span>
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {leadFormOpen && (
        <div className="ft-modal-backdrop" role="presentation" onMouseDown={(event) => event.currentTarget === event.target && photoUploadState !== "uploading" && closeLeadForm()}>
          <form
            className="ft-modal"
            onSubmit={submitLead}
            onInvalid={() => {
              if (leadFormStep === "details" && (!shopPhoto || !photoUploadId || photoUploadState !== "uploaded")) {
                setPhotoValidationError(true);
              }
            }}
          >
            {leadFormStep === "type" && (
              <>
                <label className="ft-lead-type">Lead Type
                  <select
                    value={leadType}
                    aria-label="Lead Type"
                    onChange={(event) => handleMainLeadTypeChange(event.target.value as typeof leadType)}
                  >
                    <option value="retail">Retail</option>
                    <option value="project">Project</option>
                  </select>
                </label>
                {leadType === "retail" && (
                  <label className="ft-lead-type">Retail Type
                    <select
                      required
                      value={retailType}
                      aria-label="Retail Type"
                      onChange={(event) => handleRetailTypeChange(event.target.value as RetailType)}
                    >
                      <option value="">Select Retail Type</option>
                      <option value="dealer">Dealer</option>
                      <option value="shop">Shop</option>
                    </select>
                  </label>
                )}
              </>
            )}
            {leadFormStep === "details" && (
              <>
            {leadType === "retail" && retailType === "dealer" && (
              <>
                <label>Dealer Name <span className="ft-required">(required)</span><input required maxLength={180} value={dealerName} onChange={(event) => setDealerName(event.target.value)} /></label>
                <label>Short Name<input maxLength={30} value={shortName} onChange={(event) => setShortName(event.target.value)} /></label>
                <label>Contact Person<input maxLength={180} value={contactPerson} onChange={(event) => setContactPerson(event.target.value)} /></label>
                <label>Contact Person Designation <span className="ft-required">(optional)</span><input maxLength={180} value={projectDesignation} onChange={(event) => setProjectDesignation(event.target.value)} /></label>
                <label>Current Use Brand<input maxLength={180} value={currentBrand} onChange={(event) => setCurrentBrand(event.target.value)} /></label>
                <label>Brand Rate<input type="number" min="0" step="0.01" value={currentBrandRate} onChange={(event) => setCurrentBrandRate(event.target.value)} /></label>
                <label>Phone Number<input maxLength={20} value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
                <label>Dealer Capacity<input maxLength={120} value={dealerCapacity} onChange={(event) => setDealerCapacity(event.target.value)} /></label>
                <label>Address<textarea value={leadAddress} onChange={(event) => setLeadAddress(event.target.value)} /></label>
              </>
            )}
            {leadType === "retail" && retailType === "shop" && (
              <>
                <label>Shop Name <span className="ft-required">(required)</span><input required maxLength={180} value={shopName} onChange={(event) => setShopName(event.target.value)} /></label>
                <label>Short Name<input maxLength={30} value={shortName} onChange={(event) => setShortName(event.target.value)} /></label>
                <label>Contact Person<input maxLength={180} value={contactPerson} onChange={(event) => setContactPerson(event.target.value)} /></label>
                <label>Contact Person Designation <span className="ft-required">(optional)</span><input maxLength={180} value={projectDesignation} onChange={(event) => setProjectDesignation(event.target.value)} /></label>
                <label>Current Use Brand<input maxLength={180} value={currentBrand} onChange={(event) => setCurrentBrand(event.target.value)} /></label>
                <label>Brand Rate<input type="number" min="0" step="0.01" value={currentBrandRate} onChange={(event) => setCurrentBrandRate(event.target.value)} /></label>
                <label>Phone Number<input maxLength={20} value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
                <label>Address<textarea value={leadAddress} onChange={(event) => setLeadAddress(event.target.value)} /></label>
              </>
            )}
            {leadType === "project" && (
              <>
                <label>Short Name<input maxLength={30} value={shortName} onChange={(event) => setShortName(event.target.value)} /></label>
                <label>Group Name<input maxLength={180} value={groupName} onChange={(event) => setGroupName(event.target.value)} /></label>
                <label>Site Name <span className="ft-required">(required)</span><input required maxLength={180} value={siteName} onChange={(event) => setSiteName(event.target.value)} /></label>
                <label>Contact Person <span className="ft-required">(required)</span><input required maxLength={180} value={contactPerson} onChange={(event) => setContactPerson(event.target.value)} /></label>
                <label>Contact Person Designation <span className="ft-required">(optional)</span><input maxLength={180} value={projectDesignation} onChange={(event) => setProjectDesignation(event.target.value)} /></label>
                <label>Phone Number<input maxLength={20} value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
                <label>Address<textarea value={leadAddress} onChange={(event) => setLeadAddress(event.target.value)} /></label>
              </>
            )}
            <div className="ft-photo-field">
              <button
                type="button"
                className="ft-button secondary"
                disabled={photoUploadState === "uploading" || cameraRequesting || Boolean(cameraStream)}
                onClick={captureShopPhoto}
              >
                Capture Shop/Site Photo
              </button>
              {cameraRequesting && <span>Requesting camera permission…</span>}
{cameraStream && (
  <div className="ft-camera-capture">
    <video
      ref={cameraVideoRef}
      autoPlay
      playsInline
      muted
      aria-label="Live camera preview"
    />

    <div className="ft-modal-actions">
      <button
        type="button"
        className="ft-button secondary"
        onClick={switchCamera}
      >
        Switch to {cameraFacingMode === "environment" ? "Front" : "Back"} Camera
      </button>

      <button
        type="button"
        className="ft-button secondary"
        onClick={closeCameraPreview}
      >
        Close Camera
      </button>

      <button
        type="button"
        className="ft-button primary"
        onClick={captureWebCameraFrame}
      >
        Take Photo
      </button>
    </div>
  </div>
)}
              {shopPhotoPreview && <img className="ft-photo-preview" src={shopPhotoPreview} alt="Captured shop or site" />}
              {photoUploadState === "uploading" && (
                <div>
                  <span>Uploading photo… {uploadProgress}%</span>
                  <progress max="100" value={uploadProgress}>{uploadProgress}%</progress>
                </div>
              )}
              {photoUploadState === "uploaded" && <span className="ft-photo-success">Photo captured and uploaded. Ready to submit.</span>}
              {photoUploadState === "failed" && (
                <button type="button" className="ft-button secondary" onClick={retryShopPhotoUpload}>Retry Photo Upload</button>
              )}
              {photoValidationError && (
                <span className="ft-required" role="alert">A Shop/Site Photo is required before submitting this lead.</span>
              )}
              {cameraPermissionDenied && (
                <div className="ft-camera-permission">
                  <span>
                    {Capacitor.isNativePlatform()
                      ? "Camera permission is required. Enable Camera under Settings > Apps > Rockstar CRM > Permissions, then try again."
                      : "Camera permission is required. Allow camera access in this site's browser settings, then try again."}
                  </span>
{Capacitor.isNativePlatform() && (
  <button type="button" className="ft-button secondary" onClick={openCameraSettings}>
    Open App Settings
  </button>
)}
                </div>
              )}
            </div>
            <div className="ft-modal-actions">
              <button type="button" className="ft-button secondary" disabled={photoUploadState === "uploading"} onClick={closeLeadForm}>Cancel</button>
              {leadFormStep === "details" && (
                <button type="submit" className="ft-button primary" disabled={busy}>Submit Lead</button>
              )}
            </div>
              </>
            )}
          </form>
        </div>
      )}
    </div>
  );
}