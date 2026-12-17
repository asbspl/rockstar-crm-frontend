
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    getTaskNotifications,
    markTaskNotificationRead,
} from "../api/tasks.api";
import { usePermissions } from "../../../hooks/usePermissions";
import type { TaskNotification } from "../types/tasks.types";
import "../styles/tasks-common.css";


type NotificationFilter = "all" | "unread" | "read";

export default function TaskNotificationsPage() {
    const navigate = useNavigate();
    const { hasPermission } = usePermissions(undefined, true);

    const [notifications, setNotifications] = useState<TaskNotification[]>([]);
    const [filter, setFilter] = useState<NotificationFilter>("all");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [updatingId, setUpdatingId] = useState<number | null>(null);

    const loadNotifications = useCallback(async () => {
        try {
            setLoading(true);
            setError("");

            const response = await getTaskNotifications();

            setNotifications(
                Array.isArray(response) ? response : []
            );
        } catch (err: any) {
            setError(
                err?.response?.data?.message ||
                err?.message ||
                "Unable to load notifications."
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadNotifications();
    }, [loadNotifications]);

    const unreadCount = useMemo(
        () => notifications.filter((item) => !item.is_read).length,
        [notifications]
    );

    const filteredNotifications = useMemo(() => {
        if (filter === "unread") {
            return notifications.filter((item) => !item.is_read);
        }

        if (filter === "read") {
            return notifications.filter((item) => item.is_read);
        }

        return notifications;
    }, [notifications, filter]);

    const markAsRead = async (notificationId: number) => {
        try {
            setUpdatingId(notificationId);
            setError("");

            await markTaskNotificationRead(notificationId);

            setNotifications((previous) =>
                previous.map((item) =>
                    item.id === notificationId
                        ? { ...item, is_read: true }
                        : item
                )
            );
        } catch (err: any) {
            setError(
                err?.response?.data?.message ||
                err?.message ||
                "Unable to mark notification as read."
            );
        } finally {
            setUpdatingId(null);
        }
    };

    const handleNotificationClick = async (
        notification: TaskNotification
    ) => {
        if (!notification.is_read) {
            await markAsRead(notification.id);
        }

        if (notification.task_id) {
            navigate(`/tasks/${notification.task_id}`);
        }
    };

    const handleMarkAllRead = async () => {
        const unreadNotifications = notifications.filter(
            (item) => !item.is_read
        );

        for (const notification of unreadNotifications) {
            try {
                await markTaskNotificationRead(notification.id);
            } catch (err: any) {
                setError(
                    err?.response?.data?.message ||
                    "Some notifications could not be marked as read."
                );
                break;
            }
        }

        await loadNotifications();
    };

    const formatDate = (date?: string) => {
        if (!date) return "";

        const parsedDate = new Date(date);

        if (Number.isNaN(parsedDate.getTime())) {
            return "";
        }

        return parsedDate.toLocaleString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        });
    };

    const getNotificationIcon = (type: string) => {
        const normalizedType = type.toLowerCase();

        if (normalizedType.includes("assign")) {
            return "bi-person-check";
        }

        if (normalizedType.includes("overdue")) {
            return "bi-exclamation-triangle";
        }

        if (normalizedType.includes("due")) {
            return "bi-clock";
        }

        if (normalizedType.includes("comment")) {
            return "bi-chat-dots";
        }

        if (normalizedType.includes("complete")) {
            return "bi-check-circle";
        }

        if (normalizedType.includes("review")) {
            return "bi-clipboard-check";
        }

        if (normalizedType.includes("sent_back")) {
            return "bi-arrow-return-left";
        }

        return "bi-bell";
    };

    return (
        <div className="task-notifications-page">
            <div className="task-notifications-header">
                <div>
                    <h1>Task Notifications</h1>
                    <p>
                        Stay updated about your task assignments and activities.
                    </p>
                </div>

                <div className="task-notifications-header-actions">
                    {hasPermission("tasks.notifications.read") && <button
                        type="button"
                        className="task-notifications-refresh"
                        onClick={() => void loadNotifications()}
                        disabled={loading}
                    >
                        <i className="bi bi-arrow-clockwise" />
                        Refresh
                    </button>}

                    {hasPermission("tasks.notifications.read") && <button
                        type="button"
                        className="task-notifications-mark-all"
                        onClick={() => void handleMarkAllRead()}
                        disabled={unreadCount === 0 || loading}
                    >
                        Mark All as Read
                    </button>}
                </div>
            </div>

            <div className="task-notifications-summary">
                <div className="task-notifications-summary-card">
                    <span>Total Notifications</span>
                    <strong>{notifications.length}</strong>
                </div>

                <div className="task-notifications-summary-card unread">
                    <span>Unread Notifications</span>
                    <strong>{unreadCount}</strong>
                </div>

                <div className="task-notifications-summary-card">
                    <span>Read Notifications</span>
                    <strong>{notifications.length - unreadCount}</strong>
                </div>
            </div>

            <div className="task-notifications-content">
                <div className="task-notifications-toolbar">
                    <h2>All Notifications</h2>

                    <div className="task-notifications-filters">
                        <button
                            type="button"
                            className={filter === "all" ? "active" : ""}
                            onClick={() => setFilter("all")}
                        >
                            All
                        </button>

                        <button
                            type="button"
                            className={filter === "unread" ? "active" : ""}
                            onClick={() => setFilter("unread")}
                        >
                            Unread ({unreadCount})
                        </button>

                        <button
                            type="button"
                            className={filter === "read" ? "active" : ""}
                            onClick={() => setFilter("read")}
                        >
                            Read
                        </button>
                    </div>
                </div>

                {error && (
                    <div className="task-notifications-error" role="alert">
                        {error}
                        <button
                            type="button"
                            onClick={() => void loadNotifications()}
                        >
                            Retry
                        </button>
                    </div>
                )}

                {loading ? (
                    <div className="task-notifications-loading">
                        <span className="spinner-border spinner-border-sm" />
                        {" "}Loading notifications...
                    </div>
                ) : filteredNotifications.length === 0 ? (
                    <div className="task-notifications-empty">
                        <i className="bi bi-bell-slash" />
                        <h3>No Notifications Found</h3>
                        <p>
                            {filter === "unread"
                                ? "You have no unread notifications."
                                : filter === "read"
                                    ? "You have no read notifications."
                                    : "Your task notifications will appear here."}
                        </p>
                    </div>
                ) : (
                    <div className="task-notifications-list">
                        {filteredNotifications.map((notification) => (
                            <div
                                key={notification.id}
                                className={[
                                    "task-notification-item",
                                    !notification.is_read ? "unread" : "",
                                ].filter(Boolean).join(" ")}
                            >
                                <div className="task-notification-icon">
                                    <i
                                        className={`bi ${getNotificationIcon(
                                            notification.notification_type
                                        )}`}
                                    />
                                </div>

                                <button
                                    type="button"
                                    className="task-notification-details"
                                    onClick={() =>
                                        void handleNotificationClick(notification)
                                    }
                                >
                                    <div className="task-notification-title-row">
                                        <h3>{notification.title}</h3>

                                        {!notification.is_read && (
                                            <span className="task-notification-unread-dot" />
                                        )}
                                    </div>

                                    <p>{notification.message}</p>

                                    <span className="task-notification-date">
                                        <i className="bi bi-clock" />
                                        {" "}
                                        {formatDate(notification.created_at)}
                                    </span>
                                </button>

                                <div className="task-notification-actions">
                                    {!notification.is_read &&
                                    hasPermission("tasks.notifications.read") ? (
                                        <button
                                            type="button"
                                            disabled={
                                                updatingId === notification.id
                                            }
                                            onClick={() =>
                                                void markAsRead(notification.id)
                                            }
                                        >
                                            {updatingId === notification.id
                                                ? "Saving..."
                                                : "Mark as Read"}
                                        </button>
                                    ) : (
                                        <span className="task-notification-read-label">
                                            <i className="bi bi-check2-all" />
                                            Read
                                        </span>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
