
import { useEffect, useState, type ChangeEvent } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import { usePermissions } from "../../../hooks/usePermissions";
import apiClient from "../../../api/client";

import {
    getTaskById,
    getTaskAttachments,
    uploadTaskAttachment,
    updateTaskStatus,
    updateTaskSubtask,
} from "../api/tasks.api";

import type {
    Task,
    TaskStatus,
    TaskAttachment,
} from "../types/tasks.types";

import "../styles/tasks-common.css";

const TASK_STATUSES: TaskStatus[] = [
    "To Do",
    "In Progress",
    "Completed",
    "Cancelled",
    "On Hold",
];

const MAX_ATTACHMENTS = 4;

export default function TaskDetailsPage() {
    const { taskId } = useParams<{ taskId: string }>();
    const navigate = useNavigate();
    const location = useLocation();

    const { hasPermission } = usePermissions(undefined, true);

    const canRead =
        hasPermission("tasks.read") ||
        hasPermission("tasks.team.read");

    const canUpdate =
        hasPermission("tasks.update") ||
        hasPermission("tasks.update_assigned");

    const backPath =
        location.state?.from === "team"
            ? "/tasks/team"
            : "/tasks";

    const backLabel =
        location.state?.from === "team"
            ? "Back to Team Tasks"
            : "Back to My Tasks";

    const [task, setTask] = useState<Task | null>(null);
    const [attachments, setAttachments] = useState<TaskAttachment[]>([]);
    const [selectedFiles, setSelectedFiles] = useState<File[]>([]);

    const [loading, setLoading] = useState(true);
    const [attachmentsLoading, setAttachmentsLoading] = useState(false);
    const [uploadingAttachments, setUploadingAttachments] = useState(false);

    const [error, setError] = useState("");
    const [actionError, setActionError] = useState("");
    const [uploadSuccess, setUploadSuccess] = useState("");

    const [updatingTaskStatus, setUpdatingTaskStatus] = useState(false);
    const [updatingSubtaskId, setUpdatingSubtaskId] =
        useState<number | null>(null);

    const [openingAttachmentId, setOpeningAttachmentId] =
        useState<number | null>(null);

    // LOAD TASK
    const loadTask = async () => {
        const id = Number(taskId);

        if (!Number.isInteger(id) || id <= 0) {
            throw new Error("Invalid task ID.");
        }

        const response = await getTaskById(id);
        setTask(response);
    };

    // LOAD ATTACHMENTS
    const loadAttachments = async () => {
        const id = Number(taskId);

        if (!Number.isInteger(id) || id <= 0) {
            return;
        }

        try {
            setAttachmentsLoading(true);

            const response = await getTaskAttachments(id);

            setAttachments(
                Array.isArray(response) ? response : []
            );
        } catch (err: any) {
            console.error("Unable to load task attachments:", err);

            setAttachments([]);

            setActionError(
                err?.response?.data?.message ||
                "Unable to load uploaded documents."
            );
        } finally {
            setAttachmentsLoading(false);
        }
    };

    // INITIAL LOAD
    useEffect(() => {
        const load = async () => {
            try {
                setLoading(true);
                setError("");
                setActionError("");

                await Promise.all([
                    loadTask(),
                    loadAttachments(),
                ]);
            } catch (err: any) {
                setError(
                    err?.response?.data?.message ||
                    err?.message ||
                    "Unable to load task details."
                );
            } finally {
                setLoading(false);
            }
        };

        void load();
    }, [taskId]);

    // UPDATE TASK STATUS
    const handleTaskStatusChange = async (status: TaskStatus) => {
        if (!task || !canUpdate) return;

        try {
            setUpdatingTaskStatus(true);
            setActionError("");

            await updateTaskStatus(task.id, status);
            await loadTask();
        } catch (err: any) {
            setActionError(
                err?.response?.data?.message ||
                err?.message ||
                "Unable to update task status."
            );
        } finally {
            setUpdatingTaskStatus(false);
        }
    };

    // UPDATE SUBTASK STATUS
    const handleSubtaskStatusChange = async (
        subtaskId: number,
        status: TaskStatus
    ) => {
        if (!task || !canUpdate) return;

        const subtask = task.subtasks?.find(
            (item) => item.id === subtaskId
        );

        if (!subtask) return;

        try {
            setUpdatingSubtaskId(subtaskId);
            setActionError("");

            await updateTaskSubtask(task.id, subtaskId, {
                title: subtask.title,
                priority: subtask.priority,
                sort_order: subtask.sort_order,
                status,
            });

            await loadTask();
        } catch (err: any) {
            setActionError(
                err?.response?.data?.message ||
                err?.message ||
                "Unable to update subtask status."
            );
        } finally {
            setUpdatingSubtaskId(null);
        }
    };

    // FORMAT DATE
    const formatDateTime = (date?: string | null) => {
        if (!date) return "Not set";

        const parsed = new Date(date);

        if (Number.isNaN(parsed.getTime())) {
            return "Invalid date";
        }

        return parsed.toLocaleString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            hour12: true,
        });
    };

    // FORMAT FILE SIZE
    const formatFileSize = (bytes?: number) => {
        if (bytes === undefined || bytes === null || bytes < 0) {
            return "Size unavailable";
        }

        if (bytes < 1024) {
            return `${bytes} B`;
        }

        if (bytes < 1024 * 1024) {
            return `${(bytes / 1024).toFixed(2)} KB`;
        }

        return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    };

    // SELECT DOCUMENTS
    const handleFileSelection = (
        event: ChangeEvent<HTMLInputElement>
    ) => {
        const files = Array.from(event.target.files || []);

        const availableSlots =
            MAX_ATTACHMENTS - attachments.length - selectedFiles.length;

        if (files.length > availableSlots) {
            setActionError(
                `Maximum ${MAX_ATTACHMENTS} documents allowed. You can add only ${Math.max(
                    0,
                    availableSlots
                )} more file(s).`
            );

            event.target.value = "";
            return;
        }

        setActionError("");
        setUploadSuccess("");

        setSelectedFiles((previous) => [
            ...previous,
            ...files,
        ]);

        event.target.value = "";
    };

    // REMOVE SELECTED DOCUMENT
    const removeSelectedFile = (index: number) => {
        setSelectedFiles((previous) =>
            previous.filter((_, i) => i !== index)
        );
    };

    // UPLOAD DOCUMENTS
    const handleUploadAttachments = async () => {
        const id = Number(taskId);

        if (!Number.isInteger(id) || id <= 0) {
            setActionError("Invalid task ID.");
            return;
        }

        if (!canUpdate) return;

        if (selectedFiles.length === 0) {
            setActionError("Please select at least one document.");
            return;
        }

        if (attachments.length + selectedFiles.length > MAX_ATTACHMENTS) {
            setActionError(
                `Maximum ${MAX_ATTACHMENTS} documents allowed per task.`
            );
            return;
        }

        const filesToUpload = [...selectedFiles];

        try {
            setUploadingAttachments(true);
            setActionError("");
            setUploadSuccess("");

            for (const file of filesToUpload) {
                await uploadTaskAttachment(id, file);

                setSelectedFiles((previous) =>
                    previous.filter((item) => item !== file)
                );
            }

            await loadAttachments();

            setUploadSuccess("Documents uploaded successfully.");
        } catch (err: any) {
            console.error("Document upload failed:", err);

            await loadAttachments();

            setActionError(
                err?.response?.data?.message ||
                err?.message ||
                "Unable to upload documents. Please try again."
            );
        } finally {
            setUploadingAttachments(false);
        }
    };

    // VIEW / DOWNLOAD DOCUMENT
    const handleAttachmentAction = async (
        attachment: TaskAttachment,
        action: "view" | "download"
    ) => {
        const newWindow =
            action === "view"
                ? window.open("about:blank", "_blank")
                : null;

        if (action === "view" && !newWindow) {
            setActionError(
                "Browser blocked the document popup. Please allow popups and try again."
            );
            return;
        }

        try {
            setOpeningAttachmentId(attachment.id);
            setActionError("");

            const response = await apiClient.get(
                attachment.file_path,
                {
                    responseType: "blob",
                }
            );

            const rawContentType =
                response.headers["content-type"];

            const contentType =
                typeof rawContentType === "string"
                    ? rawContentType
                    : undefined;

            const blob = new Blob(
                [response.data],
                {
                    type:
                        attachment.mime_type ||
                        contentType ||
                        "application/octet-stream",
                }
            );

            const blobUrl = window.URL.createObjectURL(blob);

            if (action === "view") {
                if (newWindow) {
                    newWindow.opener = null;
                    newWindow.location.href = blobUrl;

                    window.setTimeout(() => {
                        window.URL.revokeObjectURL(blobUrl);
                    }, 60000);
                }
            } else {
                const link = document.createElement("a");

                link.href = blobUrl;
                link.download =
                    attachment.original_file_name ||
                    "task-document";

                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);

                window.setTimeout(() => {
                    window.URL.revokeObjectURL(blobUrl);
                }, 1000);
            }
        } catch (err: any) {
            console.error("Attachment action failed:", err);

            newWindow?.close();

            setActionError(
                err?.response?.data?.message ||
                "Unable to open or download this document. Please check file access."
            );
        } finally {
            setOpeningAttachmentId(null);
        }
    };

    // LOADING
    if (loading) {
        return (
            <div className="my-tasks-loading">
                <span className="spinner-border spinner-border-sm" />
                {" "}Loading task details...
            </div>
        );
    }

    // PERMISSION CHECK
    if (!canRead) {
        return (
            <div className="my-tasks-page">
                <div className="my-tasks-error" role="alert">
                    You do not have permission to view this task.
                </div>

                <button
                    type="button"
                    onClick={() => navigate(backPath)}
                >
                    {backLabel}
                </button>
            </div>
        );
    }

    // ERROR
    if (error || !task) {
        return (
            <div className="my-tasks-page">
                <button
                    type="button"
                    onClick={() => navigate(backPath)}
                >
                    {backLabel}
                </button>

                <div className="my-tasks-error" role="alert">
                    {error || "Task not found."}
                </div>
            </div>
        );
    }

    const subtasks = task.subtasks || [];

    const completedSubtasks = subtasks.filter(
        (item) => item.status === "Completed"
    ).length;

    const totalSubtasks = subtasks.length;

    const progressPercentage =
        totalSubtasks > 0
            ? Math.round(
                (completedSubtasks / totalSubtasks) * 100
            )
            : 0;

    const availableSlots =
        MAX_ATTACHMENTS - attachments.length - selectedFiles.length;

    return (
        <div className="my-tasks-page">

            {/* HEADER */}

            <div className="my-tasks-header">
                <div>
                    <h1>Task Details</h1>
                    <p>
                        View task information and assignment details.
                    </p>
                </div>

                <button
                    type="button"
                    className="my-tasks-create-btn"
                    onClick={() => navigate(backPath)}
                >
                    {backLabel}
                </button>
            </div>

            <div className="my-tasks-list-container">

                <div className="my-tasks-list-header">
                    <h2>{task.title}</h2>
                </div>

                <div style={{ padding: "20px" }}>

                    {/* ACTION MESSAGES */}

                    {actionError && (
                        <div
                            className="alert alert-danger"
                            role="alert"
                        >
                            {actionError}
                        </div>
                    )}

                    {uploadSuccess && (
                        <div
                            className="alert alert-success"
                            role="alert"
                        >
                            {uploadSuccess}
                        </div>
                    )}

                    {/* TASK DESCRIPTION */}

                    <h3>Description</h3>

                    <p>
                        {task.description ||
                            "No description available."}
                    </p>

                    <hr />

                    {/* PRIORITY */}

                    <p>
                        <strong>Priority: </strong>
                        {task.priority}
                    </p>

                    {/* TASK STATUS */}

                    <div className="d-flex align-items-center gap-2 flex-wrap mb-3">
                        <strong>Task Status:</strong>

                        {canUpdate ? (
                            <select
                                className="form-select"
                                style={{ maxWidth: "200px" }}
                                value={task.status}
                                disabled={updatingTaskStatus}
                                onChange={(e) =>
                                    void handleTaskStatusChange(
                                        e.target.value as TaskStatus
                                    )
                                }
                            >
                                {TASK_STATUSES.map((status) => (
                                    <option key={status} value={status}>
                                        {status}
                                    </option>
                                ))}
                            </select>
                        ) : (
                            <span>{task.status}</span>
                        )}

                        {updatingTaskStatus && <small>Saving...</small>}
                    </div>

                    {/* DATES */}

                    <p>
                        <strong>Start Date & Time: </strong>
                        {formatDateTime(task.start_date)}
                    </p>

                    <p>
                        <strong>Due Date & Time: </strong>
                        {formatDateTime(task.due_date)}
                    </p>

                    {/* ASSIGNEES */}

                    <p>
                        <strong>Assigned Employees: </strong>

                        {task.assignees?.length
                            ? task.assignees
                                .map(
                                    (assignee) =>
                                        assignee.employee_name ||
                                        `Employee ${assignee.employee_id}`
                                )
                                .join(", ")
                            : "Unassigned"}
                    </p>

                    <hr />

                    {/* TASK ATTACHMENTS */}

                    <div className="mt-4 mb-4">

                        <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">
                            <h3>Uploaded Documents</h3>

                            <span className="badge bg-secondary">
                                {attachments.length}/{MAX_ATTACHMENTS} Documents
                            </span>
                        </div>

                        {/* EXISTING DOCUMENTS */}

                        {attachmentsLoading ? (
                            <p className="text-muted">
                                Loading uploaded documents...
                            </p>
                        ) : attachments.length > 0 ? (
                            <div className="mt-3">

                                {attachments.map((attachment) => (
                                    <div
                                        key={attachment.id}
                                        className="border rounded p-3 mb-2 d-flex justify-content-between align-items-center flex-wrap gap-3"
                                    >
                                        <div>
                                            <div className="fw-semibold text-break">
                                                <i className="bi bi-file-earmark me-2" />

                                                {attachment.original_file_name}
                                            </div>

                                            <small className="text-muted">
                                                {formatFileSize(
                                                    attachment.file_size
                                                )}

                                                {" · "}

                                                {formatDateTime(
                                                    attachment.created_at
                                                )}
                                            </small>
                                        </div>

                                        <div className="d-flex gap-2">

                                            <button
                                                type="button"
                                                className="btn btn-outline-primary btn-sm"
                                                disabled={
                                                    openingAttachmentId !== null
                                                }
                                                onClick={() =>
                                                    void handleAttachmentAction(
                                                        attachment,
                                                        "view"
                                                    )
                                                }
                                            >
                                                {openingAttachmentId === attachment.id
                                                    ? "Opening..."
                                                    : "View"}
                                            </button>

                                            <button
                                                type="button"
                                                className="btn btn-primary btn-sm"
                                                disabled={
                                                    openingAttachmentId !== null
                                                }
                                                onClick={() =>
                                                    void handleAttachmentAction(
                                                        attachment,
                                                        "download"
                                                    )
                                                }
                                            >
                                                {openingAttachmentId === attachment.id
                                                    ? "Please wait..."
                                                    : "Download"}
                                            </button>

                                        </div>
                                    </div>
                                ))}

                            </div>
                        ) : (
                            <p className="text-muted mt-3">
                                No documents uploaded for this task.
                            </p>
                        )}

                        {/* ADD DOCUMENTS - UPDATE PERMISSION */}

                        {canUpdate && (
                            <>
                                <hr />

                                <h5 className="mb-3">
                                    <i className="bi bi-cloud-upload me-2" />
                                    Add Documents
                                </h5>

                                {/* SELECTED FILES */}

                                {selectedFiles.length > 0 && (
                                    <div className="mb-3">
                                        <strong>Selected Documents</strong>

                                        {selectedFiles.map((file, index) => (
                                            <div
                                                key={`${file.name}-${index}`}
                                                className="border rounded p-2 mt-2 d-flex justify-content-between align-items-center gap-2"
                                            >
                                                <div className="text-break">
                                                    <i className="bi bi-paperclip me-2" />
                                                    {file.name}

                                                    <small className="text-muted d-block">
                                                        {formatFileSize(file.size)}
                                                    </small>
                                                </div>

                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-outline-danger"
                                                    title="Remove selected document"
                                                    disabled={uploadingAttachments}
                                                    onClick={() =>
                                                        removeSelectedFile(index)
                                                    }
                                                >
                                                    <i className="bi bi-x-lg" />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                <input
                                    type="file"
                                    className="form-control"
                                    multiple
                                    accept=".jpg,.jpeg,.png,.pdf"
                                    disabled={
                                        uploadingAttachments ||
                                        availableSlots <= 0
                                    }
                                    onChange={handleFileSelection}
                                />

                                <small className="text-muted d-block mt-2">
                                    Maximum {MAX_ATTACHMENTS} documents per task.
                                </small>

                                <small className="text-muted d-block">
                                    Available slots: {Math.max(0, availableSlots)}
                                </small>

                                {selectedFiles.length > 0 && (
                                    <button
                                        type="button"
                                        className="btn btn-success mt-3"
                                        disabled={uploadingAttachments}
                                        onClick={() =>
                                            void handleUploadAttachments()
                                        }
                                    >
                                        {uploadingAttachments ? (
                                            <>
                                                <span className="spinner-border spinner-border-sm me-2" />
                                                Uploading...
                                            </>
                                        ) : (
                                            <>
                                                <i className="bi bi-cloud-upload me-2" />
                                                Upload Documents
                                            </>
                                        )}
                                    </button>
                                )}
                            </>
                        )}

                    </div>

                    <hr />

                    {/* SUBTASKS */}

                    <div className="mt-4">

                        <h3>Subtasks</h3>

                        {totalSubtasks > 0 ? (
                            <>

                                {/* PROGRESS */}

                                <div className="d-flex justify-content-between mb-2">
                                    <strong>
                                        Progress: {completedSubtasks}/
                                        {totalSubtasks} Completed
                                    </strong>

                                    <strong>
                                        {progressPercentage}%
                                    </strong>
                                </div>

                                <div
                                    className="progress mb-3"
                                    style={{ height: "10px" }}
                                >
                                    <div
                                        className="progress-bar"
                                        role="progressbar"
                                        style={{
                                            width: `${progressPercentage}%`,
                                        }}
                                        aria-valuenow={progressPercentage}
                                        aria-valuemin={0}
                                        aria-valuemax={100}
                                    />
                                </div>

                                {/* SUBTASK LIST */}

                                {subtasks
                                    .slice()
                                    .sort(
                                        (a, b) =>
                                            (a.sort_order || 0) -
                                            (b.sort_order || 0)
                                    )
                                    .map((subtask, index) => {
                                        const isUpdating =
                                            updatingSubtaskId === subtask.id;

                                        return (
                                            <div
                                                key={subtask.id}
                                                className="border rounded p-3 mb-2"
                                            >
                                                <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">

                                                    <strong>
                                                        {index + 1}.{" "}
                                                        {subtask.title}
                                                    </strong>

                                                    <div className="d-flex gap-2 flex-wrap align-items-center">

                                                        <span className="badge bg-secondary">
                                                            {subtask.priority || "Medium"}
                                                        </span>

                                                        {canUpdate ? (
                                                            <select
                                                                className="form-select form-select-sm"
                                                                style={{ width: "155px" }}
                                                                value={subtask.status || "To Do"}
                                                                disabled={
                                                                    updatingSubtaskId !== null ||
                                                                    updatingTaskStatus
                                                                }
                                                                onChange={(e) =>
                                                                    void handleSubtaskStatusChange(
                                                                        subtask.id,
                                                                        e.target.value as TaskStatus
                                                                    )
                                                                }
                                                            >
                                                                {TASK_STATUSES.map((status) => (
                                                                    <option key={status} value={status}>
                                                                        {status}
                                                                    </option>
                                                                ))}
                                                            </select>
                                                        ) : (
                                                            <span className="badge bg-secondary">
                                                                {subtask.status || "To Do"}
                                                            </span>
                                                        )}

                                                        {isUpdating && (
                                                            <small>
                                                                Saving...
                                                            </small>
                                                        )}

                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}

                            </>
                        ) : (
                            <p className="text-muted">
                                No subtasks available.
                            </p>
                        )}

                    </div>

                </div>
            </div>
        </div>
    );
}
