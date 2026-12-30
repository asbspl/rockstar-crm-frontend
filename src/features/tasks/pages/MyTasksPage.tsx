
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getMyTasks, deleteTask } from "../api/tasks.api";
import { usePermissions } from "../../../hooks/usePermissions";
import ConfirmDialog from "../../../components/common/ConfirmDialog/ConfirmDialog";

import type {
    Task,
    TaskFilters,
    TaskPriority,
    TaskStatus,
} from "../types/tasks.types";
import "../styles/tasks-common.css";


export default function MyTasksPage() {

    const [deletingTaskId, setDeletingTaskId] = useState<number | null>(null);
    const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);

    const navigate = useNavigate();
    const { hasPermission } = usePermissions(undefined, true);
    const [tasks, setTasks] = useState<Task[]>([]);
    const [currentPage, setCurrentPage] = useState(1);
const ITEMS_PER_PAGE = 10;
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [search, setSearch] = useState("");
    const [status, setStatus] = useState<TaskStatus | "">("");
    const [priority, setPriority] = useState<TaskPriority | "">("");
    const normalizeStatus = (value: unknown): string => {
    return String(value ?? "")
        .trim()
        .toLowerCase()
        .replace(/[_-]+/g, " ")
        .replace(/\s+/g, " ");
};

    const loadTasks = useCallback(async () => {
        try {
            setLoading(true);
            setError("");

            const filters: TaskFilters = {
                search: search.trim() || undefined,
                status: status || undefined,
                priority: priority || undefined,
            };

            const response = await getMyTasks(filters);
            setTasks(Array.isArray(response) ? response : []);
        } catch (err: any) {
            setError(
                err?.response?.data?.message ||
                err?.message ||
                "Unable to load tasks."
            );
        } finally {
            setLoading(false);
        }
    }, [search, status, priority]);

    useEffect(() => {
        const timeout = window.setTimeout(() => {
            void loadTasks();
        }, 300);

        return () => window.clearTimeout(timeout);
    }, [loadTasks]);

    // Reset pagination when filters change
useEffect(() => {
    setCurrentPage(1);
}, [search, status, priority]);


const taskCounts = useMemo(() => {
    return {
        total: tasks.length,
        pending: tasks.filter(
            (task) => normalizeStatus(task.status) === "to do"
        ).length,
        inProgress: tasks.filter(
            (task) => normalizeStatus(task.status) === "in progress"
        ).length,
        completed: tasks.filter(
            (task) => normalizeStatus(task.status) === "completed"
        ).length,
    };
}, [tasks]);

const totalPages = Math.ceil(tasks.length / ITEMS_PER_PAGE);

const paginatedTasks = tasks.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
);

// Adjust current page when tasks are deleted or filtered
useEffect(() => {
    if (currentPage > totalPages && currentPage > 1) {
        setCurrentPage(totalPages);
    }
}, [currentPage, totalPages]);

const startItem =
    tasks.length === 0
        ? 0
        : (currentPage - 1) * ITEMS_PER_PAGE + 1;

const endItem = Math.min(
    currentPage * ITEMS_PER_PAGE,
    tasks.length
);

const goToPage = (page: number) => {
    setCurrentPage(Math.max(1, Math.min(page, totalPages)));
};

const isOverdue = (task: Task) => {
    const taskStatus = normalizeStatus(task.status);

    if (
        !task.due_date ||
        taskStatus === "completed" ||
        taskStatus === "cancelled"
    ) {
        return false;
    }

    const dueDate = new Date(task.due_date);

    if (Number.isNaN(dueDate.getTime())) {
        return false;
    }

    return dueDate.getTime() < Date.now();
};

    const formatDate = (date?: string | null) => {
        if (!date) return "No due date";

        const parsedDate = new Date(date);

        if (Number.isNaN(parsedDate.getTime())) {
            return "Invalid date";
        }

        return parsedDate.toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
        });
    };
const getStatusClass = (taskStatus: TaskStatus) => {
    switch (normalizeStatus(taskStatus)) {
        case "to do":
            return "status-todo";

        case "in progress":
            return "status-progress";

        case "completed":
            return "status-completed";

        case "cancelled":
            return "status-cancelled";

        case "on hold":
            return "status-hold";

        default:
            return "";
    }
};

    const getPriorityClass = (taskPriority: TaskPriority) => {
        switch (taskPriority) {
            case "Low":
                return "priority-low";
            case "Medium":
                return "priority-medium";
            case "High":
                return "priority-high";
            case "Urgent":
                return "priority-urgent";
            default:
                return "";
        }
    };
