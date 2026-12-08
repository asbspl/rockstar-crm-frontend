import apiClient from "../../../api/client";

export interface TrackingSession {
  id: number;
  employee_id: number;
  started_at: string;
  expires_at: string;
  ended_at: string | null;
  status: "active" | "stopped" | "expired";
  stop_reason: string | null;
}

export interface FieldLead {
  id: number;
  employee_id: number;
  tracking_session_id?: number | null;
  employee_name?: string;
  lead_name: string;
  short_name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  area_name?: string | null;
  latitude: number;
  longitude: number;
  gps_accuracy_meters: number;
  submitted_at: string;
  shop_photo_path: string | null;
  status: "follow_up" | "converted" | "not_converted" | "lost";
  lead_type?: "retail" | "project";
  retail_type?: "dealer" | "shop" | null;
  shop_name?: string | null;
  dealer_name?: string | null;
  dealer_capacity?: string | null;
  group_name?: string | null;
  current_brand?: string | null;
  current_brand_rate?: number | null;
  site_name?: string | null;
  contact_person?: string | null;
  contact_person_designation?: string | null;
}

export interface TrackingPoint {
  id: number;
  session_id: number;
  employee_id: number;
  latitude: number;
  longitude: number;
  accuracy_meters: number | null;
  speed_mps?: number | null;
  heading_degrees?: number | null;
  captured_at: string;
  device_point_id?: string | null;
}

export interface DailyTrackingStop {
  id: number;
  session_id: number;
  employee_id: number;
  latitude: number;
  longitude: number;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number;
  day_duration_seconds: number;
  started_on_date: boolean;
  area_name?: string | null;
}

export interface DailyTrackingSummary {
  employee_id: number;
  employee_name: string;
  employee_code: string;
  tracking_date: string;
  session_count: number;
  active_session_count: number;
  status: "active" | "stopped";
  started_at: string | null;
  ended_at: string | null;
  tracking_duration_seconds: number;
  distance_km: number;
  travel_seconds: number;
  stop_count: number;
  stop_duration_seconds: number;
  lead_count: number;
  interruption_count?: number;
  interruption_duration_seconds?: number;
  interruption_details?: Array<{
    status: string;
    reason: string | null;
    started_at: string;
    detected_at: string;
    resumed_at: string | null;
    duration_seconds: number;
  }>;
}

export interface DailyTrackingSession {
  session_id: number;
  started_at: string;
  ended_at: string | null;
  expires_at: string;
  status: "active" | "stopped" | "expired";
  stop_reason: string | null;
  day_started_at: string;
  day_ended_at: string;
  points: TrackingPoint[];
  stops: DailyTrackingStop[];
  leads: FieldLead[];
}

export interface DailyTrackingEmployee {
  employee_id: number;
  employee_name: string;
  employee_code: string;
  sessions: DailyTrackingSession[];
  summary: DailyTrackingSummary;
}

export interface DailyTrackingMap {
  date: string;
  employees: DailyTrackingEmployee[];
  sync_cursor?: string;
  sync_at?: string;
}

export interface MatchedRouteSession {
  session_id: number;
  match_status:
    | "matched"
    | "partial_match"
    | "insufficient_points"
    | "matching_failed"
    | "low_confidence"
    | "rate_limited";
  route_geometry: {
    type: "MultiLineString";
    coordinates: number[][][];
  } | null;
  match_confidence: number | null;
  matched_point_count: number;

  recovered_segments?: Array<{
    gap_key: string;
    start_point_id: number;
    end_point_id: number;
    geometry: {
      type: "LineString";
      coordinates: number[][];
    };
    distance_meters: number;
    duration_seconds: number;
    recovered_at: string | null;
  }>;

  recovery_pending?: boolean;
  recovery_next_attempt_at?: string | null;
}

export interface DailyMatchedRoutes {
  date: string;
  employees: Array<{
    employee_id: number;
    employee_name: string;
    employee_code: string;
    sessions: MatchedRouteSession[];
  }>;
}

