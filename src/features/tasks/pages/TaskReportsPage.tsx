
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuthContext } from "../../../contexts/useAuthContext";

import {
    getTaskReportData,
    getTaskEmployeeOptions,
} from "../api/tasks.api";

import type { TaskEmployeeOption } from "../api/tasks.api";

import { usePermissions } from "../../../hooks/usePermissions";

import type {
    Task,
    TaskDashboard,
    TaskPriorityReport,
    TaskPriority,
    TaskStatus,
} from "../types/tasks.types";

import "../styles/tasks-common.css";

// ============================================================
// REPORT TYPES
// ============================================================

type ReportTask = Task & {
    completed_at?: string | null;

    creator_user_id?: number | string | null;
    creator_role?: string | null;
    creator_name?: string | null;

    creator_employee_id?: number | null;
    creator_employee_name?: string | null;
};

interface EmployeeReport {
    report_key: string;
    employee_id: number | null;
    employee_role: string;
    employee_name: string;

    total_tasks: number;
    pending_tasks: number;
    in_progress_tasks: number;
    completed_tasks: number;
    overdue_now: number;
    completed_late: number;
    total_overdue_days: number;
    completion_percentage: number;
}

const normalizeStatus = (value: unknown): string => {
    return String(value ?? "")
        .trim()
        .toLowerCase()
        .replace(/[_-]+/g, " ")
        .replace(/\s+/g, " ");
};

// ============================================================
// DATE HELPERS
// ============================================================

const calculateOverdueDays = (
    dueDate?: string | null,
    endDate?: string | null
): number => {
    if (!dueDate || !endDate) return 0;

    const dueTime = new Date(dueDate).getTime();
    const endTime = new Date(endDate).getTime();

    if (
        !Number.isFinite(dueTime) ||
        !Number.isFinite(endTime) ||
        endTime <= dueTime
    ) {
        return 0;
    }

    const millisecondsPerDay = 24 * 60 * 60 * 1000;

    return Math.ceil(
        (endTime - dueTime) / millisecondsPerDay
    );
};

// ============================================================
// PERFORMANCE CALCULATION
// ============================================================

const calculatePerformance = (
    totalTasks: number,
    completedTasks: number,
    totalOverdueDays: number
): number => {
    if (totalTasks <= 0) return 0;

    const completionScore =
        (completedTasks / totalTasks) * 100;

    const penalty =
        (totalOverdueDays / (totalTasks * 5)) * 100;

    return Math.round(
        Math.max(
            0,
            Math.min(100, completionScore - penalty)
        ) * 100
    ) / 100;
};

// ============================================================
// COMPONENT
// ============================================================

