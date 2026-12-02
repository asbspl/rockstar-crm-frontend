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
type RetailType = "dealer" | "shop" | "";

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

function getLeadTitle(lead: FieldLead) {
  if (lead.lead_type === "project") return lead.site_name || lead.lead_name;
  if (lead.retail_type === "dealer") return lead.dealer_name || lead.lead_name;
  return lead.shop_name || lead.lead_name;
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
    setPhotoValidationError(false);
    if (!navigator.geolocation) {
      setError("GPS is not available.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCurrent(position);
        setLeadFormStep("type");
        setLeadFormOpen(true);
      },
      (reason) => setError(reason.message || "GPS permission is required."),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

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

  const reportRows = history as any[];
  const dashboardSummary = useMemo(() => {
    const rows = history as any[];
    return {
      sessions: rows.length,
      active: rows.filter((row) => row.status === "active").length,
      distance: rows.reduce((total, row) => total + (Number(row.distance_km) || 0), 0),
      stops: rows.reduce((total, row) => total + (Number(row.stop_count) || 0), 0),
      stopSeconds: rows.reduce((total, row) => total + (Number(row.stop_duration_seconds) || 0), 0),
      leads: rows.reduce((total, row) => total + (Number(row.lead_count) || 0), 0),
    };
  }, [history]);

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
              <Marker key={`${employee.session_id}-${index}`} position={[stop.latitude, stop.longitude]} icon={L.divIcon({
                className: "ft-stop-marker",
                html: "<span>STOP</span>",
                iconSize: [48, 48],
                iconAnchor: [24, 48],
              })}>
                <Popup>
                  <strong>Employee: {employee.employee_name}</strong><br />
                  Stop Location: Recorded GPS coordinates<br />
                  Latitude / Longitude: {Number(stop.latitude).toFixed(6)}, {Number(stop.longitude).toFixed(6)}<br />
                  Start: {new Date(stop.started_at).toLocaleString()}<br />
                  End: {stop.ended_at ? new Date(stop.ended_at).toLocaleString() : "Ongoing"}<br />
                  Duration: {formatDuration(stop.duration_seconds)}
                </Popup>
              </Marker>
            ))
          ) : stopMarkers.map((stop) => (
            <Marker key={stop.id} position={[Number(stop.latitude), Number(stop.longitude)]} icon={L.divIcon({
              className: "ft-stop-marker",
              html: "<span>STOP</span>",
              iconSize: [48, 48],
              iconAnchor: [24, 48],
            })}>
              <Popup>
                <strong>Employee: {stop.employee_name}</strong><br />
                Stop Location: Recorded GPS coordinates<br />
                Latitude / Longitude: {Number(stop.latitude).toFixed(6)}, {Number(stop.longitude).toFixed(6)}<br />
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
                html: `<span>${String(lead.short_name || getLeadTitle(lead)).replace(/[<>&"]/g, "").slice(0, 8)}</span>`,
                iconSize: [54, 30],
                iconAnchor: [27, 30],
              })}
              eventHandlers={{ click: () => setSelectedLead(lead) }}
            >
              <Popup>
                <strong>{getLeadTitle(lead)}</strong><br />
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
              <div><dt>Coordinates</dt><dd>{Number(selectedLead.latitude).toFixed(6)}, {Number(selectedLead.longitude).toFixed(6)}</dd></div>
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
            <button className="ft-button secondary" type="button" onClick={() => downloadTrackingReport({ employee_id: selectedEmployeeIds.length === 1 ? selectedEmployeeIds[0] : undefined, start_date: selectedDate, end_date: selectedDate }).catch(() => setError("Unable to export the tracking report."))}>Export CSV</button>
          )}
        </div>
        <div className="ft-table-wrap">
          <table className="ft-table">
            <thead><tr>{canAdminView && <th>Employee</th>}<th>Tracking date</th><th>Start</th><th>End</th><th>Duration</th><th>Stops</th><th>Stop duration</th><th>Leads</th></tr></thead>
            <tbody>
              {reportRows.map((row: any) => (
                <tr key={row.id} onClick={() => setSelectedSessionId(row.id)}>
                  {canAdminView && (
                    <td>
                      {row.employee_name || "-"}
                      {row.employee_code ? ` (${row.employee_code})` : ""}
                    </td>
                  )}
                  <td>{new Date(row.started_at).toLocaleDateString()}</td>
                  <td>{new Date(row.started_at).toLocaleTimeString()}</td>
                  <td>{row.ended_at ? new Date(row.ended_at).toLocaleTimeString() : "-"}</td>
                  <td>{formatDuration(Number(row.tracking_duration_seconds) || 0)}</td>
                  <td>{row.stop_count ?? 0}</td>
                  <td>{formatDuration(Number(row.stop_duration_seconds) || 0)}</td>
                  <td>{row.lead_count ?? 0}</td>
                </tr>
              ))}
              {!reportRows.length && <tr><td colSpan={canAdminView ? 8 : 7} className="ft-empty">No tracking sessions found for this date.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {stopMarkers.length > 0 && (
        <section className="ft-panel">
          <div className="ft-section-title"><h2>Confirmed stop history</h2></div>
          <div className="ft-table-wrap">
            <table className="ft-table">
              <thead><tr>{canAdminView && <th>Employee</th>}<th>Stop date</th><th>Start</th><th>End</th><th>Duration</th><th>Location</th></tr></thead>
              <tbody>
                {stopMarkers.map((stop) => (
                  <tr key={stop.id}>
                    {canAdminView && <td>{stop.employee_name || "-"}</td>}
                    <td>{stop.stop_date ? new Date(`${stop.stop_date}T00:00:00`).toLocaleDateString() : new Date(stop.started_at).toLocaleDateString()}</td>
                    <td>{new Date(stop.started_at).toLocaleTimeString()}</td>
                    <td>{stop.ended_at ? new Date(stop.ended_at).toLocaleTimeString() : "-"}</td>
                    <td>{formatDuration(Number(stop.duration_seconds) || 0)}</td>
                    <td>{Number(stop.latitude).toFixed(6)}, {Number(stop.longitude).toFixed(6)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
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
                    <button type="button" className="ft-button secondary" onClick={openCameraSettings}>Open App Settings</button>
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
