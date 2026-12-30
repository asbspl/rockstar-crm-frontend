
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getTeamTasks, deleteTask } from "../api/tasks.api";
import { usePermissions } from "../../../hooks/usePermissions";
import ConfirmDialog from "../../../components/common/ConfirmDialog/ConfirmDialog";

import type {
    Task,
    TaskFilters,
    TaskPriority,
    TaskStatus,
} from "../types/tasks.types";
import "../styles/tasks-common.css";


export default function TeamTasksPage() {
    const navigate = useNavigate();
    const { hasPermission, hasAnyPermission } = usePermissions(undefined, true);

    const [tasks, setTasks] = useState<Task[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [deletingTaskId, setDeletingTaskId] = useState<number | null>(null);

    const [search, setSearch] = useState("");
    const [status, setStatus] = useState<TaskStatus | "">("");
    const [priority, setPriority] = useState<TaskPriority | "">("");
    const [employeeId, setEmployeeId] = useState("");
    const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);
    // Pagination
const [currentPage, setCurrentPage] = useState(1);
const ITEMS_PER_PAGE = 10;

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

        const response = await getTeamTasks(filters);

        setTasks(Array.isArray(response) ? response : []);

    } catch (err: any) {
        setError(
            err?.response?.data?.message ||
            err?.message ||
            "Unable to load team tasks."
        );
    } finally {
        setLoading(false);
    }
}, [search, status, priority]);

    const handleDeleteTask = async (taskId: number) => {
        if (deletingTaskId !== null) return;

        try {
            setDeletingTaskId(taskId);
            setError("");

            await deleteTask(taskId);

            // Remove deleted task from UI
            setTasks((previousTasks) =>
                previousTasks.filter(
                    (task) => Number(task.id) !== Number(taskId)
                )
            );

            setTaskToDelete(null);

        } catch (err: any) {
            console.error("TEAM TASK DELETE ERROR:", err);

            setError(
                err?.response?.data?.message ||
                err?.message ||
                "Unable to delete team task."
            );
        } finally {
            setDeletingTaskId(null);
        }
    };

    useEffect(() => {
        const timeout = window.setTimeout(() => {
            void loadTasks();
        }, 300);

        return () => window.clearTimeout(timeout);
    }, [loadTasks]);

    const employees = useMemo(() => {
        const employeeMap = new Map<number, string>();

        tasks.forEach((task) => {
            (task.assignees || []).forEach((assignee) => {
                if (assignee.employee_id) {
                    employeeMap.set(
                        assignee.employee_id,
                        assignee.employee_name ||
                        `Employee ${assignee.employee_id}`
                    );
                }
            });
        });

        return Array.from(employeeMap.entries())
            .map(([id, name]) => ({ id, name }))
            .sort((a, b) => a.name.localeCompare(b.name));
    }, [tasks]);

    const filteredTasks = useMemo(() => {
        if (!employeeId) return tasks;

        return tasks.filter((task) =>
            task.assignees?.some(
                (assignee) =>
                    String(assignee.employee_id) === employeeId
            )
        );
    }, [tasks, employeeId]);

    // Pagination Calculation
const totalPages = Math.ceil(
    filteredTasks.length / ITEMS_PER_PAGE
);

const paginatedTasks = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;

    return filteredTasks.slice(
        startIndex,
        startIndex + ITEMS_PER_PAGE
    );
}, [filteredTasks, currentPage]);

const startItem = filteredTasks.length
    ? (currentPage - 1) * ITEMS_PER_PAGE + 1
    : 0;

const endItem = Math.min(
    currentPage * ITEMS_PER_PAGE,
    filteredTasks.length
);

useEffect(() => {
    if (currentPage > totalPages && currentPage > 1) {
        setCurrentPage(totalPages);
    }
}, [currentPage, totalPages]);

const goToPage = (page: number) => {
    setCurrentPage(Math.max(1, Math.min(page, totalPages)));
};

const stats = useMemo(() => {
    const getCount = (expectedStatus: string) => {
        return filteredTasks.filter((task) => {
            const actualStatus = normalizeStatus(task.status);

            return actualStatus === normalizeStatus(expectedStatus);
        }).length;
    };

    return {
        total: filteredTasks.length,
        pending: getCount("To Do"),
        inProgress: getCount("In Progress"),
        completed: getCount("Completed"),
        overdue: filteredTasks.filter((task) => {
            const taskStatus = normalizeStatus(task.status);

            if (
                !task.due_date ||
                taskStatus === "completed" ||
                taskStatus === "cancelled"
            ) {
                return false;
            }

            return new Date(task.due_date).getTime() < Date.now();
        }).length,
    };
}, [filteredTasks]);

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
        if (!date) return "-";

        const parsedDate = new Date(date);

        if (Number.isNaN(parsedDate.getTime())) return "-";

        return parsedDate.toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
        });
    };

