
import { useCallback, useEffect, useMemo, useState } from "react";
import {
    getTaskDashboard,
    getTaskReportData,
} from "../api/tasks.api";
import { usePermissions } from "../../../hooks/usePermissions";

import type {
    Task,
    TaskDashboard,
    TaskEmployeeReport,
    TaskPriorityReport,
    TaskPriority,
    TaskStatus,
} from "../types/tasks.types";

import "../styles/tasks-common.css";


export default function TaskReportsPage() {
    const { hasPermission } = usePermissions(undefined, true);
    const [dashboard, setDashboard] = useState<TaskDashboard>({
        total_tasks: 0,
        pending_tasks: 0,
        in_progress_tasks: 0,
        completed_tasks: 0,
        overdue_tasks: 0,
        completion_percentage: 0,
    });

    const [tasks, setTasks] = useState<Task[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [fromDate, setFromDate] = useState("");
    const [toDate, setToDate] = useState("");

    const loadReports = useCallback(async () => {
        try {
            setLoading(true);
            setError("");

            const [dashboardResponse, tasksResponse] = await Promise.all([
                getTaskDashboard(),
                getTaskReportData({
                    from_date: fromDate || undefined,
                    to_date: toDate || undefined,
                    limit: 10000,
                }),
            ]);

            setDashboard(dashboardResponse);
            setTasks(Array.isArray(tasksResponse) ? tasksResponse : []);
        } catch (err: any) {
            setError(
                err?.response?.data?.message ||
                err?.message ||
                "Unable to load task reports."
            );
        } finally {
            setLoading(false);
        }
    }, [fromDate, toDate]);

    useEffect(() => {
        void loadReports();
    }, [loadReports]);

    const employeeReports = useMemo<TaskEmployeeReport[]>(() => {
        const reportMap = new Map<number, TaskEmployeeReport>();

        tasks.forEach((task) => {
            (task.assignees || []).forEach((assignee) => {
                const employeeId = assignee.employee_id;

                if (!employeeId) return;

                if (!reportMap.has(employeeId)) {
                    reportMap.set(employeeId, {
                        employee_id: employeeId,
                        employee_name:
                            assignee.employee_name ||
                            `Employee ${employeeId}`,
                        total_tasks: 0,
                        pending_tasks: 0,
                        in_progress_tasks: 0,
                        completed_tasks: 0,
                        overdue_tasks: 0,
                        completion_percentage: 0,
                    });
                }

                const report = reportMap.get(employeeId)!;

                report.total_tasks += 1;

                if (task.status === "To Do") {
                    report.pending_tasks += 1;
                } else if (task.status === "In Progress") {
                    report.in_progress_tasks += 1;
                } else if (task.status === "Completed") {
                    report.completed_tasks += 1;
                }

                if (
                    task.due_date &&
                    new Date(task.due_date).getTime() < Date.now() &&
                    task.status !== "Completed" &&
                    task.status !== "Cancelled"
                ) {
                    report.overdue_tasks += 1;
                }
            });
        });

        return Array.from(reportMap.values())
            .map((report) => ({
                ...report,
                completion_percentage:
                    report.total_tasks > 0
                        ? Math.round(
                            (report.completed_tasks / report.total_tasks) * 100
                        )
                        : 0,
            }))
            .sort((a, b) => b.total_tasks - a.total_tasks);
    }, [tasks]);

    const priorityReports = useMemo<TaskPriorityReport[]>(() => {
        const priorities: TaskPriority[] = [
            "Urgent",
            "High",
            "Medium",
            "Low",
        ];

        return priorities.map((priority) => ({
            priority,
            total_tasks: tasks.filter(
                (task) => task.priority === priority
            ).length,
        }));
    }, [tasks]);

    const statusReports = useMemo(() => {
        const statuses: TaskStatus[] = [
            "To Do",
            "In Progress",
            "Completed",
            "Cancelled",
            "On Hold",
        ];

        return statuses.map((status) => ({
            status,
            count: tasks.filter((task) => task.status === status).length,
        }));
    }, [tasks]);

    const exportCSV = () => {
        const headers = [
            "Task ID",
            "Task Title",
            "Status",
            "Priority",
            "Due Date",
            "Assignees",
            "Related Type",
            "Related ID",
        ];

        const escapeCSV = (value: unknown) => {
            const text = String(value ?? "");
            return `"${text.replace(/"/g, '""')}"`;
        };

        const rows = tasks.map((task) => [
            task.id,
            task.title,
            task.status,
            task.priority,
            task.due_date || "",
            (task.assignees || [])
                .map(
                    (assignee) =>
                        assignee.employee_name ||
                        `Employee ${assignee.employee_id}`
                )
                .join("; "),
            task.related_type || "",
            task.related_id || "",
        ]);

        const csvContent = [
            headers.map(escapeCSV).join(","),
            ...rows.map((row) => row.map(escapeCSV).join(",")),
        ].join("\r\n");

        const blob = new Blob(
            ["\uFEFF" + csvContent],
            { type: "text/csv;charset=utf-8;" }
        );

        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = url;
        link.download = "task-report.csv";
        link.click();

        URL.revokeObjectURL(url);
    };

    const clearDates = () => {
        setFromDate("");
        setToDate("");
    };

    return (
        <div className="task-reports-page">
            <div className="task-reports-header">
                <div>
                    <h1>Task Reports</h1>
                    <p>
                        Monitor task performance and employee productivity.
                    </p>
                </div>

                {hasPermission("tasks.reports.read") && <button
                    type="button"
                    className="task-reports-export-btn"
                    onClick={exportCSV}
                    disabled={loading || tasks.length === 0}
                >
                    <i className="bi bi-file-earmark-spreadsheet" />
                    Export CSV
                </button>}
            </div>

            <div className="task-reports-filters">
                <div>
                    <label htmlFor="report-from-date">From Date</label>
                    <input
                        id="report-from-date"
                        type="date"
                        value={fromDate}
                        max={toDate || undefined}
                        onChange={(event) =>
                            setFromDate(event.target.value)
                        }
                    />
                </div>

                <div>
                    <label htmlFor="report-to-date">To Date</label>
                    <input
                        id="report-to-date"
                        type="date"
                        value={toDate}
                        min={fromDate || undefined}
                        onChange={(event) =>
                            setToDate(event.target.value)
                        }
                    />
                </div>

                <button
                    type="button"
                    onClick={clearDates}
                    disabled={!fromDate && !toDate}
                >
                    Clear Dates
                </button>

                <button
                    type="button"
                    onClick={() => void loadReports()}
                    disabled={loading}
                >
                    <i className="bi bi-arrow-clockwise" />
                    Refresh
                </button>
            </div>

            {error && (
                <div className="task-reports-error" role="alert">
                    {error}
                    <button
                        type="button"
                        onClick={() => void loadReports()}
                    >
                        Retry
                    </button>
                </div>
            )}

            {loading ? (
                <div className="task-reports-loading">
                    <span className="spinner-border spinner-border-sm" />
                    {" "}Loading reports...
                </div>
            ) : (
                <>
                    <div className="task-reports-summary">
                        <div className="task-report-card total">
                            <span>Total Tasks</span>
                            <strong>{dashboard.total_tasks}</strong>
                        </div>

                        <div className="task-report-card pending">
                            <span>Pending</span>
                            <strong>{dashboard.pending_tasks}</strong>
                        </div>

                        <div className="task-report-card progress">
                            <span>In Progress</span>
                            <strong>{dashboard.in_progress_tasks}</strong>
                        </div>

                        <div className="task-report-card completed">
                            <span>Completed</span>
                            <strong>{dashboard.completed_tasks}</strong>
                        </div>

                        <div className="task-report-card overdue">
                            <span>Overdue</span>
                            <strong>{dashboard.overdue_tasks}</strong>
                        </div>
                    </div>

                    <div className="task-report-completion">
                        <div className="task-report-completion-header">
                            <h2>Overall Completion</h2>
                            <strong>
                                {dashboard.completion_percentage}%
                            </strong>
                        </div>

                        <div
                            className="task-report-progress-track"
                            role="progressbar"
                            aria-valuenow={dashboard.completion_percentage}
                            aria-valuemin={0}
                            aria-valuemax={100}
                        >
                            <div
                                className="task-report-progress-fill"
                                style={{
                                    width: `${Math.min(
                                        100,
                                        Math.max(
                                            0,
                                            dashboard.completion_percentage
                                        )
                                    )}%`,
                                }}
                            />
                        </div>
                    </div>

                    <div className="task-reports-grid">
                        <section className="task-report-section">
                            <h2>Status-wise Report</h2>

                            <div className="task-report-table-wrapper">
                                <table>
                                    <thead>
                                        <tr>
                                            <th>Status</th>
                                            <th>Tasks</th>
                                        </tr>
                                    </thead>

                                    <tbody>
                                        {statusReports.map((item) => (
                                            <tr key={item.status}>
                                                <td>{item.status}</td>
                                                <td>{item.count}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </section>

                        <section className="task-report-section">
                            <h2>Priority-wise Report</h2>

                            <div className="task-report-table-wrapper">
                                <table>
                                    <thead>
                                        <tr>
                                            <th>Priority</th>
                                            <th>Tasks</th>
                                        </tr>
                                    </thead>

                                    <tbody>
                                        {priorityReports.map((item) => (
                                            <tr key={item.priority}>
                                                <td>{item.priority}</td>
                                                <td>{item.total_tasks}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </section>
                    </div>

                    <section className="task-report-section employee-report">
                        <div className="task-report-section-header">
                            <h2>Employee-wise Report</h2>
                            <span>
                                {employeeReports.length} Employees
                            </span>
                        </div>

                        {employeeReports.length === 0 ? (
                            <div className="task-report-empty">
                                No employee task data available.
                            </div>
                        ) : (
                            <div className="task-report-table-wrapper">
                                <table>
                                    <thead>
                                        <tr>
                                            <th>Employee</th>
                                            <th>Total</th>
                                            <th>Pending</th>
                                            <th>In Progress</th>
                                            <th>Completed</th>
                                            <th>Overdue</th>
                                            <th>Completion</th>
                                        </tr>
                                    </thead>

                                    <tbody>
                                        {employeeReports.map((employee) => (
                                            <tr key={employee.employee_id}>
                                                <td>
                                                    {employee.employee_name}
                                                </td>
                                                <td>{employee.total_tasks}</td>
                                                <td>{employee.pending_tasks}</td>
                                                <td>{employee.in_progress_tasks}</td>
                                                <td>{employee.completed_tasks}</td>
                                                <td>{employee.overdue_tasks}</td>
                                                <td>
                                                    {employee.completion_percentage}%
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </section>

                    <section className="task-report-section">
                        <h2>Task Details</h2>

                        {tasks.length === 0 ? (
                            <div className="task-report-empty">
                                No tasks found for the selected date range.
                            </div>
                        ) : (
                            <div className="task-report-table-wrapper">
                                <table>
                                    <thead>
                                        <tr>
                                            <th>Task</th>
                                            <th>Status</th>
                                            <th>Priority</th>
                                            <th>Due Date</th>
                                        </tr>
                                    </thead>

                                    <tbody>
                                        {tasks.map((task) => (
                                            <tr key={task.id}>
                                                <td>{task.title}</td>
                                                <td>{task.status}</td>
                                                <td>{task.priority}</td>
                                                <td>
                                                    {task.due_date
                                                        ? new Date(
                                                            task.due_date
                                                        ).toLocaleDateString("en-IN")
                                                        : "-"}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </section>
                </>
            )}
        </div>
    );
}
