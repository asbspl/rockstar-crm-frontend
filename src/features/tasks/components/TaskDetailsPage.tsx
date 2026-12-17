
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { getTaskById } from "../api/tasks.api";
import type { Task } from "../types/tasks.types";
import "../styles/tasks-common.css";

export default function TaskDetailsPage() {
    const { taskId } = useParams<{ taskId: string }>();
    const navigate = useNavigate();

    const [task, setTask] = useState<Task | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        const loadTask = async () => {
            try {
                setLoading(true);
                setError("");

                const id = Number(taskId);

                if (!Number.isInteger(id) || id <= 0) {
                    throw new Error("Invalid task ID.");
                }

                const response = await getTaskById(id);
                setTask(response);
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

        void loadTask();
    }, [taskId]);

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
                <button
                    type="button"
                    onClick={() => navigate("/tasks")}
                >
                    Back to My Tasks
                </button>

                <div className="my-tasks-error" role="alert">
                    {error || "Task not found."}
                </div>
            </div>
        );
    }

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
                    onClick={() => navigate("/tasks")}
                >
                    Back to My Tasks
                </button>
            </div>

            <div className="my-tasks-list-container">
                <div className="my-tasks-list-header">
                    <h2>{task.title}</h2>
                </div>

                <div style={{ padding: "20px" }}>
                    <h3>Description</h3>
                    <p>{task.description || "No description available."}</p>

                    <hr />

                    <p>
                        <strong>Priority: </strong>
                        {task.priority}
                    </p>

                    <p>
                        <strong>Status: </strong>
                        {task.status}
                    </p>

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
                </div>
            </div>
        </div>
    );
}