export interface DailyTrackingDeltaSession extends Omit<DailyTrackingSession, "points" | "stops" | "leads"> {
  points: TrackingPoint[];
  stops: DailyTrackingStop[];
  leads: FieldLead[];
}

export interface DailyTrackingDelta {
  date: string;
  incremental: true;
  employees: Array<{
    employee_id: number;
    employee_name: string;
    employee_code: string;
    sessions: DailyTrackingDeltaSession[];
  }>;
  sync_cursor: string;
  sync_at: string;
}

export interface LiveEmployee {
  session_id: number;
  employee_id: number;
  employee_name: string;
  employee_code: string;
  latitude: number | null;
  longitude: number | null;
  accuracy_meters: number | null;
  captured_at: string | null;
  heading_degrees?: number | null;
  speed_mps?: number | null;
  status: string;
  stops: Array<{ latitude: number; longitude: number; started_at: string; ended_at: string | null; duration_seconds: number }>;
}

export interface AdminLiveDashboard {
  has_active_tracking: boolean;
  employees: LiveEmployee[];
}

export interface TrackingEmployee {
  employee_id: number;
  employee_name: string;
  employee_code: string;
}

export interface TrackingAlert {
  id: number;
  employee_id: number;
  employee_name: string;
  employee_code: string;
  session_id: number | null;
  event_id: number | null;
  interruption_id: number | null;
  event_type: string;
  status: "open" | "resolved";
  title: string;
  classification: "confirmed" | "inferred";
  server_detected_at: string;
  resolved_at: string | null;
}

interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
}

export async function getTrackingStatus() {
  const response = await apiClient.get<ApiResponse<{ employee: unknown; session: TrackingSession | null }>>(
    "/api/field-tracking/status"
  );
  return response.data.data;
}

export async function startTracking() {
  const response = await apiClient.post<ApiResponse<{ session: TrackingSession }>>(
    "/api/field-tracking/sessions/start"
  );
  return response.data.data.session;
}

export async function stopTracking(sessionId: number) {
  const response = await apiClient.post<ApiResponse<TrackingSession>>(
    `/api/field-tracking/sessions/${sessionId}/stop`
  );
  return response.data.data;
}

export async function uploadGpsPoint(payload: Record<string, unknown>) {
  const response = await apiClient.post<ApiResponse<unknown>>(
    "/api/field-tracking/points",
    payload
  );
  return response.data.data;
}

export async function getTrackingHistory(params?: { start_date?: string; end_date?: string }) {
  const response = await apiClient.get<ApiResponse<{ sessions: TrackingSession[] }>>(
    "/api/field-tracking/history",
    { params }
  );
  return response.data.data.sessions;
}

export async function getDailyTrackingMap(
  date: string,
  employeeIds?: number[],
  sync?: { pointId: string; updatedAfter: string }
) {
  const response = await apiClient.get<ApiResponse<DailyTrackingMap | DailyTrackingDelta>>(
    "/api/field-tracking/daily-map",
    {
      params: {
        date,
        ...(employeeIds?.length ? { employee_ids: employeeIds.join(",") } : {}),
        ...(sync ? {
          since_point_id: sync.pointId,
          updated_after: sync.updatedAfter,
        } : {}),
      },
    }
  );
  return response.data.data;
}
export async function getDailyMatchedRoutes(
  date: string,
  employeeIds?: number[]
) {
  const response = await apiClient.get<ApiResponse<DailyMatchedRoutes>>(
    "/api/field-tracking/daily-map/matched-routes",
    {
      params: {
        date,
        ...(employeeIds?.length
          ? { employee_ids: employeeIds.join(",") }
          : {}),
      },
    }
  );

  return response.data.data;
}

export async function getAdminLiveDashboard(employeeIds?: number[]) {
  const response = await apiClient.get<ApiResponse<AdminLiveDashboard>>(
    "/api/field-tracking/admin/live-dashboard",
    { params: employeeIds?.length ? { employee_ids: employeeIds.join(",") } : undefined }
  );
  return response.data.data;
}

export async function getRoute(sessionId: number) {
  const response = await apiClient.get<ApiResponse<unknown[]>>(
    `/api/field-tracking/routes/${sessionId}`
  );
  return response.data.data;
}

