
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
    createTask,
    getTaskById,
    updateTask,
} from "../api/tasks.api";
import { usePermissions } from "../../../hooks/usePermissions";

import type {
    CreateTaskPayload,
    TaskPriority,
    TaskVisibility,
} from "../types/tasks.types";

import "../styles/tasks-common.css";

export default function CreateTaskPage() {
    const navigate = useNavigate();
    const { taskId } = useParams();

    const isEditMode = Boolean(taskId);
    const numericTaskId = Number(taskId);

    const { hasPermission } = usePermissions();

    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [priority, setPriority] = useState<TaskPriority>("Medium");
    const [visibility, setVisibility] = useState<TaskVisibility>("Team");
    const [startDate, setStartDate] = useState("");
    const [dueDate, setDueDate] = useState("");
    const [assigneeIds, setAssigneeIds] = useState("");

    const [submitting, setSubmitting] = useState(false);
    const [loading, setLoading] = useState(isEditMode);
    const [error, setError] = useState("");

    const canCreate = hasPermission("tasks.create");
    const canUpdate = hasPermission("tasks.update");

    useEffect(() => {
        if (!isEditMode) {
            setLoading(false);
            return;
        }

        if (!Number.isInteger(numericTaskId) || numericTaskId <= 0) {
            setError("Invalid task ID.");
            setLoading(false);
            return;
        }

        const loadTask = async () => {
            try {
                setLoading(true);
                setError("");

                const task = await getTaskById(numericTaskId);

                setTitle(task.title || "");
                setDescription(task.description || "");
                setPriority(task.priority || "Medium");
                setVisibility(task.visibility || "Team");

                setStartDate(task.start_date?.slice(0, 10) || "");
                setDueDate(task.due_date?.slice(0, 10) || "");

                setAssigneeIds(
                    task.assignees
                        ?.filter((assignee) => assignee.is_active !== false)
                        .map((assignee) => String(assignee.employee_id))
                        .join(", ") || ""
                );
            } catch (err: any) {
                setError(
                    err?.response?.data?.message ||
                    err?.message ||
                    "Unable to load task."
                );
            } finally {
                setLoading(false);
            }
        };

        void loadTask();
    }, [isEditMode, numericTaskId]);

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setError("");

        if (!title.trim()) {
            setError("Task title is required.");
            return;
        }

        const parsedAssigneeIds = [
            ...new Set(
                assigneeIds
                    .split(",")
                    .map((id) => Number(id.trim()))
                    .filter((id) => Number.isInteger(id) && id > 0)
            ),
        ];

        const payload: CreateTaskPayload = {
            title: title.trim(),
            description: description.trim() || undefined,
            priority,
            visibility,
            start_date: startDate || null,
            due_date: dueDate || null,
            assignee_ids: parsedAssigneeIds,
        };

        try {
            setSubmitting(true);

            if (isEditMode) {
                await updateTask(numericTaskId, payload);
            } else {
                await createTask(payload);
            }

            navigate("/tasks", { replace: true });
        } catch (err: any) {
            setError(
                err?.response?.data?.message ||
                err?.message ||
                `Unable to ${isEditMode ? "update" : "create"} task.`
            );
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) {
        return (
            <div className="my-tasks-page">
                <p>Loading task...</p>
            </div>
        );
    }

    if (isEditMode && !canUpdate) {
        return (
            <div className="my-tasks-page">
                <h2>You do not have permission to edit tasks.</h2>
            </div>
        );
    }

    if (!isEditMode && !canCreate) {
        return (
            <div className="my-tasks-page">
                <h2>You do not have permission to create tasks.</h2>
            </div>
        );
    }

    return (
        <div className="my-tasks-page">
            <div className="my-tasks-header">
                <div>
                    <h1>{isEditMode ? "Edit Task" : "Create Task"}</h1>
                    <p>
                        {isEditMode
                            ? "Update task details."
                            : "Create and assign a new task."}
                    </p>
                </div>
            </div>

            {error && (
                <div className="alert alert-danger" role="alert">
                    {error}
                </div>
            )}

            <form onSubmit={handleSubmit}>
                <div className="mb-3">
                    <label htmlFor="task-title">Task Title *</label>
                    <input
                        id="task-title"
                        type="text"
                        className="form-control"
                        value={title}
                        onChange={(event) => setTitle(event.target.value)}
                        maxLength={250}
                        required
                    />
                </div>

                <div className="mb-3">
                    <label htmlFor="task-description">Description</label>
                    <textarea
                        id="task-description"
                        className="form-control"
                        value={description}
                        onChange={(event) => setDescription(event.target.value)}
                        rows={4}
                    />
                </div>

                <div className="mb-3">
                    <label htmlFor="task-priority">Priority</label>
                    <select
                        id="task-priority"
                        className="form-select"
                        value={priority}
                        onChange={(event) =>
                            setPriority(event.target.value as TaskPriority)
                        }
                    >
                        <option value="Low">Low</option>
                        <option value="Medium">Medium</option>
                        <option value="High">High</option>
                        <option value="Urgent">Urgent</option>
                    </select>
                </div>

                <div className="mb-3">
                    <label htmlFor="task-visibility">Visibility</label>
                    <select
                        id="task-visibility"
                        className="form-select"
                        value={visibility}
                        onChange={(event) =>
                            setVisibility(event.target.value as TaskVisibility)
                        }
                    >
                        <option value="Team">Team</option>
                        <option value="Private">Private</option>
                    </select>
                </div>

                <div className="mb-3">
                    <label htmlFor="task-start-date">Start Date</label>
                    <input
                        id="task-start-date"
                        type="date"
                        className="form-control"
                        value={startDate}
                        onChange={(event) => setStartDate(event.target.value)}
                    />
                </div>

                <div className="mb-3">
                    <label htmlFor="task-due-date">Due Date</label>
                    <input
                        id="task-due-date"
                        type="date"
                        className="form-control"
                        value={dueDate}
                        onChange={(event) => setDueDate(event.target.value)}
                    />
                </div>

                <div className="mb-3">
                    <label htmlFor="task-assignees">
                        Assignee Employee IDs
                    </label>
                    <input
                        id="task-assignees"
                        type="text"
                        className="form-control"
                        placeholder="Example: 12, 15, 20"
                        value={assigneeIds}
                        onChange={(event) => setAssigneeIds(event.target.value)}
                    />
                    <small>
                        Enter employee IDs separated by commas.
                        Leave blank if unassigned.
                    </small>
                </div>

                <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={submitting}
                >
                    {submitting
                        ? (isEditMode ? "Updating..." : "Creating...")
                        : (isEditMode ? "Update Task" : "Create Task")}
                </button>

                <button
                    type="button"
                    className="btn btn-secondary ms-2"
                    onClick={() => navigate("/tasks")}
                    disabled={submitting}
                >
                    Cancel
                </button>
            </form>
        </div>
    );
}
