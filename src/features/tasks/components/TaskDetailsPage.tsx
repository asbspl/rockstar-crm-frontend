
import { useEffect, useState } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import {
    getTaskById,
    updateTaskStatus,
    updateTaskSubtask,
} from "../api/tasks.api";
import type { Task, TaskStatus } from "../types/tasks.types";
import "../styles/tasks-common.css";

const TASK_STATUSES: TaskStatus[] = [
    "To Do",
    "In Progress",
    "Completed",
    "Cancelled",
    "On Hold",
];

export default function TaskDetailsPage() {
    const { taskId } = useParams<{ taskId: string }>();
    const navigate = useNavigate();
    const location = useLocation();

const backPath =
    location.state?.from === "team"
        ? "/tasks/team"
        : "/tasks";

const backLabel =
    location.state?.from === "team"
        ? "Back to Team Tasks"
        : "Back to My Tasks";

    const [task, setTask] = useState<Task | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [actionError, setActionError] = useState("");
    const [updatingTaskStatus, setUpdatingTaskStatus] = useState(false);
    const [updatingSubtaskId, setUpdatingSubtaskId] = useState<number | null>(null);

    const loadTask = async () => {
        const id = Number(taskId);

        if (!Number.isInteger(id) || id <= 0) {
            throw new Error("Invalid task ID.");
        }

        const response = await getTaskById(id);
        setTask(response);
    };

    useEffect(() => {
        const load = async () => {
            try {
                setLoading(true);
                setError("");
                await loadTask();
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

    const handleTaskStatusChange = async (status: TaskStatus) => {
        if (!task) return;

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

    const handleSubtaskStatusChange = async (
        subtaskId: number,
        status: TaskStatus
    ) => {
        if (!task) return;

        const subtask = task.subtasks?.find((item) => item.id === subtaskId);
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

    const formatDate = (date?: string | null) => {
        if (!date) return "No due date";

        const parsed = new Date(date);

        if (Number.isNaN(parsed.getTime())) {
            return "Invalid date";
        }

        return parsed.toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
        });
    };

    if (loading) {
        return (
            <div className="my-tasks-loading">
                <span className="spinner-border spinner-border-sm" />
                {" "}Loading task details...
            </div>
        );
    }

    if (error || !task) {
        return (
            <div className="my-tasks-page">
<button type="button" onClick={() => navigate(backPath)}>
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
            ? Math.round((completedSubtasks / totalSubtasks) * 100)
            : 0;

    return (
        <div className="my-tasks-page">
            <div className="my-tasks-header">
                <div>
                    <h1>Task Details</h1>
                    <p>View task information and assignment details.</p>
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
                    {actionError && (
                        <div className="alert alert-danger" role="alert">
                            {actionError}
                        </div>
                    )}

                    <h3>Description</h3>
                    <p>{task.description || "No description available."}</p>

                    <hr />

                    <p>
                        <strong>Priority: </strong>
                        {task.priority}
                    </p>

                    <div className="d-flex align-items-center gap-2 flex-wrap mb-3">
                        <strong>Task Status:</strong>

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

                        {updatingTaskStatus && <small>Saving...</small>}
                    </div>

                    <p>
                        <strong>Due Date: </strong>
                        {formatDate(task.due_date)}
                    </p>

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

                    <div className="mt-4">
                        <h3>Subtasks</h3>

                        {totalSubtasks > 0 ? (
                            <>
                                <div className="d-flex justify-content-between mb-2">
                                    <strong>
                                        Progress: {completedSubtasks}/{totalSubtasks} Completed
                                    </strong>
                                    <strong>{progressPercentage}%</strong>
                                </div>

                                <div
                                    className="progress mb-3"
                                    style={{ height: "10px" }}
                                >
                                    <div
                                        className="progress-bar"
                                        role="progressbar"
                                        style={{ width: `${progressPercentage}%` }}
                                        aria-valuenow={progressPercentage}
                                        aria-valuemin={0}
                                        aria-valuemax={100}
                                    />
                                </div>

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
                                                        {index + 1}. {subtask.title}
                                                    </strong>

                                                    <div className="d-flex gap-2 flex-wrap align-items-center">
                                                        <span className="badge bg-secondary">
                                                            {subtask.priority || "Medium"}
                                                        </span>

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
                                                                <option
                                                                    key={status}
                                                                    value={status}
                                                                >
                                                                    {status}
                                                                </option>
                                                            ))}
                                                        </select>

                                                        {isUpdating && (
                                                            <small>Saving...</small>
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