export default function TaskReportsPage() {
    const { user, roles } = useAuthContext();

    // --------------------------------------------------------
    // LOGIN USER
    // --------------------------------------------------------

    const isSuperAdmin = roles.some(
        (role) => role.trim().toLowerCase() === "super_admin"
    );

    const isAdmin = roles.some(
        (role) => role.trim().toLowerCase() === "admin"
    );

    const canViewAllEmployeeReports = isSuperAdmin || isAdmin;

    const currentEmployeeId =
        Number(
            (user as { employee_id?: number | string } | null)?.employee_id
        ) || null;

    const { hasPermission } = usePermissions(undefined, true);
    const canReadReports = hasPermission("tasks.reports.read");

    // --------------------------------------------------------
    // STATES
    // --------------------------------------------------------

    const [employeeOptions, setEmployeeOptions] = useState<TaskEmployeeOption[]>([]);
    const [selectedEmployeeId, setSelectedEmployeeId] = useState("");
    const [, setEmployeeSearch] = useState("");

    const [tasks, setTasks] = useState<ReportTask[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [fromDate, setFromDate] = useState("");
    const [toDate, setToDate] = useState("");

    const [employeeCurrentPage, setEmployeeCurrentPage] = useState(1);
const [taskCurrentPage, setTaskCurrentPage] = useState(1);

const ITEMS_PER_PAGE = 10;

    // ========================================================
    // LOAD EMPLOYEE OPTIONS
    // ========================================================

    useEffect(() => {
        let cancelled = false;

        const loadEmployeeOptions = async () => {
            if (!canReadReports || !canViewAllEmployeeReports) {
                return;
            }

            try {
                const employees = await getTaskEmployeeOptions();

                if (!cancelled) {
                    setEmployeeOptions(
                        Array.isArray(employees) ? employees : []
                    );
                }
            } catch (err) {
                console.error("Unable to load employee options:", err);
            }
        };

        void loadEmployeeOptions();

        return () => {
            cancelled = true;
        };
    }, [canReadReports, canViewAllEmployeeReports]);

    // ========================================================
// SEARCH EMPLOYEES BY NAME OR EMPLOYEE CODE
// ========================================================

// const filteredEmployeeOptions = useMemo(() => {
//     const search = employeeSearch.trim().toLowerCase();

//     if (!search) {
//         return employeeOptions;
//     }

//     return employeeOptions.filter((employee) => {
//         const employeeName = String(
//             employee.employee_name || ""
//         ).toLowerCase();

//         const employeeCode = String(
//             employee.employee_code || ""
//         ).toLowerCase();

//         return (
//             employeeName.includes(search) ||
//             employeeCode.includes(search)
//         );
//     });
// }, [employeeOptions, employeeSearch]);

    // ========================================================
    // LOAD REPORTS
    // ========================================================

    const loadReports = useCallback(async () => {
        if (!canReadReports) {
            setLoading(false);
            return;
        }

        try {
            setLoading(true);
            setError("");

            const tasksResponse = await getTaskReportData({
                from_date: fromDate || undefined,
                to_date: toDate || undefined,
                employee_id: selectedEmployeeId
                    ? Number(selectedEmployeeId)
                    : undefined,
                limit: 10000,
            } as Parameters<typeof getTaskReportData>[0] & {
                employee_id?: number;
            });

            const reportTasks = Array.isArray(tasksResponse)
                ? (tasksResponse as ReportTask[])
                : [];

            setTasks(reportTasks);
        } catch (err: any) {
            setError(
                err?.response?.data?.message ||
                err?.message ||
                "Unable to load task reports."
            );
        } finally {
            setLoading(false);
        }
    }, [
        fromDate,
        toDate,
        selectedEmployeeId,
        canReadReports,
    ]);

    useEffect(() => {
        if (canReadReports) {
            void loadReports();
        } else {
            setLoading(false);
        }
    }, [loadReports, canReadReports]);

    // ========================================================
    // ROLE-BASED TASK FILTER
    // ========================================================

    const visibleTasks = useMemo(() => {
        // Backend applies employee-wise filtering.
        return tasks;
    }, [tasks]);

    // ========================================================
    // EMPLOYEE-WISE PERFORMANCE REPORT
    // ========================================================

    const employeeReports = useMemo<EmployeeReport[]>(() => {
        const now = Date.now();

        const calculateEmployeeStats = (
            reportKey: string,
            employeeId: number | null,
            employeeRole: string,
            employeeName: string,
            employeeTasks: ReportTask[]
        ): EmployeeReport => {
            const uniqueTasks = Array.from(
                new Map(
                    employeeTasks.map((task) => [
                        Number(task.id),
                        task,
                    ])
                ).values()
            );

            const report: EmployeeReport = {
                report_key: reportKey,
                employee_id: employeeId,
                employee_role: employeeRole,
                employee_name: employeeName,

                total_tasks: 0,
                pending_tasks: 0,
                in_progress_tasks: 0,
                completed_tasks: 0,
                overdue_now: 0,
                completed_late: 0,
                total_overdue_days: 0,
                completion_percentage: 0,
            };

            uniqueTasks.forEach((task) => {
                report.total_tasks += 1;

                const taskStatus = normalizeStatus(task.status);

                if (taskStatus === "to do") {
                    report.pending_tasks += 1;
                } else if (taskStatus === "in progress") {
                    report.in_progress_tasks += 1;
                } else if (taskStatus === "completed") {
                    report.completed_tasks += 1;
                }

                if (!task.due_date || taskStatus === "cancelled") {
                    return;
                }

                const dueTime = new Date(task.due_date).getTime();

                if (!Number.isFinite(dueTime)) {
                    return;
                }

                if (taskStatus === "completed") {
                    if (!task.completed_at) {
                        return;
                    }

                    const completedTime =
                        new Date(task.completed_at).getTime();

                    if (
                        !Number.isFinite(completedTime) ||
                        completedTime <= dueTime
                    ) {
                        return;
                    }

                    report.completed_late += 1;

                    report.total_overdue_days += calculateOverdueDays(
                        task.due_date,
                        task.completed_at
                    );

                    return;
                }

                if (dueTime < now) {
                    report.overdue_now += 1;

                    report.total_overdue_days += calculateOverdueDays(
                        task.due_date,
                        new Date(now).toISOString()
                    );
                }
            });

            report.completion_percentage = calculatePerformance(
                report.total_tasks,
                report.completed_tasks,
                report.total_overdue_days
            );

            return report;
        };

        // ----------------------------------------------------
        // NORMAL EMPLOYEE: own report only
        // ----------------------------------------------------

        if (!canViewAllEmployeeReports) {
            const currentUser = user as {
                employee_id?: number | string;
                employee_name?: string;
                name?: string;
                full_name?: string;
                email?: string;
            } | null;

            const employeeId =
                currentEmployeeId ||
                Number(currentUser?.employee_id) ||
                0;

            const employeeName =
                currentUser?.employee_name ||
                currentUser?.name ||
                currentUser?.full_name ||
                currentUser?.email ||
                "My Report";

            return [
                calculateEmployeeStats(
                    `employee:${employeeId}`,
                    employeeId || null,
                    "EMPLOYEE",
                    employeeName,
                    visibleTasks
                ),
            ].filter((report) => report.total_tasks > 0);
        }

        // ----------------------------------------------------
        // SUPER ADMIN / ADMIN:
        // Employee + ADMIN + SUPER_ADMIN aggregation
        // ----------------------------------------------------

        const reportMap = new Map<
            string,
            {
                employeeId: number | null;
                role: string;
                name: string;
                tasks: Map<number, ReportTask>;
            }
        >();

        const addTaskToPerson = (
            reportKey: string,
            employeeId: number | null,
            role: string,
            name: string,
            task: ReportTask
        ) => {
            if (!reportKey) return;

            let personReport = reportMap.get(reportKey);

            if (!personReport) {
                personReport = {
                    employeeId,
                    role,
                    name,
                    tasks: new Map<number, ReportTask>(),
                };

                reportMap.set(reportKey, personReport);
            }

            personReport.tasks.set(Number(task.id), task);
        };

        visibleTasks.forEach((task) => {
            // ------------------------------------------------
            // 1. PRIVATE TASK CREATOR
            // ------------------------------------------------

            if (normalizeStatus(task.visibility) === "private") {
                const creatorEmployeeId =
                    Number(task.creator_employee_id) || null;

                const creatorUserId =
                    Number(task.creator_user_id) || null;

                const creatorRole =
                    String(task.creator_role || "")
                        .trim()
                        .toUpperCase();

                const creatorName =
                    task.creator_employee_name ||
                    task.creator_name ||
                    `User ${creatorUserId || ""}`;

                if (creatorEmployeeId) {
                    addTaskToPerson(
                        `employee:${creatorEmployeeId}`,
                        creatorEmployeeId,
                        creatorRole || "EMPLOYEE",
                        creatorName,
                        task
                    );
                } else if (
                    creatorUserId &&
                    (
                        creatorRole === "ADMIN" ||
                        creatorRole === "SUPER_ADMIN"
                    )
                ) {
                    addTaskToPerson(
                        `user:${creatorUserId}`,
                        null,
                        creatorRole,
                        creatorName,
                        task
                    );
                }
            }

            // ------------------------------------------------
            // 2. ACTIVE ASSIGNEES
            // ------------------------------------------------

            (task.assignees || []).forEach((assignee) => {
                if (assignee.is_active === false) return;

                const employeeId = Number(assignee.employee_id);

                if (!employeeId) return;

                addTaskToPerson(
                    `employee:${employeeId}`,
                    employeeId,
                    assignee.is_super_admin ? "SUPER_ADMIN" : "EMPLOYEE",
                    assignee.employee_name ||
                        `Employee ${employeeId}`,
                    task
                );
            });
        });

        return Array.from(reportMap.entries())
            .map(([reportKey, person]) => {
                return calculateEmployeeStats(
                    reportKey,
                    person.employeeId,
                    person.role,
                    person.name,
                    Array.from(person.tasks.values())
                );
            })
            .sort((a, b) => {
                return b.total_tasks - a.total_tasks;
            });

    }, [
        visibleTasks,
        user,
        currentEmployeeId,
        canViewAllEmployeeReports,
    ]);

    // ========================================================
// EMPLOYEE REPORT PAGINATION
// ========================================================

const employeeTotalPages = Math.ceil(
    employeeReports.length / ITEMS_PER_PAGE
);

const paginatedEmployeeReports = employeeReports.slice(
    (employeeCurrentPage - 1) * ITEMS_PER_PAGE,
    employeeCurrentPage * ITEMS_PER_PAGE
);

const employeeStartItem =
    employeeReports.length === 0
        ? 0
        : (employeeCurrentPage - 1) * ITEMS_PER_PAGE + 1;

const employeeEndItem = Math.min(
    employeeCurrentPage * ITEMS_PER_PAGE,
    employeeReports.length
);

const goToEmployeePage = (page: number) => {
    setEmployeeCurrentPage(
        Math.max(1, Math.min(page, employeeTotalPages))
    );
};

useEffect(() => {
    if (
        employeeCurrentPage > employeeTotalPages &&
        employeeCurrentPage > 1
    ) {
        setEmployeeCurrentPage(
            Math.max(1, employeeTotalPages)
        );
    }
}, [employeeCurrentPage, employeeTotalPages]);

    // ========================================================
    // VISIBLE DASHBOARD
    // ========================================================

    const visibleDashboard = useMemo<TaskDashboard>(() => {
        const total = visibleTasks.length;

        const pending = visibleTasks.filter(
            (task) => normalizeStatus(task.status) === "to do"
        ).length;

        const inProgress = visibleTasks.filter(
            (task) => normalizeStatus(task.status) === "in progress"
        ).length;

        const completed = visibleTasks.filter(
            (task) => normalizeStatus(task.status) === "completed"
        ).length;

        const now = Date.now();

        const overdue = visibleTasks.filter((task) => {
            const status = normalizeStatus(task.status);

            if (
                !task.due_date ||
                status === "completed" ||
                status === "cancelled"
            ) {
                return false;
            }

            const dueTime = new Date(task.due_date).getTime();

            return (
                Number.isFinite(dueTime) &&
                dueTime < now
            );
        }).length;

        return {
            total_tasks: total,
            pending_tasks: pending,
            in_progress_tasks: inProgress,
            completed_tasks: completed,
            overdue_tasks: overdue,
            completion_percentage:
                total > 0
                    ? Math.round((completed / total) * 10000) / 100
                    : 0,
        };
    }, [visibleTasks]);

    // ========================================================
// TASK DETAILS PAGINATION
// ========================================================

const taskTotalPages = Math.ceil(
    visibleTasks.length / ITEMS_PER_PAGE
);

const paginatedTaskDetails = visibleTasks.slice(
    (taskCurrentPage - 1) * ITEMS_PER_PAGE,
    taskCurrentPage * ITEMS_PER_PAGE
);

const taskStartItem =
    visibleTasks.length === 0
        ? 0
        : (taskCurrentPage - 1) * ITEMS_PER_PAGE + 1;

const taskEndItem = Math.min(
    taskCurrentPage * ITEMS_PER_PAGE,
    visibleTasks.length
);

const goToTaskPage = (page: number) => {
    setTaskCurrentPage(
        Math.max(1, Math.min(page, taskTotalPages))
    );
};

useEffect(() => {
    if (
        taskCurrentPage > taskTotalPages &&
        taskCurrentPage > 1
    ) {
        setTaskCurrentPage(
            Math.max(1, taskTotalPages)
        );
    }
}, [taskCurrentPage, taskTotalPages]);

    // ========================================================
    // PRIORITY REPORT
    // ========================================================

    const priorityReports = useMemo<TaskPriorityReport[]>(() => {
        const priorities: TaskPriority[] = [
            "Urgent",
            "High",
            "Medium",
            "Low",
        ];

        return priorities.map((priority) => ({
            priority,
            total_tasks: visibleTasks.filter(
                (task) => task.priority === priority
            ).length,
        }));
    }, [visibleTasks]);

    // ========================================================
    // STATUS REPORT
    // ========================================================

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
            count: visibleTasks.filter(
                (task) =>
                    normalizeStatus(task.status) === normalizeStatus(status)
            ).length,
        }));
    }, [visibleTasks]);

    // ========================================================
    // CSV EXPORT
    // ========================================================

    const exportCSV = () => {
        const headers = [
            "Task ID",
            "Task Title",
            "Status",
            "Priority",
            "Due Date",
            "Completed At",
            "Assignees",
            "Related Type",
            "Related ID",
        ];

        const escapeCSV = (value: unknown) => {
            const text = String(value ?? "");
            return `"${text.replace(/"/g, '""')}"`;
        };

        const rows = visibleTasks.map((task) => {
            const assignees = (task.assignees || [])
                .filter((assignee) => {
                    if (isSuperAdmin || isAdmin) return true;

                    return (
                        Number(assignee.employee_id) === currentEmployeeId
                    );
                })
                .map(
                    (assignee) =>
                        assignee.employee_name ||
                        `Employee ${assignee.employee_id}`
                )
                .join("; ");

            return [
                task.id,
                task.title,
                task.status,
                task.priority,
                task.due_date || "",
                task.completed_at || "",
                assignees,
                task.related_type || "",
                task.related_id || "",
            ];
        });

        const csvContent = [
            headers.map(escapeCSV).join(","),
            ...rows.map((row) =>
                row.map(escapeCSV).join(",")
            ),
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

    // ========================================================
    // FILTER CLEAR
    // ========================================================

const clearFilters = () => {
    setFromDate("");
    setToDate("");
    setSelectedEmployeeId("");
    setEmployeeSearch("");
    setEmployeeCurrentPage(1);
setTaskCurrentPage(1);
};

useEffect(() => {
    setEmployeeCurrentPage(1);
    setTaskCurrentPage(1);
}, [fromDate, toDate, selectedEmployeeId]);


    const hasActiveFilters =
        Boolean(fromDate || toDate || selectedEmployeeId);

    // ========================================================
    // UI
    // ========================================================

    if (!canReadReports) {
        return (
            <div className="task-reports-page">
                <div className="task-reports-error" role="alert">
                    You do not have permission to view task reports.
                </div>
            </div>
        );
    }

    return (
        <div className="task-reports-page">

            {/* HEADER */}

            <div className="task-reports-header">
                <div>
                    <h1>Task Reports</h1>
                    <p>
                        Monitor task performance and employee productivity.
                    </p>
                </div>

                {hasPermission("tasks.reports.read") && (
                    <button
                        type="button"
                        className="task-reports-export-btn"
                        onClick={exportCSV}
                        disabled={
                            loading ||
                            visibleTasks.length === 0
                        }
                    >
                        <i className="bi bi-file-earmark-spreadsheet" />
                        Export CSV
                    </button>
                )}
            </div>

            {/* FILTERS */}

            <div className="task-reports-filters">

{canViewAllEmployeeReports && (
    <div>
        <label htmlFor="report-employee">
            Employee
        </label>

        <select
            id="report-employee"
            value={selectedEmployeeId}
            onChange={(event) =>
                setSelectedEmployeeId(event.target.value)
            }
        >
            <option value="">
                All Employees
            </option>

            {employeeOptions.map((employee) => (
                <option
                    key={employee.id}
                    value={employee.id}
                >
                    {employee.employee_name}
                    {employee.employee_code
                        ? ` (${employee.employee_code})`
                        : ""}
                </option>
            ))}
        </select>
    </div>
)}
                <div>
                    <label htmlFor="report-from-date">
                        From Date
                    </label>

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
                    <label htmlFor="report-to-date">
                        To Date
                    </label>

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
                    onClick={clearFilters}
                    disabled={!hasActiveFilters}
                >
                    Clear Filters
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

            {/* ERROR */}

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

                    {/* DASHBOARD SUMMARY */}

                    <div className="task-reports-summary">

                        <div className="task-report-card total">
                            <span>Total Tasks</span>
                            <strong>
                                {visibleDashboard.total_tasks}
                            </strong>
                        </div>

                        <div className="task-report-card pending">
                            <span>Pending</span>
                            <strong>
                                {visibleDashboard.pending_tasks}
                            </strong>
                        </div>

                        <div className="task-report-card progress">
                            <span>In Progress</span>
                            <strong>
                                {visibleDashboard.in_progress_tasks}
                            </strong>
                        </div>

                        <div className="task-report-card completed">
                            <span>Completed</span>
                            <strong>
                                {visibleDashboard.completed_tasks}
                            </strong>
                        </div>

                        <div className="task-report-card overdue">
                            <span>Overdue</span>
                            <strong>
                                {visibleDashboard.overdue_tasks}
                            </strong>
                        </div>

                    </div>

                    {/* OVERALL COMPLETION */}

                    <div className="task-report-completion">

                        <div className="task-report-completion-header">
                            <h2>Overall Completion</h2>

                            <strong>
                                {visibleDashboard.completion_percentage}%
                            </strong>
                        </div>

                        <div
                            className="task-report-progress-track"
                            role="progressbar"
                            aria-valuenow={
                                visibleDashboard.completion_percentage
                            }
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
                                            visibleDashboard.completion_percentage
                                        )
                                    )}%`,
                                }}
                            />
                        </div>

                    </div>

                    {/* STATUS AND PRIORITY REPORTS */}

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

                    {/* EMPLOYEE-WISE PERFORMANCE REPORT */}

                    <section className="task-report-section employee-report">

                        <div className="task-report-section-header">
                            <h2>Employee-wise Performance Report</h2>

                            <span>
                                {employeeReports.length} Users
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
                                            <th>Name</th>
                                            <th>Role</th>
                                            <th>Total</th>
                                            <th>Pending</th>
                                            <th>In Progress</th>
                                            <th>Completed</th>
                                            <th>Overdue Now</th>
                                            <th>Completed Late</th>
                                            <th>Total Overdue Days</th>
                                            <th>Performance</th>
                                        </tr>
                                    </thead>

                                    <tbody>
                                        {paginatedEmployeeReports.map((employee) => (
                                            <tr key={employee.report_key}>
                                                <td>{employee.employee_name}</td>
                                                <td>{employee.employee_role}</td>
                                                <td>{employee.total_tasks}</td>
                                                <td>{employee.pending_tasks}</td>
                                                <td>{employee.in_progress_tasks}</td>
                                                <td>{employee.completed_tasks}</td>
                                                <td>{employee.overdue_now}</td>
                                                <td>{employee.completed_late}</td>
                                                <td>{employee.total_overdue_days}</td>

                                                <td>
                                                    <strong>
                                                        {employee.completion_percentage.toFixed(2)}%
                                                    </strong>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        {employeeReports.length > 0 && (
    <div className="team-tasks-pagination">
        <div className="team-tasks-pagination-info">
            Showing {employeeStartItem}–{employeeEndItem} of {employeeReports.length} employees
        </div>

        <div className="team-tasks-pagination-controls">
            <button
                type="button"
                className="team-tasks-page-btn"
                disabled={employeeCurrentPage === 1}
                onClick={() =>
                    goToEmployeePage(employeeCurrentPage - 1)
                }
            >
                Previous
            </button>

            {Array.from(
                { length: employeeTotalPages },
                (_, index) => index + 1
            ).map((page) => (
                <button
                    key={page}
                    type="button"
                    className={`team-tasks-page-btn ${
                        employeeCurrentPage === page ? "active" : ""
                    }`}
                    onClick={() => goToEmployeePage(page)}
                >
                    {page}
                </button>
            ))}

            <button
                type="button"
                className="team-tasks-page-btn"
                disabled={employeeCurrentPage === employeeTotalPages}
                onClick={() =>
                    goToEmployeePage(employeeCurrentPage + 1)
                }
            >
                Next
            </button>
        </div>
    </div>
)}

                    </section>

                    {/* TASK DETAILS */}

                    <section className="task-report-section">

                        <h2>Task Details</h2>

                        {visibleTasks.length === 0 ? (
                            <div className="task-report-empty">
                                No tasks found for the selected filters.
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
                                            <th>Completed At</th>
                                        </tr>
                                    </thead>

                                    <tbody>
{paginatedTaskDetails.map((task) => (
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

                                                <td>
                                                    {task.completed_at
                                                        ? new Date(
                                                            task.completed_at
                                                        ).toLocaleDateString("en-IN")
                                                        : "-"}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        {visibleTasks.length > 0 && (
    <div className="team-tasks-pagination">
        <div className="team-tasks-pagination-info">
            Showing {taskStartItem}–{taskEndItem} of {visibleTasks.length} tasks
        </div>

        <div className="team-tasks-pagination-controls">
            <button
                type="button"
                className="team-tasks-page-btn"
                disabled={taskCurrentPage === 1}
                onClick={() =>
                    goToTaskPage(taskCurrentPage - 1)
                }
            >
                Previous
            </button>

            {Array.from(
                { length: taskTotalPages },
                (_, index) => index + 1
            ).map((page) => (
                <button
                    key={page}
                    type="button"
                    className={`team-tasks-page-btn ${
                        taskCurrentPage === page ? "active" : ""
                    }`}
                    onClick={() => goToTaskPage(page)}
                >
                    {page}
                </button>
            ))}

            <button
                type="button"
                className="team-tasks-page-btn"
                disabled={taskCurrentPage === taskTotalPages}
                onClick={() =>
                    goToTaskPage(taskCurrentPage + 1)
                }
            >
                Next
            </button>
        </div>
    </div>
)}

                    </section>

                </>
            )}
        </div>
    );
}
