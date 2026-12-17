
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getTaskCalendar } from "../api/tasks.api";
import type { Task, TaskPriority, TaskStatus } from "../types/tasks.types";
import "../styles/tasks-common.css";


export default function TaskCalendarPage() {
    const navigate = useNavigate();

    const [currentDate, setCurrentDate] = useState(new Date());
    const [selectedDate, setSelectedDate] = useState(
        new Date().toISOString().slice(0, 10)
    );

    const [tasks, setTasks] = useState<Task[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();

    const monthName = currentDate.toLocaleDateString("en-IN", {
        month: "long",
        year: "numeric",
    });

    const getLocalDateString = (date: Date) => {
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, "0");
        const d = String(date.getDate()).padStart(2, "0");

        return `${y}-${m}-${d}`;
    };

    const loadCalendarTasks = useCallback(async () => {
        try {
            setLoading(true);
            setError("");

            const fromDate = new Date(year, month, 1);
            const toDate = new Date(year, month + 1, 0);

            const response = await getTaskCalendar({
                from_date: getLocalDateString(fromDate),
                to_date: getLocalDateString(toDate),
            });

            setTasks(Array.isArray(response) ? response : []);
        } catch (err: any) {
            setError(
                err?.response?.data?.message ||
                err?.message ||
                "Unable to load calendar tasks."
            );
        } finally {
            setLoading(false);
        }
    }, [year, month]);

    useEffect(() => {
        void loadCalendarTasks();
    }, [loadCalendarTasks]);

    const calendarDays = useMemo(() => {
        const firstDay = new Date(year, month, 1);
        const lastDay = new Date(year, month + 1, 0);

        const startingDay = firstDay.getDay();
        const totalDays = lastDay.getDate();

        const cells: (Date | null)[] = [];

        for (let i = 0; i < startingDay; i++) {
            cells.push(null);
        }

        for (let day = 1; day <= totalDays; day++) {
            cells.push(new Date(year, month, day));
        }

        while (cells.length % 7 !== 0) {
            cells.push(null);
        }

        return cells;
    }, [year, month]);

    const tasksByDate = useMemo(() => {
        const grouped: Record<string, Task[]> = {};

        tasks.forEach((task) => {
            if (!task.due_date) return;

            const dateKey = task.due_date.slice(0, 10);

            if (!grouped[dateKey]) {
                grouped[dateKey] = [];
            }

            grouped[dateKey].push(task);
        });

        return grouped;
    }, [tasks]);

    const selectedTasks = tasksByDate[selectedDate] || [];

    const previousMonth = () => {
        setCurrentDate(new Date(year, month - 1, 1));
    };

    const nextMonth = () => {
        setCurrentDate(new Date(year, month + 1, 1));
    };

    const goToToday = () => {
        const today = new Date();

        setCurrentDate(today);
        setSelectedDate(getLocalDateString(today));
    };

    const getStatusClass = (status: TaskStatus) => {
        switch (status) {
            case "To Do":
                return "calendar-status-todo";
            case "In Progress":
                return "calendar-status-progress";
            case "Completed":
                return "calendar-status-completed";
            case "Cancelled":
                return "calendar-status-cancelled";
            case "On Hold":
                return "calendar-status-hold";
            default:
                return "";
        }
    };

    const getPriorityClass = (priority: TaskPriority) => {
        switch (priority) {
            case "Low":
                return "calendar-priority-low";
            case "Medium":
                return "calendar-priority-medium";
            case "High":
                return "calendar-priority-high";
            case "Urgent":
                return "calendar-priority-urgent";
            default:
                return "";
        }
    };

    const openTask = (taskId: number) => {
        navigate(`/tasks/${taskId}`);
    };

    return (
        <div className="task-calendar-page">
            <div className="task-calendar-header">
                <div>
                    <h1>Task Calendar</h1>
                    <p>View your tasks by their due dates.</p>
                </div>

                <button
                    type="button"
                    className="task-calendar-today-btn"
                    onClick={goToToday}
                >
                    Today
                </button>
            </div>

            {error && (
                <div className="task-calendar-error" role="alert">
                    {error}
                    <button
                        type="button"
                        onClick={() => void loadCalendarTasks()}
                    >
                        Retry
                    </button>
                </div>
            )}

            <div className="task-calendar-layout">
                <section className="task-calendar-main">
                    <div className="task-calendar-month-header">
                        <button
                            type="button"
                            aria-label="Previous month"
                            onClick={previousMonth}
                        >
                            <i className="bi bi-chevron-left" />
                        </button>

                        <h2>{monthName}</h2>

                        <button
                            type="button"
                            aria-label="Next month"
                            onClick={nextMonth}
                        >
                            <i className="bi bi-chevron-right" />
                        </button>
                    </div>

                    <div className="task-calendar-grid">
                        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
                            (day) => (
                                <div
                                    className="task-calendar-weekday"
                                    key={day}
                                >
                                    {day}
                                </div>
                            )
                        )}

                        {calendarDays.map((date, index) => {
                            if (!date) {
                                return (
                                    <div
                                        className="task-calendar-day empty"
                                        key={`empty-${index}`}
                                    />
                                );
                            }

                            const dateKey = getLocalDateString(date);
                            const dayTasks = tasksByDate[dateKey] || [];

                            const isToday =
                                dateKey === getLocalDateString(new Date());

                            const isSelected = dateKey === selectedDate;

                            return (
                                <button
                                    type="button"
                                    key={dateKey}
                                    className={[
                                        "task-calendar-day",
                                        isToday ? "today" : "",
                                        isSelected ? "selected" : "",
                                    ].filter(Boolean).join(" ")}
                                    onClick={() => setSelectedDate(dateKey)}
                                >
                                    <span className="task-calendar-date">
                                        {date.getDate()}
                                    </span>

                                    {dayTasks.length > 0 && (
                                        <div className="task-calendar-events">
                                            {dayTasks.slice(0, 3).map((task) => (
                                                <span
                                                    key={task.id}
                                                    className={`task-calendar-event ${getStatusClass(task.status)}`}
                                                    title={task.title}
                                                >
                                                    {task.title}
                                                </span>
                                            ))}

                                            {dayTasks.length > 3 && (
                                                <span className="task-calendar-more">
                                                    +{dayTasks.length - 3} more
                                                </span>
                                            )}
                                        </div>
                                    )}
                                </button>
                            );
                        })}
                    </div>

                    <div className="task-calendar-legend">
                        <span>
                            <i className="legend-dot todo" />
                            To Do
                        </span>
                        <span>
                            <i className="legend-dot progress" />
                            In Progress
                        </span>
                        <span>
                            <i className="legend-dot completed" />
                            Completed
                        </span>
                        <span>
                            <i className="legend-dot cancelled" />
                            Cancelled
                        </span>
                    </div>
                </section>

                <aside className="task-calendar-sidebar">
                    <div className="task-calendar-sidebar-header">
                        <div>
                            <h2>Tasks</h2>
                            <p>
                                {new Date(`${selectedDate}T00:00:00`)
                                    .toLocaleDateString("en-IN", {
                                        day: "2-digit",
                                        month: "long",
                                        year: "numeric",
                                    })}
                            </p>
                        </div>

                        <span className="task-calendar-count">
                            {selectedTasks.length}
                        </span>
                    </div>

                    {loading ? (
                        <div className="task-calendar-loading">
                            Loading tasks...
                        </div>
                    ) : selectedTasks.length === 0 ? (
                        <div className="task-calendar-empty">
                            <i className="bi bi-calendar-x" />
                            <h3>No Tasks</h3>
                            <p>No tasks due on this date.</p>
                        </div>
                    ) : (
                        <div className="task-calendar-task-list">
                            {selectedTasks.map((task) => (
                                <button
                                    type="button"
                                    key={task.id}
                                    className="task-calendar-task-card"
                                    onClick={() => openTask(task.id)}
                                >
                                    <div className="task-calendar-task-top">
                                        <span
                                            className={`task-calendar-priority ${getPriorityClass(task.priority)}`}
                                        >
                                            {task.priority}
                                        </span>

                                        <i className="bi bi-arrow-up-right" />
                                    </div>

                                    <h3>{task.title}</h3>

                                    {task.description && (
                                        <p>{task.description}</p>
                                    )}

                                    <div className="task-calendar-task-footer">
                                        <span
                                            className={`task-calendar-status ${getStatusClass(task.status)}`}
                                        >
                                            {task.status}
                                        </span>

                                        <span>
                                            {task.assignees?.length
                                                ? `${task.assignees.length} Assignee(s)`
                                                : "Unassigned"}
                                        </span>
                                    </div>
                                </button>
                            ))}
                        </div>
                    )}
                </aside>
            </div>
        </div>
    );
}