const getStatusClass = (value: TaskStatus) => {
    switch (normalizeStatus(value)) {
        case "to do":
            return "team-status-todo";

        case "in progress":
            return "team-status-progress";

        case "completed":
            return "team-status-completed";

        case "cancelled":
            return "team-status-cancelled";

        case "on hold":
            return "team-status-hold";

        default:
            return "";
    }
};

    const getPriorityClass = (value: TaskPriority) => {
        switch (value) {
            case "Low":
                return "team-priority-low";
            case "Medium":
                return "team-priority-medium";
            case "High":
                return "team-priority-high";
            case "Urgent":
                return "team-priority-urgent";
            default:
                return "";
        }
    };

const clearFilters = () => {
    setSearch("");
    setStatus("");
    setPriority("");
    setEmployeeId("");
    setCurrentPage(1);
};

    return (
        <div className="team-tasks-page">
            <div className="team-tasks-header">
                <div>
                    <h1>Team Tasks</h1>
                    <p>
                        Monitor and manage tasks assigned across your team.
                    </p>
                </div>

                {hasPermission("tasks.create") && <button
                    type="button"
                    className="team-tasks-create-btn"
                    onClick={() => navigate("/tasks/create")}
                >
                    <i className="bi bi-plus-lg" />
                    Create Task
                </button>}
            </div>

            <div className="team-tasks-stats">
                <div className="team-task-stat-card">
                    <span>Total Tasks</span>
                    <strong>{stats.total}</strong>
                </div>

                <div className="team-task-stat-card pending">
                    <span>To Do</span>
                    <strong>{stats.pending}</strong>
                </div>

                <div className="team-task-stat-card progress">
                    <span>In Progress</span>
                    <strong>{stats.inProgress}</strong>
                </div>

                <div className="team-task-stat-card completed">
                    <span>Completed</span>
                    <strong>{stats.completed}</strong>
                </div>

                <div className="team-task-stat-card overdue">
                    <span>Overdue</span>
                    <strong>{stats.overdue}</strong>
                </div>
            </div>

            <div className="team-tasks-filters">
                <div className="team-tasks-search">
                    <i className="bi bi-search" />
                    <input
                        type="search"
                        placeholder="Search tasks..."
                        value={search}
                        onChange={(event) => {
    setSearch(event.target.value);
    setCurrentPage(1);
}}
                    />
                </div>


                <select
                    aria-label="Filter by status"
                    value={status}
onChange={(event) => {
    setStatus(event.target.value as TaskStatus | "");
    setCurrentPage(1);
}}
                >
                    <option value="">All Statuses</option>
                    <option value="To Do">To Do</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                    <option value="Cancelled">Cancelled</option>
                    <option value="On Hold">On Hold</option>
                </select>

                <select
                    aria-label="Filter by priority"
                    value={priority}
onChange={(event) => {
    setPriority(event.target.value as TaskPriority | "");
    setCurrentPage(1);
}}
                >
                    <option value="">All Priorities</option>
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Urgent">Urgent</option>
                </select>

                <select
                    aria-label="Filter by employee"
                    value={employeeId}
onChange={(event) => {
    setEmployeeId(event.target.value);
    setCurrentPage(1);
}}
                >
                    <option value="">All Employees</option>

                    {employees.map((employee) => (
                        <option
                            key={employee.id}
                            value={employee.id}
                        >
                            {employee.name}
                        </option>
                    ))}
                </select>

                <button
                    type="button"
                    className="team-tasks-clear-btn"
                    onClick={clearFilters}
                >
                    Clear Filters
                </button>
            </div>

            {error && (
                <div className="team-tasks-error" role="alert">
                    {error}
                    <button
                        type="button"
                        onClick={() => void loadTasks()}
                    >
                        Retry
                    </button>
                </div>
            )}

            <div className="team-tasks-content">
                <div className="team-tasks-list-header">
                    <h2>Team Task List</h2>
                    <span>{filteredTasks.length} Tasks</span>
                </div>

                {loading ? (
                    <div className="team-tasks-loading">
                        <span className="spinner-border spinner-border-sm" />
                        {" "}Loading team tasks...
                    </div>
                ) : filteredTasks.length === 0 ? (
                    <div className="team-tasks-empty">
                        <i className="bi bi-people" />
                        <h3>No Team Tasks Found</h3>
                        <p>
                            No tasks match the selected filters.
                        </p>

                        <button
                            type="button"
                            onClick={clearFilters}
                        >
                            Clear Filters
                        </button>
                    </div>
                ) : (
                    <div className="team-tasks-table-wrapper">
                        <table className="team-tasks-table">
                            <thead>
                                <tr>
                                    <th>Task</th>
                                    <th>Assigned By</th>
                                    <th>Assigned To</th>
                                    <th>Priority</th>
                                    <th>Status</th>
                                    <th>Due Date</th>
                                    <th>Action</th>
                                </tr>
                            </thead>

                            <tbody>
                                   {paginatedTasks.map((task) => (
                                    <tr key={task.id}>
                                        <td>
                                            <div className="team-task-title">
                                                <strong>{task.title}</strong>

                                                {task.description && (
                                                    <small>
                                                        {task.description}
                                                    </small>
                                                )}
                                            </div>
                                        </td>


                                        {/* ASSIGNED BY */}
                                        <td>
                                            {task.assignees?.length
                                                ? Array.from(
                                                    new Set(
                                                        task.assignees.map(
                                                            (assignee) =>
                                                                assignee.assigned_by_name ||
                                                                task.creator_name ||
                                                                "Unknown"
                                                        )
                                                    )
                                                ).join(", ")
                                                : task.creator_name || "—"}
                                        </td>

                                        {/* ASSIGNED TO */}
                                        <td>
                                            {task.assignees?.length
                                                ? task.assignees
                                                    .map(
                                                        (assignee) =>
                                                            assignee.employee_name ||
                                                            `Employee ${assignee.employee_id}`
                                                    )
                                                    .join(", ")
                                                : "Unassigned"}
                                        </td>


                                        <td>
                                            <span
                                                className={`team-task-badge ${getPriorityClass(task.priority)}`}
                                            >
                                                {task.priority}
                                            </span>
                                        </td>

                                        <td>
                                            <span
                                                className={`team-task-badge ${getStatusClass(task.status)}`}
                                            >
                                                {task.status}
                                            </span>
                                        </td>

                                        <td>
                                            <span
                                                className={
                                                    isOverdue(task)
                                                        ? "team-task-overdue"
                                                        : ""
                                                }
                                            >
                                                {formatDate(task.due_date)}
                                            </span>

                                            {isOverdue(task) && (
                                                <small className="team-task-overdue-label">
                                                    Overdue
                                                </small>
                                            )}
                                        </td>
                                        <td>
                                            <div className="my-task-actions">
                                                {hasPermission("tasks.read") && (
                                                    <button
                                                        type="button"
                                                        className="team-task-view-btn"
                                                        onClick={() =>
                                                            navigate(`/tasks/${task.id}`, {
                                                                state: { from: "team" },
                                                            })
                                                        }
                                                    >
                                                        <i className="bi bi-eye" />
                                                        View
                                                    </button>
                                                )}

                                                {hasAnyPermission([
                                                    "tasks.update",
                                                    "tasks.update_assigned"
                                                ]) && (
                                                        <button
                                                            type="button"
                                                            className="my-task-edit-btn"
                                                            onClick={() => navigate(`/tasks/${task.id}/edit`)}
                                                        >
                                                            <i className="bi bi-pencil-square" />
                                                            Edit
                                                        </button>
                                                    )}

                                                {hasPermission("tasks.delete") && (
                                                    <button
                                                        type="button"
                                                        className="my-task-delete-btn"
                                                        disabled={deletingTaskId === task.id}
                                                        onClick={() => setTaskToDelete(task)}
                                                    >
                                                        <i className="bi bi-trash" />
                                                        {deletingTaskId === task.id ? "Deleting..." : "Delete"}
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
                        {!loading && filteredTasks.length > ITEMS_PER_PAGE && (
                <div className="team-tasks-pagination">

                    <span className="team-tasks-pagination-info">
                        Showing {startItem} - {endItem} of {filteredTasks.length} tasks
                    </span>

                    <div className="team-tasks-pagination-buttons">

                        <button
                            type="button"
                            disabled={currentPage === 1}
                            onClick={() => goToPage(currentPage - 1)}
                        >
                            Previous
                        </button>

                        {Array.from(
                            { length: totalPages },
                            (_, index) => index + 1
                        ).map((page) => (
                            <button
                                type="button"
                                key={page}
                                className={currentPage === page ? "active" : ""}
                                onClick={() => goToPage(page)}
                            >
                                {page}
                            </button>
                        ))}

                        <button
                            type="button"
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
