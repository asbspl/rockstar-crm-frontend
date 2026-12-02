import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { CircleMarker, MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { Camera, CameraDirection } from "@capacitor/camera";
import { Check, Search } from "lucide-react";
import { getAccessToken } from "../../auth/api/auth.api";
import { env } from "../../../config/env";
import { useAuthContext } from "../../../contexts/useAuthContext";
import {
  createFieldLead,
  discardFieldLeadPhoto,
  getAdminLive,
  getAdminActiveStatus,
  getAdminEmployees,
  getFieldLeads,
  getTrackingStatus,
  startTracking,
  stopTracking,
  uploadGpsPoint,
  type FieldLead,
  type LiveEmployee,
  type TrackingEmployee,
  type TrackingSession,
  getTrackingHistory,
  getRoute,
  getStops,
  getAdminHistory,
  downloadTrackingReport,
  getFieldLeadPhoto,
  uploadFieldLeadPhoto,
} from "../api/field-tracking.api";
import "./field-tracking.css";

type Point = { latitude: number; longitude: number; captured_at: string; accuracy_meters?: number };

const routeColors = ["#2563eb", "#dc2626", "#059669", "#7c3aed", "#ea580c", "#0891b2"];

const FieldTrackingNative = registerPlugin<{
  start(options: { sessionId: number; apiBaseUrl: string; accessToken: string }): Promise<{ started: boolean }>;
  stop(): Promise<{ stopped: boolean }>;
  openAppSettings(): Promise<void>;
}>("FieldTracking");

function FocusLead({ lead }: { lead: FieldLead | null }) {
  const map = useMap();
  useEffect(() => {
    if (!lead) return;
    map.flyTo([Number(lead.latitude), Number(lead.longitude)], 17, { duration: 0.6 });
  }, [lead, map]);
  return null;
}

function formatDuration(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${hours}h ${minutes}m`;
}

export default function FieldTrackingPage() {
  const { hasPermission, hasAnyPermission } = useAuthContext();
  const canAdminView = hasPermission("live_tracking.view_all");
  const canStart = hasPermission("live_tracking.start");
  const canStop = hasPermission("live_tracking.stop");

  const [session, setSession] = useState<TrackingSession | null>(null);
  const [current, setCurrent] = useState<GeolocationPosition | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState<LiveEmployee[]>([]);
  const [trackingEmployees, setTrackingEmployees] = useState<TrackingEmployee[]>([]);
  const [employeeListState, setEmployeeListState] = useState<"loading" | "loaded" | "error">("loading");
  const [leads, setLeads] = useState<FieldLead[]>([]);
  const [history, setHistory] = useState<unknown[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);
  const [routePoints, setRoutePoints] = useState<Point[]>([]);
  const [stopMarkers, setStopMarkers] = useState<any[]>([]);
  const [leadFormOpen, setLeadFormOpen] = useState(false);
  const [leadName, setLeadName] = useState("");
  const [shortName, setShortName] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [phone, setPhone] = useState("");
  const [leadAddress, setLeadAddress] = useState("");
  const [shopPhoto, setShopPhoto] = useState<File | null>(null);
  const [leadAccuracy, setLeadAccuracy] = useState<number | null>(null);
  const [shopPhotoPreview, setShopPhotoPreview] = useState("");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [photoUploadId, setPhotoUploadId] = useState<string | null>(null);
  const [photoUploadState, setPhotoUploadState] = useState<"empty" | "captured" | "uploading" | "uploaded" | "failed">("empty");
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraRequesting, setCameraRequesting] = useState(false);
  const [cameraPermissionDenied, setCameraPermissionDenied] = useState(false);
  const [leadPhotoUrl, setLeadPhotoUrl] = useState("");
  const [selectedLead, setSelectedLead] = useState<FieldLead | null>(null);
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<number[]>([]);
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [employeeStatusFilter, setEmployeeStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const intervalRef = useRef<number | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const previousPhotoUploadIdRef = useRef<string | null>(null);
  const cameraRequestIdRef = useRef(0);
  const cameraRequestActiveRef = useRef(false);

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
    if (!selectedLead) {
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
  };

  useEffect(() => {
    refreshEmployeeData().catch((reason) => setError(reason?.response?.data?.message || "Unable to load tracking status."));
    getFieldLeads({ start_date: selectedDate, end_date: selectedDate }).then(setLeads).catch(() => setLeads([]));
    getTrackingHistory({ start_date: selectedDate, end_date: selectedDate }).then(setHistory).catch(() => setHistory([]));
  }, []);

useEffect(() => {
  if (!canAdminView) return;

  let isMounted = true;

  const load = async () => {
    try {
      const hasActiveTracking = await getAdminActiveStatus();

      if (!isMounted) return;

      if (!hasActiveTracking) {
        setLive([]);
        return;
      }

      const liveEmployees = await getAdminLive();

      if (isMounted) {
        setLive(liveEmployees);
        const filtered = selectedEmployeeIds.length
          ? liveEmployees.filter((employee) => selectedEmployeeIds.includes(employee.employee_id))
          : liveEmployees;
        const routeGroups = await Promise.all(filtered.map((employee) =>
          getRoute(employee.session_id).catch(() => [])
        ));
        if (isMounted) setRoutePoints(routeGroups.flat() as Point[]);
      }
    } catch (reason: any) {
      if (isMounted) {
        setError(
          reason?.response?.data?.message ||
            "Unable to load live map."
        );
      }
    }
  };

  load();

  const timer = window.setInterval(load, 15000);

  return () => {
    isMounted = false;
    window.clearInterval(timer);
  };
}, [canAdminView, selectedEmployeeIds]);

useEffect(() => {
  if (!canAdminView) return;
  let isMounted = true;
  getAdminEmployees()
    .then((employees) => {
      if (isMounted) {
        setTrackingEmployees(employees);
        setEmployeeListState("loaded");
      }
    })
    .catch((reason) => {
      if (isMounted) {
        setEmployeeListState("error");
        setError(reason?.response?.data?.message || "Unable to load Field Tracking employees.");
      }
    });
  return () => {
    isMounted = false;
  };
}, [canAdminView]);

  useEffect(() => {
    if (!selectedSessionId) return;
    Promise.all([getRoute(selectedSessionId), getStops(selectedSessionId)])
      .then(([points, stops]) => {
        setRoutePoints(points as Point[]);
        setStopMarkers(stops as any[]);
      })
      .catch((reason) => setError(reason?.response?.data?.message || "Unable to load route."));
  }, [selectedSessionId]);

  useEffect(() => {
    if (canAdminView) {
      getAdminHistory({
        start_date: selectedDate,
        end_date: selectedDate,
        employee_id: selectedEmployeeIds.length === 1 ? selectedEmployeeIds[0] : undefined,
      }).then(setHistory).catch(() => setHistory([]));
      getFieldLeads({
        start_date: selectedDate,
        end_date: selectedDate,
        employee_id: selectedEmployeeIds.length === 1 ? selectedEmployeeIds[0] : undefined,
      }).then(setLeads).catch(() => setLeads([]));
    } else {
      getTrackingHistory({ start_date: selectedDate, end_date: selectedDate }).then(setHistory).catch(() => setHistory([]));
      getFieldLeads({ start_date: selectedDate, end_date: selectedDate }).then(setLeads).catch(() => setLeads([]));
    }
  }, [selectedDate, selectedEmployeeIds, canAdminView]);

  useEffect(() => {
    if (canAdminView) return;
    const sessions = history as any[];
    setSelectedSessionId(sessions.length ? Number(sessions[0].id) : null);
  }, [history, canAdminView]);

  useEffect(() => {
    if (!canAdminView) return;
    getAdminHistory({
      start_date: selectedDate,
      end_date: selectedDate,
      employee_id: selectedEmployeeIds.length === 1 ? selectedEmployeeIds[0] : undefined,
    }).then(setHistory).catch(() => setHistory([]));
  }, [canAdminView, selectedDate, selectedEmployeeIds]);

  const remainingSeconds = useMemo(() => {
    if (!session?.expires_at) return 0;
    return Math.max(0, Math.floor((new Date(session.expires_at).getTime() - Date.now()) / 1000));
  }, [session]);

  const captureAndUpload = () => {
    if (!session || session.status !== "active") return;
    navigator.geolocation.getCurrentPosition(
      async (position) => {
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
        try { await uploadGpsPoint(payload); }
        catch (reason: any) {
          setError(reason?.response?.data?.message || "GPS point could not be uploaded.");
        }
      },
      (reason) => setError(reason.message || "GPS location is unavailable."),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    );
  };

  useEffect(() => {
    if (session?.status !== "active") {
      if (intervalRef.current) window.clearInterval(intervalRef.current);
      intervalRef.current = null;
      return;
    }
    captureAndUpload();
    intervalRef.current = window.setInterval(captureAndUpload, 30000);
    return () => {
      if (intervalRef.current) window.clearInterval(intervalRef.current);
    };
  }, [session?.id, session?.status]);

  const handleStart = async () => {
    setError("");
    setNotice("");
    if (!navigator.geolocation) {
      setError("GPS is not supported by this device.");
      return;
    }
    setBusy(true);
    setUploadProgress(0);
    try {
      await new Promise<void>((resolve, reject) => navigator.geolocation.getCurrentPosition(
        () => resolve(),
        (reason) => reject(new Error(reason.message || "GPS permission is required.")),
        { enableHighAccuracy: true, timeout: 15000 }
      ));
      const nextSession = await startTracking();
      setSession(nextSession);
      if (Capacitor.isNativePlatform()) {
        const accessToken = getAccessToken();
        if (accessToken) {
          await FieldTrackingNative.start({
            sessionId: nextSession.id,
            apiBaseUrl: env.apiBaseUrl,
            accessToken,
          });
        }
      }
      setNotice("Tracking started.");
    } catch (reason: any) {
      setError(reason?.message || "Unable to start tracking.");
    } finally {
      setBusy(false);
    }
  };

  const handleStop = async () => {
    if (!session) return;
    setBusy(true);
    try {
      const stopped = await stopTracking(session.id);
      setSession(stopped);
      if (Capacitor.isNativePlatform()) {
        await FieldTrackingNative.stop();
      }
      setNotice("Tracking stopped.");
    } catch (reason: any) {
      setError(reason?.response?.data?.message || "Unable to stop tracking.");
    } finally {
      setBusy(false);
    }
  };

  const openLeadForm = () => {
    setError("");
    if (!navigator.geolocation) {
      setError("GPS is not available.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCurrent(position);
        setLeadAccuracy(position.coords.accuracy);
        setLeadFormOpen(true);
      },
      (reason) => setError(reason.message || "GPS permission is required."),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

  const uploadCapturedPhoto = async (file: File, previousUploadId: string | null) => {
    setShopPhoto(file);
    setPhotoUploadId(null);
    setPhotoUploadState("uploading");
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
        setShopPhotoPreview(URL.createObjectURL(file));
        setPhotoUploadState("captured");
        cameraRequestActiveRef.current = false;
        setCameraRequesting(false);
        await uploadCapturedPhoto(file, previousUploadId);
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera access is unavailable in this browser or page context. Use a supported browser over HTTPS and allow camera access in site settings.");
      }

      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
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
          ? "Camera permission was denied. Allow Camera in Android app settings, then click Capture Shop/Site Photo to try again."
          : "Camera permission was denied. Allow camera access for this site in your browser settings, then click Capture Shop/Site Photo to try again.");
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
  };

  const submitLead = async (event: FormEvent) => {
    event.preventDefault();
    if (!current) {
      setError("Capture the GPS location before submitting.");
      return;
    }
    if (!shopPhoto || !photoUploadId || photoUploadState !== "uploaded") {
      setError("Capture and upload a new shop/site photo before submitting the lead.");
      return;
    }
    setBusy(true);
    try {
      const submissionPosition = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 15000 })
      );
      await createFieldLead({
        lead_name: leadName,
        short_name: shortName,
        contact_person: contactPerson,
        phone,
        address: leadAddress,
        latitude: submissionPosition.coords.latitude,
        longitude: submissionPosition.coords.longitude,
        gps_accuracy_meters: submissionPosition.coords.accuracy,
        ...(session?.status === "active" ? { tracking_session_id: session.id } : {}),
        shop_photo_upload_id: photoUploadId,
      });
      setLeadFormOpen(false);
      setLeadName("");
      setShortName("");
      setContactPerson("");
      setPhone("");
      setLeadAddress("");
      setShopPhoto(null);
      setShopPhotoPreview("");
      setPhotoUploadId(null);
      setPhotoUploadState("empty");
      setUploadProgress(100);
      setNotice("Lead submitted with exact GPS coordinates.");
      setLeads(await getFieldLeads({ start_date: selectedDate, end_date: selectedDate }));
    } catch (reason: any) {
      setError(reason?.response?.data?.message || reason?.message || "Unable to submit lead.");
    } finally {
      setBusy(false);
    }
  };

  const routePolyline = routePoints.map((point) => [point.latitude, point.longitude] as [number, number]);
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
      {notice && <div className="ft-alert success">{notice}</div>}

      <section className="ft-status-grid">
        <article><span>Status</span><strong>{session?.status || "inactive"}</strong></article>
        <article><span>Started</span><strong>{session?.started_at ? new Date(session.started_at).toLocaleString() : "-"}</strong></article>
        <article><span>Expires</span><strong>{session?.expires_at ? new Date(session.expires_at).toLocaleString() : "-"}</strong></article>
        <article><span>Remaining</span><strong>{formatDuration(remainingSeconds)}</strong></article>
        <article><span>GPS Accuracy</span><strong>{current ? `${Math.round(current.coords.accuracy)} m` : "Unavailable"}</strong></article>
      </section>

      {hasAnyPermission(["live_tracking.start", "live_tracking.stop"]) && (
        <button className="ft-button primary" onClick={openLeadForm}>Create Lead at Current Location</button>
      )}

      <section className="ft-map-card">
        <div className="ft-section-title">
          <h2>{canAdminView ? "Live employee map" : "My tracking map"}</h2>
          <label className="ft-date-filter">Date
            <input type="date" value={selectedDate} max={new Date().toISOString().slice(0, 10)}
              onChange={(event) => setSelectedDate(event.target.value)} />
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
                    onClick={() => setSelectedEmployeeIds((current) => (
                      isSelected
                        ? current.filter((id) => id !== employee.employee_id)
                        : [...current, employee.employee_id]
                    ))}
                  >
                    <span className="ft-employee-avatar" aria-hidden="true">{initials}</span>
                    <span className="ft-employee-name">{employee.employee_name}</span>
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
        <MapContainer center={[18.5204, 73.8567]} zoom={12} className="ft-map">
          <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          {canAdminView ? live.map((employee, index) => (
            employee.latitude != null && employee.longitude != null && (
              <CircleMarker
                key={employee.session_id}
                center={[employee.latitude, employee.longitude]}
                radius={9}
                pathOptions={{ color: routeColors[index % routeColors.length], fillColor: routeColors[index % routeColors.length], fillOpacity: 0.8 }}
              >
                <Popup>
                  <strong>{employee.employee_name}</strong><br />
                  Accuracy: {employee.accuracy_meters == null ? "-" : `${Math.round(employee.accuracy_meters)} m`}<br />
                  Captured: {employee.captured_at ? new Date(employee.captured_at).toLocaleString() : "-"}
                </Popup>
              </CircleMarker>
            )
          )) : null}
          {canAdminView ? live.flatMap((employee) =>
            (employee.stops || []).map((stop, index) => (
              <Marker key={`${employee.session_id}-${index}`} position={[stop.latitude, stop.longitude]}>
                <Popup>
                  <strong>{employee.employee_name}</strong><br />
                  Stop location<br />
                  Start: {new Date(stop.started_at).toLocaleString()}<br />
                  End: {stop.ended_at ? new Date(stop.ended_at).toLocaleString() : "Ongoing"}<br />
                  Duration: {formatDuration(stop.duration_seconds)}
                </Popup>
              </Marker>
            ))
          ) : stopMarkers.map((stop) => (
            <Marker key={stop.id} position={[Number(stop.latitude), Number(stop.longitude)]}>
              <Popup>
                <strong>{stop.employee_name}</strong><br />
                Stop location<br />
                Start: {new Date(stop.started_at).toLocaleString()}<br />
                End: {stop.ended_at ? new Date(stop.ended_at).toLocaleString() : "Ongoing"}<br />
                Duration: {formatDuration(stop.duration_seconds)}
              </Popup>
            </Marker>
          ))}
          {routePolyline.length > 1 && <Polyline positions={routePolyline} pathOptions={{ color: "#2563eb", weight: 4 }} />}
          {leads.map((lead) => (
            <Marker
              key={lead.id}
              position={[Number(lead.latitude), Number(lead.longitude)]}
              icon={L.divIcon({
                className: "ft-lead-marker",
                html: `<span>${String(lead.short_name || lead.lead_name).replace(/[<>&"]/g, "").slice(0, 8)}</span>`,
                iconSize: [54, 30],
                iconAnchor: [27, 30],
              })}
              eventHandlers={{ click: () => setSelectedLead(lead) }}
            >
              <Popup>
                <strong>{lead.lead_name}</strong><br />
                Short name: {lead.short_name}<br />
                Employee: {lead.employee_name || "Employee"}<br />
                Contact: {lead.phone || "-"}<br />
                Created: {new Date(lead.submitted_at).toLocaleString()}<br />
                Location: {Number(lead.latitude).toFixed(6)}, {Number(lead.longitude).toFixed(6)}<br />
                Status: {lead.status}<br />
                Conversion: {lead.status === "converted" ? "Converted" : "Not converted"}
              </Popup>
            </Marker>
          ))}
          <FocusLead lead={selectedLead} />
        </MapContainer>
      </section>

      {selectedLead && (
        <section className="ft-lead-panel">
          <div className="ft-section-title">
            <h2>{selectedLead.lead_name}</h2>
            <button type="button" className="ft-button secondary" onClick={() => setSelectedLead(null)}>Close</button>
          </div>
          <div className="ft-lead-details">
            {leadPhotoUrl && <img src={leadPhotoUrl} alt="Shop or site" />}
            <dl>
              <div><dt>Short name</dt><dd>{selectedLead.short_name || "-"}</dd></div>
              <div><dt>Employee</dt><dd>{selectedLead.employee_name || "-"}</dd></div>
              <div><dt>Contact</dt><dd>{selectedLead.phone || "-"}</dd></div>
              <div><dt>Created</dt><dd>{new Date(selectedLead.submitted_at).toLocaleString()}</dd></div>
              <div><dt>Coordinates</dt><dd>{Number(selectedLead.latitude).toFixed(6)}, {Number(selectedLead.longitude).toFixed(6)}</dd></div>
              <div><dt>Lead status</dt><dd>{selectedLead.status}</dd></div>
              <div><dt>Conversion status</dt><dd>{selectedLead.status === "converted" ? "Converted" : "Not converted"}</dd></div>
            </dl>
          </div>
        </section>
      )}

      {canAdminView && (
        <section className="ft-panel">
          <div className="ft-section-title">
            <h2>Tracking reports</h2>
            <button className="ft-button secondary" type="button" onClick={() => downloadTrackingReport().catch(() => setError("Unable to export the tracking report."))}>Export CSV</button>
          </div>
          <div className="ft-table-wrap">
            <table className="ft-table">
              <thead><tr><th>Employee</th><th>Started</th><th>Ended</th><th>Status</th><th>Leads</th><th>Stops</th></tr></thead>
              <tbody>
                {(history as any[]).map((row: any) => (
                  <tr key={row.id} onClick={() => setSelectedSessionId(row.id)}>
                    <td>{row.employee_name || "-"}</td>
                    <td>{new Date(row.started_at).toLocaleString()}</td>
                    <td>{row.ended_at ? new Date(row.ended_at).toLocaleString() : "-"}</td>
                    <td>{row.status}</td>
                    <td>{row.lead_count ?? "-"}</td>
                    <td>{row.stop_count ?? "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {leadFormOpen && (
        <div className="ft-modal-backdrop" role="presentation" onMouseDown={(event) => event.currentTarget === event.target && photoUploadState !== "uploading" && closeLeadForm()}>
          <form className="ft-modal" onSubmit={submitLead}>
            <h2>Submit Field Lead</h2>
            {current && <p>Exact GPS: {current.coords.latitude.toFixed(6)}, {current.coords.longitude.toFixed(6)} ({leadAccuracy ? `${Math.round(leadAccuracy)} m` : "accuracy unavailable"})</p>}
            <label>Lead name<input required value={leadName} onChange={(event) => setLeadName(event.target.value)} /></label>
            <label>Short name<input value={shortName} onChange={(event) => setShortName(event.target.value)} /></label>
            <label>Contact person<input value={contactPerson} onChange={(event) => setContactPerson(event.target.value)} /></label>
            <label>Phone<input value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
            <label>Address<textarea value={leadAddress} onChange={(event) => setLeadAddress(event.target.value)} /></label>
            <div className="ft-photo-field">
              <strong>Mandatory Shop/Site Photo — camera capture only</strong>
              <button
                type="button"
                className="ft-button secondary"
                disabled={photoUploadState === "uploading" || cameraRequesting || Boolean(cameraStream)}
                onClick={captureShopPhoto}
              >
                {cameraRequesting ? "Opening Camera…" : shopPhotoPreview ? "Retake Photo with Camera" : "Capture Shop/Site Photo"}
              </button>
              {cameraRequesting && <span>Requesting camera permission…</span>}
              {cameraStream && (
                <div className="ft-camera-capture">
                  <video ref={cameraVideoRef} autoPlay playsInline muted aria-label="Live camera preview" />
                  <div className="ft-modal-actions">
                    <button type="button" className="ft-button secondary" onClick={closeCameraPreview}>Close Camera</button>
                    <button type="button" className="ft-button primary" onClick={captureWebCameraFrame}>Take Photo</button>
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
              {cameraPermissionDenied && (
                <div className="ft-camera-permission">
                  <span>
                    {Capacitor.isNativePlatform()
                      ? "Camera permission is required. If Android no longer prompts, enable Camera under Settings > Apps > Rockstar CRM > Permissions."
                      : "Camera permission is required. If your browser no longer prompts, open this site's settings from the address bar and allow Camera, then retry."}
                  </span>
                  <button type="button" className="ft-button secondary" onClick={captureShopPhoto}>Request Permission Again</button>
                  {Capacitor.isNativePlatform() && (
                    <button type="button" className="ft-button secondary" onClick={openCameraSettings}>Open App Settings</button>
                  )}
                </div>
              )}
            </div>
            <div className="ft-modal-actions">
              <button type="button" className="ft-button secondary" disabled={photoUploadState === "uploading"} onClick={closeLeadForm}>Cancel</button>
              <button type="submit" className="ft-button primary" disabled={busy || photoUploadState !== "uploaded" || !photoUploadId}>Submit Lead</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