const handleDeleteTask = async (taskId: number) => {
    if (deletingTaskId !== null) return;

    try {
        setDeletingTaskId(taskId);
        setError("");

        await deleteTask(taskId);

        setTasks((previousTasks) =>
            previousTasks.filter(
                (task) => Number(task.id) !== Number(taskId)
            )
        );

        setTaskToDelete(null);
    } catch (err: any) {
        setError(
            err?.response?.data?.message ||
            err?.message ||
            "Unable to delete task."
        );
    } finally {
        setDeletingTaskId(null);
    }
};
    const openCreateTask = () => {
        navigate("/tasks/create");
    };

    const clearFilters = () => {
        setSearch("");
        setStatus("");
        setPriority("");
    };

    return (
        <div className="my-tasks-page">
            <div className="my-tasks-header">
                <div>
                    <h1>My Tasks</h1>
                    <p>View and manage tasks assigned to you.</p>
                </div>

                {hasPermission("tasks.create") && (
                    <button
                        type="button"
                        className="my-tasks-create-btn"
                        onClick={openCreateTask}
                    >
                        <span className="bi bi-plus-lg" />
                        Create Task
                    </button>
                )}
            </div>

            <div className="my-tasks-stats">
                <div className="my-task-stat-card">
                    <span className="my-task-stat-icon total">
                        <i className="bi bi-list-task" />
                    </span>
                    <div>
                        <span>Total Tasks</span>
                        <strong>{taskCounts.total}</strong>
                    </div>
                </div>

                <div className="my-task-stat-card">
                    <span className="my-task-stat-icon pending">
                        <i className="bi bi-hourglass-split" />
                    </span>
                    <div>
                        <span>To Do</span>
                        <strong>{taskCounts.pending}</strong>
                    </div>
                </div>

                <div className="my-task-stat-card">
                    <span className="my-task-stat-icon progress">
                        <i className="bi bi-arrow-repeat" />
                    </span>
                    <div>
                        <span>In Progress</span>
                        <strong>{taskCounts.inProgress}</strong>
                    </div>
                </div>

                <div className="my-task-stat-card">
                    <span className="my-task-stat-icon completed">
                        <i className="bi bi-check-circle" />
                    </span>
                    <div>
                        <span>Completed</span>
                        <strong>{taskCounts.completed}</strong>
                    </div>
                </div>
            </div>

            <div className="my-tasks-filters">
                <div className="my-tasks-search">
                    <i className="bi bi-search" />
                    <input
                        type="search"
                        placeholder="Search tasks..."
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                    />
                </div>

                <select
                    value={status}
                    onChange={(event) =>
                        setStatus(event.target.value as TaskStatus | "")
                    }
                    aria-label="Filter by status"
                >
                    <option value="">All Statuses</option>
                    <option value="To Do">To Do</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                    <option value="Cancelled">Cancelled</option>
                    <option value="On Hold">On Hold</option>
                </select>

                <select
                    value={priority}
                    onChange={(event) =>
                        setPriority(event.target.value as TaskPriority | "")
                    }
                    aria-label="Filter by priority"
                >
                    <option value="">All Priorities</option>
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Urgent">Urgent</option>
                </select>

                <button
                    type="button"
                    className="my-tasks-clear-btn"
                    onClick={clearFilters}
                >
                    Clear Filters
                </button>
            </div>

            {error && (
                <div className="my-tasks-error" role="alert">
                    {error}
                    <button
                        type="button"
                        onClick={() => void loadTasks()}
                    >
                        Retry
                    </button>
                </div>
            )}

            <div className="my-tasks-list-container">
                <div className="my-tasks-list-header">
                    <h2>Task List</h2>
                    <span>{tasks.length} Tasks</span>
                </div>

                {loading ? (
                    <div className="my-tasks-loading">
                        <span className="spinner-border spinner-border-sm" />
                        {" "}Loading tasks...
                    </div>
                ) : tasks.length === 0 ? (
                    <div className="my-tasks-empty">
                        <i className="bi bi-clipboard-check" />
                        <h3>No Tasks Found</h3>
                        <p>
                            No tasks match your current filters.
                        </p>
                        <button
                            type="button"
                            onClick={clearFilters}
                        >
                            Clear Filters
                        </button>
                    </div>
                ) : (
                    <div className="my-tasks-table-wrapper">
                        <table className="my-tasks-table">
                            <thead>
                                <tr>
                                    <th>Task</th>
                                    <th>Priority</th>
                                    <th>Status</th>
                                    <th>Due Date</th>
                                    <th>Assigned To</th>
                                    <th>Action</th>
                                </tr>
                            </thead>

                            <tbody>
                                {paginatedTasks.map((task) => (
                                    <tr key={task.id}>
                                        <td>
                                            <div className="my-task-title">
                                                <strong>{task.title}</strong>
                                                {task.description && (
                                                    <small>
                                                        <strong>Notes:</strong> {task.description}
                                                    </small>
                                                )}
                                            </div>
                                        </td>

                                        <td>
                                            <span
                                                className={`my-task-badge ${getPriorityClass(task.priority)}`}
                                            >
                                                {task.priority}
                                            </span>
                                        </td>

                                        <td>
                                            <span
                                                className={`my-task-badge ${getStatusClass(task.status)}`}
                                            >
                                                {task.status}
                                            </span>
                                        </td>

                                        <td>
                                            <span className={
                                                isOverdue(task)
                                                    ? "my-task-overdue"
                                                    : ""
                                            }>
                                                {formatDate(task.due_date)}
                                            </span>

                                            {isOverdue(task) && (
                                                <small className="my-task-overdue-label">
                                                    Overdue
                                                </small>
                                            )}
                                        </td>

                                        <td>
                                            {task.assignees?.length
                                                ? task.assignees
                                                    .map((assignee) => assignee.employee_name)
                                                    .filter(Boolean)
                                                    .join(", ") || "Unassigned"
                                                : "Unassigned"}
                                        </td>
                                        <td>
                                            <div className="my-task-actions">

                                                {/* VIEW BUTTON */}
                                   {hasPermission("tasks.read") && (
    <button
        type="button"
        className="my-task-edit-btn"
        onClick={() => navigate(`/tasks/${task.id}`)}
    >
        <i className="bi bi-eye" />
        View
    </button>
)}

                                                {/* EDIT BUTTON */}
                                                {(hasPermission("tasks.update") ||
                                                    hasPermission("tasks.update_assigned")) && (
                                                        <button
                                                            type="button"
                                                            className="my-task-edit-btn"
                                                            onClick={() => navigate(`/tasks/${task.id}/edit`)}
                                                        >
                                                            <i className="bi bi-pencil-square" />
                                                            Edit
                                                        </button>
                                                    )}

                                                {/* DELETE BUTTON */}
                                                {hasPermission("tasks.delete") && (
                                                    <button
                                                        type="button"
                                                        className="my-task-delete-btn"
                                                        disabled={deletingTaskId === task.id}
                                                        onClick={() => setTaskToDelete(task)}
                                                    >
                                                        <i className="bi bi-trash" />
                                                        Delete
                                                    </button>
                                                )}

                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
            {!loading && tasks.length > 0 && (
    <div className="team-tasks-pagination">
        <div className="team-tasks-pagination-info">
            Showing {startItem}–{endItem} of {tasks.length} tasks
        </div>

        <div className="team-tasks-pagination-controls">
            <button
                type="button"
                className="team-tasks-page-btn"
                disabled={currentPage === 1}
                onClick={() => goToPage(currentPage - 1)}
            >
                Previous
            </button>

            {Array.from({ length: totalPages }, (_, index) => index + 1).map(
                (page) => (
                    <button
                        key={page}
                        type="button"
                        className={`team-tasks-page-btn ${
                            currentPage === page ? "active" : ""
                        }`}
                        onClick={() => goToPage(page)}
                    >
                        {page}
                    </button>
                )
            )}

            <button
                type="button"
                className="team-tasks-page-btn"
                disabled={currentPage === totalPages}
                onClick={() => goToPage(currentPage + 1)}
            >
                Next
            </button>
        </div>
    </div>
)}
            <ConfirmDialog
                open={taskToDelete !== null}
                title="Delete Task?"
                message="Are you sure you want to delete this task?"
                itemName={taskToDelete?.title || ""}
                confirmText="Confirm"
                loading={deletingTaskId !== null}
                onConfirm={() => {
                    if (taskToDelete) {
                        void handleDeleteTask(taskToDelete.id);
                    }
                }}
                onCancel={() => {
                    if (deletingTaskId === null) {
                        setTaskToDelete(null);
                    }
                }}
            />
        </div>
    );
}