export async function getStops(sessionId: number) {
  const response = await apiClient.get<ApiResponse<unknown[]>>(
    "/api/field-tracking/stops",
    { params: { session_id: sessionId } }
  );
  return response.data.data;
}

export async function getAdminLive(employeeIds?: number[]) {
  const response = await apiClient.get<ApiResponse<LiveEmployee[]>>(
    "/api/field-tracking/admin/live",
    { params: employeeIds?.length ? { employee_ids: employeeIds.join(",") } : undefined }
  );
  return response.data.data;
}

export async function getAdminActiveStatus() {
  const response = await apiClient.get<
    ApiResponse<{ has_active_tracking: boolean }>
  >("/api/field-tracking/admin/active-status");

  return response.data.data.has_active_tracking;
}

export async function getAdminEmployees() {
  const response = await apiClient.get<ApiResponse<TrackingEmployee[]>>(
    "/api/field-tracking/admin/employees"
  );
  return response.data.data;
}

export async function getAdminHistory(params?: { employee_id?: number; start_date?: string; end_date?: string }) {
  const response = await apiClient.get<ApiResponse<unknown[]>>(
    "/api/field-tracking/admin/history",
    { params }
  );
  return response.data.data;
}

export async function createFieldLead(
  payload: Record<string, unknown>
) {
  const response = await apiClient.post<ApiResponse<FieldLead>>(
    "/api/field-tracking/leads",
    payload
  );
  return response.data.data;
}

export async function uploadFieldLeadPhoto(
  file: File,
  onUploadProgress: (progress: number) => void
) {
  const form = new FormData();
  form.append("shop_photo", file);
  const response = await apiClient.post<ApiResponse<{ upload_id: string }>>(
    "/api/field-tracking/leads/photo",
    form,
    {
      onUploadProgress: (event) => {
        if (event.total) onUploadProgress(Math.round((event.loaded * 100) / event.total));
      },
    }
  );
  return response.data.data;
}

export async function discardFieldLeadPhoto(uploadId: string) {
  await apiClient.delete(`/api/field-tracking/leads/photo/${encodeURIComponent(uploadId)}`);
}

export async function getFieldLeadPhoto(leadId: number) {
  const response = await apiClient.get<Blob>(
    `/api/field-tracking/leads/${leadId}/photo`,
    { responseType: "blob" }
  );
  return response.data;
}

export async function getFieldLeads(params?: { employee_id?: number; start_date?: string; end_date?: string }) {
  const response = await apiClient.get<ApiResponse<FieldLead[]>>(
    "/api/field-tracking/leads",
    { params }
  );
  return response.data.data;
}

export async function updateLeadStatus(leadId: number, status: string) {
  const response = await apiClient.patch<ApiResponse<FieldLead>>(
    `/api/field-tracking/leads/${leadId}/status`,
    { status }
  );
  return response.data.data;
}

export function getReportDownloadUrl(params?: { employee_id?: number; start_date?: string; end_date?: string }) {
  const search = new URLSearchParams();
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value !== undefined) search.set(key, String(value));
  });
  return `${apiClient.defaults.baseURL || ""}/api/field-tracking/reports/export.csv${search.size ? `?${search}` : ""}`;
}

export async function downloadTrackingReport(params?: { employee_id?: number; start_date?: string; end_date?: string }) {
  const response = await apiClient.get("/api/field-tracking/reports/export.csv", {
    params,
    responseType: "blob",
  });
  const url = window.URL.createObjectURL(response.data);
  const link = document.createElement("a");
  link.href = url;
  link.download = "field-tracking-report.csv";
  link.click();
  window.URL.revokeObjectURL(url);
}

export async function getTrackingAlerts(params?: {
  status?: "open" | "resolved";
  event_type?: string;
  employee_id?: number;
  date?: string;
}) {
  const response = await apiClient.get<ApiResponse<TrackingAlert[]>>(
    "/api/field-tracking/alerts",
    { params }
  );
  return response.data.data;
}
